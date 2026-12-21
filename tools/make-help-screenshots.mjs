// Makes the How-to guide's pictures, in the 墨 Ink style in dark mode.
//
//   npm run build && npm run preview     (in another terminal)
//   npm run help:shots
//
// Opens the built app in Chromium, imports a made-up set of cards through Settings (a
// backup made here, with study history spread over the last few weeks so Progress has
// something to show), then photographs each part of the app the guide talks about. The
// pictures go to public/help/ as <name>-<hash>.jpg, and src/modules/help/shots.json lists
// them with their sizes; topics.tsx shows them by name. Nothing leaves this computer: the
// Listen tab's audio is answered here with silence instead of being fetched from Pearson.
//
// Run it by hand when the app's look changes; nothing in the build or CI calls it.

// The functions passed to page.evaluate() run in the browser, where these exist.
/* global document, window */
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const BASE = 'http://127.0.0.1:4173/';
const OUT_DIR = 'public/help';
const MANIFEST = 'src/modules/help/shots.json';
const SCALE = 2;
const QUALITY = 80;
const DAY = 24 * 60 * 60 * 1000;
/** Window height for the pictures of part of a page (see between()). */
const TALL = 4000;

try {
  await fetch(BASE);
} catch {
  console.error(`Nothing is running at ${BASE}. Run "npm run build && npm run preview" first.`);
  process.exit(1);
}

// ---------- The sample cards ----------

const now = Date.now();
const SAMPLE = [
  // [traditional, simplified, pinyin, meaning, kind, deck, tags]
  ['銀行', '银行', 'yínháng', 'bank', 'word', 'l2', ['places']],
  ['謝謝', '谢谢', 'xièxie', 'thank you', 'word', 'l1', []],
  ['學生', '学生', 'xuésheng', 'student', 'word', 'l1', ['people']],
  ['老師', '老师', 'lǎoshī', 'teacher', 'word', 'l1', ['people']],
  ['朋友', '朋友', 'péngyou', 'friend', 'word', 'l2', ['people']],
  ['喜歡', '喜欢', 'xǐhuan', 'to like', 'word', 'l2', []],
  ['咖啡', '咖啡', 'kāfēi', 'coffee', 'word', 'l2', ['food']],
  ['茶', '茶', 'chá', 'tea', 'word', 'l2', ['food']],
  ['吃飯', '吃饭', 'chī fàn', 'to eat a meal', 'word', 'l2', ['food']],
  ['飯館', '饭馆', 'fànguǎn', 'restaurant', 'word', 'l2', ['food', 'places']],
  ['電影', '电影', 'diànyǐng', 'film, movie', 'word', 'l2', []],
  ['中文', '中文', 'Zhōngwén', 'Chinese (language)', 'word', 'l1', []],
  ['昨天', '昨天', 'zuótiān', 'yesterday', 'word', 'l2', ['time']],
  ['明天', '明天', 'míngtiān', 'tomorrow', 'word', 'l2', ['time']],
  ['書', '书', 'shū', 'book', 'word', 'l1', []],
  ['水餃', '水饺', 'shuǐjiǎo', 'boiled dumplings', 'word', 'l2', ['food']],
  ['好吃', '好吃', 'hǎochī', 'tasty, delicious', 'word', 'l2', ['food']],
  [
    '你喜歡喝茶嗎？',
    '你喜欢喝茶吗？',
    'Nǐ xǐhuan hē chá ma?',
    'Do you like drinking tea?',
    'sentence',
    'l2',
    [],
  ],
  [
    '我們去銀行。',
    '我们去银行。',
    'Wǒmen qù yínháng.',
    "We're going to the bank.",
    'sentence',
    'l2',
    ['quiz'],
  ],
];

/** A few of the course's own Lesson 1 cards, so Course cards shows "You have it". */
const course = JSON.parse(await readFile('public/course/course-deck.json', 'utf8'));
const lesson1 = course.decks.find((d) => d.name === 'Lesson 1');
const fromCourse = course.cards.filter((c) => c.deckId === lesson1?.id && c.kind === 'word').slice(0, 4);

// Lesson 1 has the course's own deck id, so its course cards count as the same cards.
const L1 = lesson1?.id ?? 'help-l1';
const decks = [
  { id: L1, name: 'Lesson 1' },
  { id: 'help-l2', name: 'Lesson 2' },
].map((d) => ({ ...d, createdAt: now - 60 * DAY, updatedAt: now - 60 * DAY, deleted: 0 }));

const cards = [
  ...SAMPLE.map(([traditional, simplified, pinyin, meaning, kind, deck, tags], i) => ({
    id: `help-card-${i}`,
    deckId: deck === 'l1' ? L1 : `help-${deck}`,
    kind,
    traditional,
    simplified,
    pinyin,
    meaning,
    notes: '',
    tags,
    createdAt: now - (60 - i) * DAY,
    updatedAt: now - (60 - i) * DAY,
    deleted: 0,
  })),
  ...fromCourse.map((c, i) => ({
    ...c,
    id: `help-course-${i}`,
    deckId: L1,
    // One of them worded differently, so the page shows "Yours is different" too.
    meaning: i === 0 ? `${c.meaning} (my note)` : c.meaning,
    createdAt: now - 59 * DAY,
    updatedAt: now - 59 * DAY,
  })),
];

// Study history: most cards studied for weeks, a few due today, two often forgotten, and
// the quiz sentence and one word still new.
const TEMPLATE = 'tpl-reading';
const reviewStates = [];
const reviewLogs = [];
let logId = 0;
const log = (cardId, review, rating, state) =>
  reviewLogs.push({
    id: `help-log-${logId++}`,
    cardId,
    templateId: TEMPLATE,
    rating,
    state,
    due: review,
    stability: 4,
    stabilityFast: 4,
    difficulty: 5,
    scheduledDays: 3,
    learningStep: 0,
    review,
  });
const studied = cards.filter((c) => !c.tags.includes('quiz') && c.traditional !== '電影');
const forgetful = new Set(['喜歡', '飯館']);
studied.forEach((card, i) => {
  // Reviews every few days for the last 7 weeks, at a time of day that varies.
  const times = [];
  for (let d = 49 - (i % 5); d > 0; d -= 3 + (i % 4)) times.push(now - d * DAY + (i % 7) * 3_600_000);
  let lapses = 0;
  times.forEach((t, n) => {
    const last = n === times.length - 1;
    const forgot = forgetful.has(card.traditional) && (last || n === 2);
    if (forgot) lapses += 1;
    log(card.id, t, forgot ? 1 : n % 6 === 4 ? 2 : n % 5 === 3 ? 4 : 3, n === 0 ? 0 : 2);
  });
  const dueToday = i % 3 === 0 || forgetful.has(card.traditional);
  reviewStates.push({
    key: `${card.id}|${TEMPLATE}`,
    cardId: card.id,
    templateId: TEMPLATE,
    due: dueToday ? now - 3_600_000 : now + (1 + (i % 6)) * DAY,
    stability: 6 + i,
    stabilityFast: 6 + i,
    difficulty: forgetful.has(card.traditional) ? 7 : 4,
    scheduledDays: 1 + (i % 6),
    learningStep: 0,
    reps: times.length,
    lapses,
    state: 2,
    scheduleStatus: 'review',
    lastReview: times.at(-1) ?? null,
    updatedAt: times.at(-1) ?? now,
  });
});

const backup = {
  format: 'shuijiao-backup',
  version: 1,
  exportedAt: now,
  decks,
  cards,
  templates: [],
  reviewStates,
  reviewLogs,
  links: [],
};
const work = await mkdtemp(join(tmpdir(), 'help-shots-'));
const backupFile = join(work, 'sample-cards.json');
await writeFile(backupFile, JSON.stringify(backup));

// ---------- The browser ----------

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 560, height: 900 },
  deviceScaleFactor: SCALE,
  colorScheme: 'dark',
  reducedMotion: 'reduce',
});
await context.addInitScript(() => {
  localStorage.setItem('portal.theme.style', 'ink');
  localStorage.setItem('portal.theme.mode', 'dark');
  // Tips and reminders that would otherwise sit at the top of the Study page.
  localStorage.setItem('portal.notice.backupClosedAt', String(Date.now()));
  localStorage.setItem('portal.notice.storageClosedAt', String(Date.now()));
  localStorage.setItem('portal.notice.chromeClosed', 'true');
  localStorage.setItem('portal.notice.practiceClosed', 'true');
});
// Nothing from outside this computer. (Routes added later take priority over this one.)
await context.route(/^https?:\/\/(?!127\.0\.0\.1:4173\/)/, (route) => route.abort());
// The Listen tab's audio: a few seconds of silence, made here, never fetched from Pearson.
const frame = Buffer.alloc(104);
frame.set([0xff, 0xfb, 0x10, 0xc0]);
const silence = Buffer.concat(Array.from({ length: 800 }, () => frame));
await context.route('https://media.pearsoncmg.com/**', async (route) => {
  // Media elements ask for byte ranges.
  const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '');
  if (!range) return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: silence });
  const start = Number(range[1]);
  const end = range[2] ? Math.min(Number(range[2]), silence.length - 1) : silence.length - 1;
  return route.fulfill({
    status: 206,
    contentType: 'audio/mpeg',
    headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${silence.length}` },
    body: silence.subarray(start, end + 1),
  });
});

const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(m.text());
});

const go = async (path) => {
  await page.goto(`${BASE}#${path}`);
  await page.evaluate(() => document.fonts.ready);
};

await go('/settings');
await page.getByLabel('Import a backup…').setInputFiles(backupFile);
await page.getByRole('button', { name: 'Import', exact: true }).click();
await page.getByRole('heading', { name: 'Import complete' }).waitFor();
await rm(work, { recursive: true });

// ---------- Taking the pictures ----------

await rm(OUT_DIR, { recursive: true, force: true });
await mkdir(OUT_DIR, { recursive: true });
const manifest = {};
let total = 0;

/** JPEG width and height, from its start-of-frame marker. */
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    const marker = buf[i + 1];
    const length = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3)
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + length;
  }
  throw new Error('Not a JPEG');
}

async function save(name, buf) {
  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 10);
  const file = `help/${name}-${hash}.jpg`;
  await writeFile(join('public', file), buf);
  const { width, height } = jpegSize(buf);
  manifest[name] = { file, width: Math.round(width / SCALE), height: Math.round(height / SCALE) };
  total += buf.length;
  console.log(`${name}: ${Math.round(buf.length / 1024)} KB`);
}

/**
 * A picture of the page from the top of one element to the bottom of another. The window is
 * made tall enough to hold the whole page first: a scrolled, stitched picture would show the
 * sticky menu bar halfway down.
 */
async function between(name, top, bottom = top, pad = 12) {
  const size = page.viewportSize();
  await page.setViewportSize({ width: size.width, height: TALL });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => document.fonts.ready);
  const a = await top.boundingBox();
  const b = await bottom.boundingBox();
  if (!a || !b) throw new Error(`${name}: not on screen`);
  const y = Math.max(0, a.y - pad);
  const clip = { x: 0, y, width: size.width, height: Math.min(b.y + b.height + pad, TALL) - y };
  await save(name, await page.screenshot({ type: 'jpeg', quality: QUALITY, clip, animations: 'disabled' }));
  await page.setViewportSize(size);
}

const main = page.locator('main');
const panel = (heading) =>
  page.locator('section.ink-panel', { has: page.getByRole('heading', { name: heading, exact: true }) });

// Getting started: the top of the Study page.
await go('/');
await page.getByText('to study').waitFor();
const hideCourseNote = page.getByRole('button', { name: 'Hide until the course cards change again' });
if (await hideCourseNote.isVisible()) await hideCourseNote.click();
await between(
  'start-study',
  main.locator('.page-head'),
  page.locator('section.ink-panel', { hasText: 'to study' }),
);

// Adding cards: a word, filled in and partly checked.
await go('/add');
await page.getByLabel('Word or sentence in Chinese').fill('圖書館');
await page.getByRole('button', { name: 'Fill in details' }).click();
await page.getByRole('heading', { name: 'Check each field' }).waitFor();
await page.locator('.confirm-field').nth(0).getByLabel('Looks right').check();
await page.locator('.confirm-field').nth(1).getByLabel('Looks right').check();
await between(
  'add-check',
  page.getByText('Word or sentence in Chinese'),
  page.getByRole('button', { name: 'Save card' }),
);

// Studying: the quiz sentence, front and back.
await go('/');
await go((await page.locator('a[aria-label="Study #quiz"]').getAttribute('href')).slice(1));
await page.getByRole('button', { name: /Show answer/ }).waitFor();
await between('study-front', main.locator('.page-head'), page.locator('.grade-bar'));
await page.getByRole('button', { name: /Show answer/ }).click();
await page.locator('.breakdown').waitFor();
await page.locator('.grade-bar button').first().waitFor();
await between('study-back', main.locator('.page-head'), page.locator('.grade-bar'));

// Course cards: compared with yours, Lesson 1 opened.
await go('/course');
await page.getByRole('button', { name: 'Import these cards' }).waitFor();
const courseDeck = page.locator('details.course-deck', { hasText: 'Lesson 1' });
await courseDeck.locator('summary').click();
await between('course-page', main.locator('.page-head'), courseDeck.locator('.card-list li').nth(5));

// Your cards and decks: three cards selected.
await go('/cards');
await page.getByRole('button', { name: 'Select' }).click();
for (const c of ['銀行', '咖啡', '水餃']) await page.getByLabel(`Select ${c}`).check();
await between('cards-select', main.locator('.page-head'), page.locator('.card-list li').nth(3));

// Card types.
await go('/templates');
await page.getByRole('checkbox', { name: /Characters → sound & meaning/ }).waitFor();
await between('card-types', main.locator('.page-head'), main.locator('section.ink-panel').first());

// Progress.
await go('/');
const progress = page.locator('section.progress');
await progress.getByRole('heading', { name: 'Cards you keep forgetting' }).waitFor();
await between('progress', progress);

// Listen: a phone-sized view, with the player at the bottom.
await page.setViewportSize({ width: 390, height: 760 });
await go('/listen');
await page.getByLabel('Lesson', { exact: true }).selectOption({ label: 'Lesson 3' });
await page.locator('.listen-track').first().click();
await page.locator('.listen-player').waitFor();
await page.waitForFunction(() => {
  const a = document.querySelector('audio');
  return a && a.duration > 0;
});
await page.getByRole('button', { name: 'Pause', exact: true }).click();
// Scroll the lesson menu up under the menu bar, so the tracks show above the player.
await page.evaluate(() => {
  const find = document.querySelector('.listen-find');
  const bar = document.querySelector('.ink-topbar');
  if (find && bar)
    window.scrollTo(
      0,
      find.getBoundingClientRect().top + window.scrollY - bar.getBoundingClientRect().height - 16,
    );
});
await save(
  'listen-player',
  await page.screenshot({ type: 'jpeg', quality: QUALITY, animations: 'disabled' }),
);
await page.setViewportSize({ width: 560, height: 900 });

// Backups and sharing.
await go('/settings');
await between('backup-panel', page.locator('#backup'));
await page
  .locator('#share')
  .getByRole('checkbox', { name: /Lesson 1/ })
  .check();
await between('share-panel', page.locator('#share'));

// Settings: appearance.
await between('settings-appearance', panel('Appearance'));

await browser.close();
await writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
console.log(
  `Wrote ${Object.keys(manifest).length} pictures to ${OUT_DIR}: ${(total / 1024 / 1024).toFixed(2)} MB in all.`,
);
if (problems.length > 0) {
  console.error('The page reported problems while the pictures were taken:');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
