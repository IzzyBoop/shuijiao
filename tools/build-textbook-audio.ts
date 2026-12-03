// Builds the Listen tab's track list from Pearson's companion site for Chinese Link Level 1.
//
//   npm run audio
//
// Reads the site's list of lessons, then each lesson's two audio pages (textbook and Student
// Activities Manual), checks that every file is really there, and writes
// src/content/textbook-audio.json. Only titles and addresses are saved: the audio itself stays on
// Pearson's site and students' browsers play it from there.
//
// Run it by hand when the list needs refreshing; nothing in the build or CI calls it.
import { writeFile } from 'node:fs/promises';
import * as v from 'valibot';
import { TextbookAudioSchema, type TextbookAudio } from '../src/modules/listen/schema.ts';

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

// Each audio page lists its tracks as ['https://…/name-without-.mp3','Title'].
const TRACK = /\[\s*'(https:\/\/media\.pearsoncmg\.com\/[^'\s]+)'\s*,\s*'((?:[^'\\]|\\.)*)'\s*\]/g;

const out: TextbookAudio = { book: 'Chinese Link Level 1', source: SITE, lessons: [] };
for (const lesson of lessons) {
  const nn = String(lesson.chapter).padStart(2, '0');
  const groups = [];
  for (const group of GROUPS) {
    const page = await get(`${SITE}chapters/ch${nn}/ch${nn}_${group.page}.html`);
    const tracks = [...page.matchAll(TRACK)].map((m) => {
      const base = m[1] ?? '';
      return { title: decode(m[2] ?? ''), url: base.endsWith('.mp3') ? base : `${base}.mp3` };
    });
    if (tracks.length > 0) groups.push({ name: group.name, tracks });
  }
  if (groups.length > 0) out.lessons.push({ name: lesson.name, groups });
  console.log(
    `${lesson.name}: ${groups.map((g) => `${g.tracks.length} ${g.name}`).join(', ') || 'no audio'}`,
  );
}

// Pearson's pages have a few mistakes, so don't show students a track that can only fail or
// that belongs to another lesson:
//  - a file listed twice (in 2026, Lesson 3's workbook list repeats Lesson 1's "SAM 1-4"):
//    keep the first;
//  - a file that isn't there (in 2026, Lesson 15's "SAM 15-2"): leave it out.
// Checking uses HEAD requests, a few at a time, so no audio is downloaded.
const dropped: string[] = [];
const seen = new Set<string>();
for (const lesson of out.lessons) {
  for (const group of lesson.groups) {
    group.tracks = group.tracks.filter((t) => {
      if (!seen.has(t.url)) return seen.add(t.url);
      dropped.push(`${lesson.name}, ${group.name}, "${t.title}": the same file is listed earlier`);
      return false;
    });
  }
}
const all = () => out.lessons.flatMap((l) => l.groups.flatMap((g) => g.tracks));
const missing = new Set<string>();
const listed = all();
for (let i = 0; i < listed.length; i += 6) {
  await Promise.all(
    listed.slice(i, i + 6).map(async (t) => {
      const res = await fetch(t.url, { method: 'HEAD', headers: HEADERS });
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('audio/')) {
        missing.add(t.url);
        dropped.push(`"${t.title}": ${t.url} isn't on Pearson's site (HTTP ${res.status})`);
      }
    }),
  );
}
for (const lesson of out.lessons) {
  for (const group of lesson.groups) group.tracks = group.tracks.filter((t) => !missing.has(t.url));
  lesson.groups = lesson.groups.filter((g) => g.tracks.length > 0);
}
out.lessons = out.lessons.filter((l) => l.groups.length > 0);
for (const d of dropped) console.warn(`Left out ${d}.`);

const checked = v.safeParse(TextbookAudioSchema, out);
if (!checked.success) {
  for (const issue of checked.issues)
    console.error(`  - ${issue.path?.map((p) => String(p.key)).join('.')}: ${issue.message}`);
  process.exit(1);
}
await writeFile(OUT, JSON.stringify(out, null, 2) + '\n');
console.log(
  `Wrote ${OUT}: ${out.lessons.length} lessons, ${all().length} tracks (${dropped.length} left out).`,
);
