import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { AUDIO_ORIGIN, isAudioUrl, TextbookAudioSchema } from '../../src/modules/listen/schema';
import { canPlay, findTracks, formatTime, LESSONS, neighbour, TRACKS } from '../../src/modules/listen/tracks';

const MP3 = `${AUDIO_ORIGIN}/ph/ml/book/MP3/text/01_L01_Vocabulary.mp3`;
const find = (lesson: string, title: string) => {
  const t = TRACKS.find((x) => x.lesson === lesson && x.title === title);
  if (!t) throw new Error(`No ${lesson} ${title}`);
  return t;
};
const file = (urls: string[], problem?: { kind: 'missing' | 'repeat'; note: string }) => ({
  book: 'Chinese Link Level 1',
  source: `${AUDIO_ORIGIN}/alt/book/`,
  lessons: [
    {
      name: 'Lesson 1',
      groups: [
        {
          name: 'Textbook',
          // Any problem goes on the second and later tracks.
          tracks: urls.map((url, i) => ({ title: `T${i}`, url, ...(i > 0 && problem ? { problem } : {}) })),
        },
      ],
    },
  ],
});

describe('the textbook audio list', () => {
  it('passes its schema, with every lesson and track', () => {
    const raw: unknown = JSON.parse(readFileSync('src/content/textbook-audio.json', 'utf8'));
    expect(v.safeParse(TextbookAudioSchema, raw).success).toBe(true);
    expect(LESSONS.length).toBeGreaterThan(20);
    expect(LESSONS[0]?.name).toBe('Pinyin Foundation');
    expect(TRACKS.length).toBeGreaterThanOrEqual(398);
    // Positions run in book order, so previous and next follow the book.
    expect(TRACKS.every((t, i) => t.index === i)).toBe(true);
  });

  it('accepts only plain https .mp3 addresses on Pearson’s media server', () => {
    expect(isAudioUrl(MP3)).toBe(true);
    expect(isAudioUrl(MP3.replace('Vocabulary', 'Vocabulary%20'))).toBe(true);
    expect(isAudioUrl(MP3.replace('Vocabulary', 'Vocabulary '))).toBe(false); // must be written %20
    for (const bad of [
      MP3.replace('https:', 'http:'),
      MP3.replace('media.pearsoncmg.com', 'media.pearsoncmg.com.evil.example'),
      MP3.replace('media.pearsoncmg.com', 'evil.example'),
      `${MP3}?x=1`,
      `${MP3}#t=5`,
      MP3.replace('https://', 'https://user@'),
      MP3.replace('.mp3', '.js'),
      'javascript:alert(1)',
      '',
    ]) {
      expect(isAudioUrl(bad), bad).toBe(false);
    }
    expect(v.safeParse(TextbookAudioSchema, file([MP3])).success).toBe(true);
    expect(v.safeParse(TextbookAudioSchema, file(['https://evil.example/a.mp3'])).success).toBe(false);
  });

  it('rejects a track listed twice, unless the second is marked as a repeat', () => {
    expect(v.safeParse(TextbookAudioSchema, file([MP3, MP3])).success).toBe(false);
    const missing = { kind: 'missing', note: 'Not there.' } as const;
    const repeat = { kind: 'repeat', note: 'Same as T0.' } as const;
    expect(v.safeParse(TextbookAudioSchema, file([MP3, MP3], missing)).success).toBe(false);
    expect(v.safeParse(TextbookAudioSchema, file([MP3, MP3], repeat)).success).toBe(true);
  });

  it('keeps every track Pearson lists, file names with spaces included', () => {
    // These four file names have a space in them; the first version of the list missed three.
    for (const [lesson, title] of [
      ['Lesson 2', 'SAM 2-2'],
      ['Lesson 4', 'SAM 4-3'],
      ['Lesson 8', 'SAM 8-3'],
      ['Lesson 13', 'Core Vocabulary'],
    ] as const) {
      const t = find(lesson, title);
      expect(t.url).toContain('%20');
      expect(isAudioUrl(t.url)).toBe(true);
      expect(t.problem).toBeUndefined();
    }
    expect(find('Lesson 10', 'Prop nouns').problem).toBeUndefined();
  });

  it("marks Pearson's mistakes: a missing file can't play, a repeat can", () => {
    const missing = find('Lesson 15', 'SAM 15-2');
    expect(missing.problem?.kind).toBe('missing');
    expect(canPlay(missing)).toBe(false);
    const repeat = find('Lesson 3', 'SAM 1-4');
    expect(repeat.problem?.kind).toBe('repeat');
    expect(repeat.problem?.note).toContain('Lesson 1');
    expect(canPlay(repeat)).toBe(true);
    expect(TRACKS.filter((t) => t.problem)).toHaveLength(2);
  });

  it("previous and next skip a track that isn't on Pearson's site", () => {
    const before = find('Lesson 15', 'SAM 15-1');
    const after = find('Lesson 15', 'SAM 15-3');
    expect(neighbour(TRACKS, before, 1)).toBe(after);
    expect(neighbour(TRACKS, after, -1)).toBe(before);
    expect(neighbour(TRACKS, TRACKS[0] ?? before, -1)).toBeUndefined();
    expect(neighbour(TRACKS, TRACKS[TRACKS.length - 1] ?? before, 1)).toBeUndefined();
  });
});

describe('findTracks', () => {
  it('matches every word against the lesson, the part of the book, and the title', () => {
    const found = findTracks(TRACKS, 'lesson 3 vocab');
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((t) => t.lesson === 'Lesson 3' && /vocab/i.test(t.title))).toBe(true);
  });

  it('"lesson 1" finds Lesson 1 only, not Lessons 10–19', () => {
    const found = findTracks(TRACKS, 'lesson 1');
    expect(found.length).toBeGreaterThan(0);
    expect(found.some((t) => t.lesson === 'Lesson 1')).toBe(true);
    expect(found.every((t) => t.lesson === 'Lesson 1')).toBe(true);
    expect(findTracks(TRACKS, 'Lesson 01').map((t) => t.index)).toEqual(found.map((t) => t.index));
  });

  it('matches other numbers as whole numbers', () => {
    const found = findTracks(TRACKS, 'text 1');
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((t) => /\D1\D/.test(` ${t.lesson} ${t.title} `))).toBe(true);
  });

  it('finds the workbook by its name, and returns everything for an empty search', () => {
    expect(
      findTracks(TRACKS, 'activities manual').every((t) => t.group === 'Student Activities Manual'),
    ).toBe(true);
    expect(findTracks(TRACKS, '  ')).toHaveLength(TRACKS.length);
    expect(findTracks(TRACKS, 'zzzz')).toEqual([]);
  });
});

describe('formatTime', () => {
  it('shows minutes and seconds, and hours when needed', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(5.9)).toBe('0:05');
    expect(formatTime(75)).toBe('1:15');
    expect(formatTime(3725)).toBe('1:02:05');
  });

  it('shows 0:00 for a length that isn’t known yet', () => {
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe('0:00');
    expect(formatTime(-3)).toBe('0:00');
  });
});
