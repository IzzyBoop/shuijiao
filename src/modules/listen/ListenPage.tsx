import { useEffect, useState } from 'preact/hooks';
import { href } from '../../core/router';
import { isNumberIn, readPref, writePref } from '../../core/safe/prefs';
import { ExternalLink } from '../../core/ui/ExternalLink';
import { Icon } from '../../core/ui/Icon';
import { LIST_PAGE, Pager, usePaging } from '../../core/ui/Pager';
import { SKIP_SECONDS, SPEEDS, type Speed, useAudioPlayer, useMediaSession } from './player';
import {
  BOOK,
  canPlay,
  findTracks,
  formatTime,
  type Lesson,
  LESSONS,
  neighbour,
  SOURCE,
  type Track,
  TRACKS,
} from './tracks';

const speedLabel = (s: Speed) => `${s}×`;

/** Short labels for a track with a problem; its section explains it in full. */
const PROBLEM_LABEL = {
  missing: "Not on Pearson's site",
  repeat: 'May be the wrong recording',
} as const;

const isNameList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= 20 && v.every((x) => typeof x === 'string' && x.length <= 80);

/** Keys that belong to whatever has focus: typing, a button, a slider, a link. */
const OWN_KEYS = 'input, select, textarea, button, a, summary, [contenteditable]';

export function ListenPage() {
  const player = useAudioPlayer();
  const [current, setCurrent] = useState<Track | null>(null);
  const [lesson, setLessonState] = useState(() =>
    readPref('listen.lesson', 0, isNumberIn(0, Math.max(0, LESSONS.length - 1))),
  );
  // Sections (Textbook, Student Activities Manual) the student has folded up, in every lesson.
  const [closed, setClosedState] = useState(() => new Set(readPref('listen.closed', [], isNameList)));
  const setOpen = (group: string, open: boolean) => {
    const next = new Set(closed);
    if (open) next.delete(group);
    else next.add(group);
    setClosedState(next);
    writePref('listen.closed', [...next]);
  };
  const [query, setQuery] = useState('');
  const q = query.trim();
  const found = q ? findTracks(TRACKS, q) : [];
  const paging = usePaging(found, [q], LIST_PAGE);

  const setLesson = (i: number) => {
    setLessonState(i);
    writePref('listen.lesson', i);
  };

  /** Called from the click (or key) itself, so phones let the sound start. */
  const pick = (track: Track) => {
    if (!canPlay(track)) return;
    if (current?.index === track.index && !player.state.failed) {
      player.toggle();
      return;
    }
    setCurrent(track);
    if (track.lessonIndex !== lesson) setLesson(track.lessonIndex);
    player.start(track);
  };

  // Previous and next skip a track that isn't on Pearson's site.
  const previous = current ? neighbour(TRACKS, current, -1) : undefined;
  const next = current ? neighbour(TRACKS, current, 1) : undefined;
  useMediaSession(current, player, {
    previous:
      previous &&
      (() => {
        pick(previous);
      }),
    next:
      next &&
      (() => {
        pick(next);
      }),
  });

  // Space plays and pauses, ← and → skip, unless the key belongs to what has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target instanceof Element && e.target.closest(OWN_KEYS)) return;
      if (e.key === ' ') player.toggle();
      else if (e.key === 'ArrowLeft') player.skip(-SKIP_SECONDS);
      else if (e.key === 'ArrowRight') player.skip(SKIP_SECONDS);
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  });

  const row = (track: Track, where?: string) => {
    const isCurrent = current?.index === track.index;
    const playing = isCurrent && player.state.playing;
    const playable = canPlay(track);
    const flag = track.problem && PROBLEM_LABEL[track.problem.kind];
    const name = `${track.title}${where ? `, ${where}` : ''}`;
    return (
      <li key={track.index} class={isCurrent ? 'listen-current' : undefined}>
        <button
          type="button"
          class="ink-button is-quiet listen-track"
          aria-current={isCurrent ? 'true' : undefined}
          aria-label={
            playable ? `${playing ? 'Pause' : 'Play'} ${name}${flag ? ` (${flag})` : ''}` : `${name}: ${flag}`
          }
          disabled={!playable}
          onClick={() => {
            pick(track);
          }}
        >
          <Icon name={!playable ? 'alert' : playing ? 'pause' : 'play'} />
          <span class="grow">
            <span class="listen-title">{track.title}</span>
            {where && <span class="ink-muted ink-small listen-where">{where}</span>}
            {flag && <span class="ink-small listen-flag">{flag}</span>}
          </span>
        </button>
      </li>
    );
  };

  /** One part of a lesson, folded up as the student left it, with its problems explained. */
  const section = (lessonShown: Lesson, group: Lesson['groups'][number]) => {
    const open = !closed.has(group.name);
    const problems = group.tracks.filter((t) => t.problem);
    return (
      <details
        key={`${lessonShown.name}|${group.name}`}
        class="ink-fold listen-group"
        open={open}
        onToggle={(e) => {
          const now = e.currentTarget.open;
          if (now !== open) setOpen(group.name, now);
        }}
      >
        <summary>
          <h2 class="ink-heading">{group.name}</h2>
          {!open && (
            <span class="fold-count ink-muted ink-small">
              {group.tracks.length} {group.tracks.length === 1 ? 'track' : 'tracks'}
            </span>
          )}
        </summary>
        {problems.length > 0 && (
          <div class="ink-notice is-caution listen-issues">
            <Icon name="alert" />
            <div>
              <p>
                <strong>
                  {problems.length === 1
                    ? "One track here has a problem on Pearson's side."
                    : `${problems.length} tracks here have problems on Pearson's side.`}
                </strong>{' '}
                Their own site has the same problem, so there's nothing to fix on your device.
              </p>
              <ul>
                {problems.map((t) => (
                  <li key={t.index}>
                    <strong>{t.title}</strong>: {t.problem?.note}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <ul class="list">{group.tracks.map((t) => row(t))}</ul>
      </details>
    );
  };

  const shownLesson = LESSONS[lesson];

  return (
    <>
      <div class="page-head">
        <h1>Listen</h1>
      </div>
      <p class="ink-muted">
        The audio for {BOOK}: the textbook and the Student Activities Manual. Pick a track to play it here,
        where you can slow it down and go back a few seconds at a time.
      </p>
      <p class="ink-small ink-muted">
        It plays from Pearson's site, so you need an internet connection. Audio © Pearson Education.
      </p>

      {LESSONS.length === 0 ? (
        <div class="ink-notice is-bad" role="alert">
          The track list couldn't be loaded. The audio is still on{' '}
          <ExternalLink url={SOURCE || 'https://media.pearsoncmg.com/'}>Pearson's site</ExternalLink>.
        </div>
      ) : (
        <section class="ink-panel" id="listen-tracks">
          <div class="listen-find">
            <div class="field">
              <label class="ink-label" for="listen-lesson">
                Lesson
              </label>
              <select
                class="ink-select"
                id="listen-lesson"
                value={String(lesson)}
                disabled={q !== ''}
                onChange={(e) => {
                  setLesson(Number(e.currentTarget.value));
                }}
              >
                {LESSONS.map((l, i) => (
                  <option key={l.name} value={String(i)}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div class="field">
              <label class="ink-label" for="listen-search">
                Search every lesson
              </label>
              <input
                class="ink-input"
                id="listen-search"
                type="search"
                value={query}
                placeholder="e.g. lesson 3 vocabulary"
                onInput={(e) => {
                  setQuery(e.currentTarget.value);
                }}
              />
            </div>
          </div>

          {q ? (
            <>
              <p class="ink-small ink-muted" aria-live="polite">
                {found.length === 0
                  ? `No track matches “${q}”.`
                  : `${found.length} ${found.length === 1 ? 'track matches' : 'tracks match'}.`}
              </p>
              <Pager paging={paging} label="Search result pages" />
              <ul class="list">{paging.shown.map((t) => row(t, `${t.lesson} · ${t.group}`))}</ul>
              <Pager paging={paging} label="Search result pages" bottom topId="listen-tracks" />
            </>
          ) : (
            shownLesson?.groups.map((group) => section(shownLesson, group))
          )}
        </section>
      )}

      {/* No controls attribute: the panel below is the player. preload="none": nothing is
          fetched from Pearson until a track is picked. */}
      <audio ref={player.ref} preload="none" />

      {current && (
        <section class="ink-panel listen-player" aria-label="Player">
          <div class="listen-now">
            <strong class="listen-title">{current.title}</strong>
            <span class="ink-muted ink-small">
              {current.lesson} · {current.group}
            </span>
          </div>
          <div class="listen-seek">
            <span class="ink-small ink-muted">{formatTime(player.state.time)}</span>
            <input
              type="range"
              min="0"
              max={String(player.state.duration || 0)}
              step="0.1"
              value={String(player.state.time)}
              disabled={!player.state.duration}
              aria-label="Position in the track"
              aria-valuetext={`${formatTime(player.state.time)} of ${formatTime(player.state.duration)}`}
              onInput={(e) => {
                player.seek(Number(e.currentTarget.value));
              }}
            />
            <span class="ink-small ink-muted">{formatTime(player.state.duration)}</span>
          </div>
          <div class="listen-controls">
            <div class="row">
              <button
                type="button"
                class="ink-button icon-only"
                aria-label="Previous track"
                title="Previous track"
                disabled={!previous}
                onClick={() => {
                  if (previous) pick(previous);
                }}
              >
                <Icon name="previous" />
              </button>
              <button
                class="ink-button"
                type="button"
                aria-label={`Back ${SKIP_SECONDS} seconds`}
                title={`Back ${SKIP_SECONDS} seconds (←)`}
                onClick={() => {
                  player.skip(-SKIP_SECONDS);
                }}
              >
                <Icon name="back" />
                <span aria-hidden="true">{SKIP_SECONDS}s</span>
              </button>
              <button
                type="button"
                class="ink-button is-primary icon-only listen-play"
                aria-label={player.state.playing ? 'Pause' : 'Play'}
                title={`${player.state.playing ? 'Pause' : 'Play'} (space)`}
                onClick={() => {
                  if (player.state.failed) player.start(current);
                  else player.toggle();
                }}
              >
                <Icon name={player.state.playing ? 'pause' : 'play'} />
              </button>
              <button
                class="ink-button"
                type="button"
                aria-label={`Ahead ${SKIP_SECONDS} seconds`}
                title={`Ahead ${SKIP_SECONDS} seconds (→)`}
                onClick={() => {
                  player.skip(SKIP_SECONDS);
                }}
              >
                <span aria-hidden="true">{SKIP_SECONDS}s</span>
                <Icon name="ahead" />
              </button>
              <button
                type="button"
                class="ink-button icon-only"
                aria-label="Next track"
                title="Next track"
                disabled={!next}
                onClick={() => {
                  if (next) pick(next);
                }}
              >
                <Icon name="next" />
              </button>
            </div>
            <div class="row">
              <label class="listen-speed">
                <span>Speed</span>
                <select
                  class="ink-select"
                  value={player.speed}
                  onChange={(e) => {
                    player.setSpeed(e.currentTarget.value as Speed);
                  }}
                >
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {speedLabel(s)}
                    </option>
                  ))}
                </select>
              </label>
              <label class="ink-check">
                <input
                  type="checkbox"
                  checked={player.repeat}
                  onChange={(e) => {
                    player.setRepeat(e.currentTarget.checked);
                  }}
                />
                <span>Repeat</span>
              </label>
            </div>
          </div>
          <div aria-live="polite">
            {player.state.failed ? (
              <div class="ink-notice is-bad listen-error">
                <span>
                  Couldn't play this track. Check your internet connection. If it keeps failing, Pearson may
                  have moved it; the original site is on the <a href={href('/resources')}>Resources</a> page.
                </span>
              </div>
            ) : (
              player.state.loading && <p class="ink-small ink-muted">Loading…</p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
