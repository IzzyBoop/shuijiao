// Builds the Listen tab's track list from Pearson's companion site for Chinese Link Level 1.
//
//   npm run audio
//
// Reads the site's list of lessons, then each lesson's two audio pages (textbook and Student
// Activities Manual), checks every file on Pearson's server, and writes
// src/content/textbook-audio.json. Only titles and addresses are saved: the audio itself stays
// on Pearson's site and students' browsers play it from there.
//
// Every track Pearson lists is kept, in their order. Their list has mistakes; a track with
// one gets a `problem` that the Listen page explains in that lesson:
//  - "missing": the file isn't on their server (in 2026, Lesson 15's SAM 15-2). It can't play.
//  - "repeat": the same file as an earlier track (in 2026, Lesson 3's "SAM 1-4" is Lesson 1's
//    SAM 1-4). It plays, but may not be the audio that lesson needs.
// Some file names have a space in them (SAM 2-2, 4-3 and 8-3 end with one); those play fine
// once the address is written properly, with %20.
//
// Run it by hand when the list needs refreshing; nothing in the build or CI calls it.
import { writeFile } from 'node:fs/promises';
import * as v from 'valibot';
import { type Track, TextbookAudioSchema, type TextbookAudio } from '../src/modules/listen/schema.ts';

const OUT = 'src/content/textbook-audio.json';
const SITE = 'https://media.pearsoncmg.com/alt/mychineselab/chinese_link/level_1/cw/';
const GROUPS = [
  { page: 'in-text_activities_audio', name: 'Textbook' },
  { page: 'student_activities_manual_audio', name: 'Student Activities Manual' },
] as const;
// A plain browser user agent, and nothing that identifies whoever runs this.
const HEADERS = { 'User-Agent': 'Mozilla/5.0' };

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

function decode(text: string): string {
  return text
    .replace(/\\(.)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name.startsWith('#x') || name.startsWith('#X'))
        return String.fromCodePoint(parseInt(name.slice(2), 16));
      if (name.startsWith('#')) return String.fromCodePoint(Number(name.slice(1)));
      const known = ENTITIES[name.toLowerCase()];
      if (known === undefined) throw new Error(`Unknown HTML entity ${whole}`);
      return known;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

const index = await get(SITE);
const lessons = [...index.matchAll(/<option value="Chapter (\d+)">([^<]+)<\/option>/g)].map((m) => ({
  chapter: Number(m[1]),
  name: decode(m[2] ?? ''),
}));
if (lessons.length === 0) throw new Error('Found no lessons on the site; has it changed?');

// Each audio page lists its tracks in a script, as ['https://…/name-without-.mp3','Title'],
// and shows them as links (<a class="units">Title</a>). Read the list loosely (either quote,
// any characters, spaces included), then check it against the links so nothing is missed.
const ENTRY = /\[\s*(['"])(.*?)\1\s*,\s*(['"])((?:\\.|(?!\3).)*)\3\s*\]/g;
const LINK = /<a\b[^>]*class="units"[^>]*>([\s\S]*?)<\/a>/g;

const out: TextbookAudio = { book: 'Chinese Link Level 1', source: SITE, lessons: [] };
for (const lesson of lessons) {
  const nn = String(lesson.chapter).padStart(2, '0');
  const groups = [];
  for (const group of GROUPS) {
    const url = `${SITE}chapters/ch${nn}/ch${nn}_${group.page}.html`;
    const page = await get(url);
    const tracks: Track[] = [...page.matchAll(ENTRY)]
      .filter((m) => (m[2] ?? '').includes('pearsoncmg.com'))
      .map((m) => {
        const raw = m[2] ?? '';
        // new URL() writes spaces as %20 (one file name ends with a space).
        const address = new URL(/\.mp3$/i.test(raw.trim()) ? raw.trim() : `${raw}.mp3`).href;
        return { title: decode(m[4] ?? ''), url: address };
      });
    const links = [...page.matchAll(LINK)].map((m) => decode(m[1] ?? ''));
    const same = (a: string, b: string | undefined) => a.toLocaleLowerCase() === b?.toLocaleLowerCase();
    if (links.length !== tracks.length || links.some((title, i) => !same(title, tracks[i]?.title))) {
      throw new Error(`${url}: the tracks the page shows don't match the files it lists; has it changed?`);
    }
    // Use the name the page shows ("Prop nouns", where the list says "prop nouns").
    tracks.forEach((t, i) => {
      t.title = links[i] ?? t.title;
    });
    if (tracks.length > 0) groups.push({ name: group.name, tracks });
  }
  if (groups.length > 0) out.lessons.push({ name: lesson.name, groups });
  console.log(
    `${lesson.name}: ${groups.map((g) => `${g.tracks.length} ${g.name}`).join(', ') || 'no audio'}`,
  );
}

// Check every file, a few at a time (HEAD requests, so no audio is downloaded).
const placed = out.lessons.flatMap((l) => l.groups.flatMap((g) => g.tracks.map((t) => ({ l, g, t }))));
const missing = new Set<string>();
for (let i = 0; i < placed.length; i += 6) {
  await Promise.all(
    placed.slice(i, i + 6).map(async ({ t }) => {
      const res = await fetch(t.url, { method: 'HEAD', headers: HEADERS });
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('audio/')) missing.add(t.url);
    }),
  );
}

const first = new Map<string, string>();
const problems: string[] = [];
for (const { l, g, t } of placed) {
  const where = `${l.name}, ${g.name}, "${t.title}"`;
  if (missing.has(t.url)) {
    t.problem = {
      kind: 'missing',
      note: "Pearson's site lists this track, but the file isn't there, so it can't be played (on their site either).",
    };
    problems.push(`${where}: the file isn't on Pearson's server`);
    continue;
  }
  const earlier = first.get(t.url);
  if (earlier !== undefined) {
    t.problem = {
      kind: 'repeat',
      note: `This is the same recording as ${earlier}: Pearson's list points to it here too, so it may not be the audio this lesson needs.`,
    };
    problems.push(`${where}: the same file as ${earlier}`);
    continue;
  }
  first.set(t.url, `${l.name}'s “${t.title}”`);
}

const checked = v.safeParse(TextbookAudioSchema, out);
if (!checked.success) {
  for (const issue of checked.issues)
    console.error(`  - ${issue.path?.map((p) => String(p.key)).join('.')}: ${issue.message}`);
  process.exit(1);
}
await writeFile(OUT, JSON.stringify(out, null, 2) + '\n');
for (const p of problems) console.warn(`Problem: ${p}.`);
console.log(
  `Wrote ${OUT}: ${out.lessons.length} lessons, ${placed.length} tracks, ${problems.length} with a problem.`,
);
