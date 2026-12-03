import * as v from 'valibot';

/**
 * The only outside site Shuijiao loads anything from: Pearson's media server, for the
 * textbook audio, and only when a student presses play. The CSP's media-src allows this
 * origin and nothing else (vite.config.ts; tools/check-dist.mjs holds it to that).
 */
export const AUDIO_ORIGIN = 'https://media.pearsoncmg.com';

/** A plain https address of an .mp3 file on Pearson's media server. */
export function isAudioUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return (
    u.origin === AUDIO_ORIGIN &&
    u.username === '' &&
    u.password === '' &&
    u.search === '' &&
    u.hash === '' &&
    u.href === url &&
    u.pathname.endsWith('.mp3')
  );
}

const text = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));

export const TrackSchema = v.strictObject({
  title: text(120),
  url: v.pipe(
    v.string(),
    v.check(isAudioUrl, `Tracks must be https:// addresses of .mp3 files on ${AUDIO_ORIGIN}.`),
  ),
  /**
   * A mistake on Pearson's side, explained in the track's lesson (tools/build-textbook-audio.ts):
   * "missing", the file isn't on their server, so it can't play; "repeat", the same file as an
   * earlier track, so it may not be the audio this lesson needs.
   */
  problem: v.optional(
    v.strictObject({
      kind: v.picklist(['missing', 'repeat']),
      note: text(300),
    }),
  ),
});

export const TrackGroupSchema = v.strictObject({
  name: text(80),
  tracks: v.pipe(v.array(TrackSchema), v.minLength(1), v.maxLength(200)),
});

export const LessonSchema = v.strictObject({
  name: text(80),
  groups: v.pipe(v.array(TrackGroupSchema), v.minLength(1), v.maxLength(10)),
});

export const TextbookAudioSchema = v.pipe(
  v.strictObject({
    book: text(120),
    source: v.pipe(
      v.string(),
      v.check((u) => u.startsWith(`${AUDIO_ORIGIN}/`), 'The source must be on the same site.'),
    ),
    lessons: v.pipe(v.array(LessonSchema), v.maxLength(100)),
  }),
  // A file may appear twice only where the later one is marked as a repeat.
  v.check((file) => {
    const urls = file.lessons
      .flatMap((l) => l.groups.flatMap((g) => g.tracks))
      .filter((t) => t.problem?.kind !== 'repeat')
      .map((t) => t.url);
    return new Set(urls).size === urls.length;
  }, 'A track is listed twice without being marked as a repeat.'),
);

export type TextbookAudio = v.InferOutput<typeof TextbookAudioSchema>;
export type Track = v.InferOutput<typeof TrackSchema>;
