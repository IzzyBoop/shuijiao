import * as v from 'valibot';
import raw from '../../content/textbook-audio.json';
import { TextbookAudioSchema } from './schema';

export interface Track {
  /** Position in the whole book, from 0: previous and next go by this. */
  index: number;
  title: string;
  url: string;
  lesson: string;
  lessonIndex: number;
  /** "Textbook" or "Student Activities Manual". */
  group: string;
  /** A mistake on Pearson's side, explained in the track's lesson (see schema.ts). */
  problem?: { kind: 'missing' | 'repeat'; note: string };
}

/** A track whose file is on Pearson's server: everything but a "missing" one. */
export const canPlay = (t: Track) => t.problem?.kind !== 'missing';

export interface Lesson {
  name: string;
  groups: { name: string; tracks: Track[] }[];
}

// Checked at build time by tools/check-resources.ts; checked again here so a bad entry can
// never become an address the player loads.
const parsed = v.safeParse(TextbookAudioSchema, raw);

export const BOOK = parsed.success ? parsed.output.book : '';
export const SOURCE = parsed.success ? parsed.output.source : '';

export const LESSONS: readonly Lesson[] = [];
export const TRACKS: readonly Track[] = [];
if (parsed.success) {
  const lessons = LESSONS as Lesson[];
  const tracks = TRACKS as Track[];
  parsed.output.lessons.forEach((lesson, lessonIndex) => {
    lessons.push({
      name: lesson.name,
      groups: lesson.groups.map((group) => ({
        name: group.name,
        tracks: group.tracks.map((t) => {
          const track: Track = {
            index: tracks.length,
            title: t.title,
            url: t.url,
            lesson: lesson.name,
            lessonIndex,
            group: group.name,
          };
          if (t.problem) track.problem = { ...t.problem };
          tracks.push(track);
          return track;
        }),
      })),
    });
  });
}

/** The nearest track before (-1) or after (1) this one that can play, if any. */
export function neighbour(tracks: readonly Track[], from: Track, step: 1 | -1): Track | undefined {
  for (let i = from.index + step; i >= 0 && i < tracks.length; i += step) {
    const t = tracks[i];
    if (t && canPlay(t)) return t;
  }
  return undefined;
}

/**
 * Tracks whose lesson, part of the book, or title contain every word of the search, in book
 * order: "lesson 3 vocab" finds Lesson 3's vocabulary tracks. "Lesson" and a number pick out
 * that one lesson (not Lesson 13, nor "Text 13-1" in another lesson); other numbers must
 * appear as whole numbers.
 */
export function findTracks(tracks: readonly Track[], query: string): Track[] {
  const text = query.toLocaleLowerCase();
  const asked = /\blesson\s*(\d+)\b/.exec(text);
  const lesson = asked ? `lesson ${String(Number(asked[1]))}` : null;
  const words = (asked ? text.replace(asked[0], ' ') : text).split(/\s+/).filter(Boolean);
  if (words.length === 0 && lesson === null) return [...tracks];
  return tracks.filter((t) => {
    if (lesson !== null && t.lesson.toLocaleLowerCase() !== lesson) return false;
    const haystack = ` ${t.lesson} ${t.group} ${t.title} `.toLocaleLowerCase();
    return words.every((w) =>
      /^\d+$/.test(w) ? new RegExp(`\\D${w}\\D`).test(haystack) : haystack.includes(w),
    );
  });
}

/** 75 → "1:15"; 3725 → "1:02:05". Unknown lengths show as "0:00". */
export function formatTime(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
