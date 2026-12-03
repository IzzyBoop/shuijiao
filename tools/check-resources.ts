// Validates src/content/resources.json and src/content/textbook-audio.json before every build.
import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { ResourcesFileSchema } from '../src/modules/resources/schema.ts';
import { TextbookAudioSchema } from '../src/modules/listen/schema.ts';

const raw: unknown = JSON.parse(await readFile('src/content/resources.json', 'utf8'));
const result = v.safeParse(ResourcesFileSchema, raw);

if (!result.success) {
  console.error('check-resources: src/content/resources.json is invalid:');
  for (const issue of result.issues) {
    const path = issue.path?.map((p) => String(p.key)).join('.') ?? '(root)';
    console.error(`  - ${path}: ${issue.message}`);
  }
  process.exit(1);
}
const count = result.output.categories.reduce((n, c) => n + c.links.length, 0);
console.log(`check-resources: ${result.output.categories.length} categories, ${count} links OK.`);

const audioRaw: unknown = JSON.parse(await readFile('src/content/textbook-audio.json', 'utf8'));
const audio = v.safeParse(TextbookAudioSchema, audioRaw);
if (!audio.success) {
  console.error('check-resources: src/content/textbook-audio.json is invalid:');
  for (const issue of audio.issues) {
    const path = issue.path?.map((p) => String(p.key)).join('.') ?? '(root)';
    console.error(`  - ${path}: ${issue.message}`);
  }
  process.exit(1);
}
const tracks = audio.output.lessons.reduce(
  (n, l) => n + l.groups.reduce((m, g) => m + g.tracks.length, 0),
  0,
);
console.log(`check-resources: ${audio.output.lessons.length} lessons, ${tracks} audio tracks OK.`);
