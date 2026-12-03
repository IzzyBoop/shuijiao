import { useEffect, useState } from 'preact/hooks';
import { href } from '../../core/router';
import { isNumberIn, readPref, writePref } from '../../core/safe/prefs';
import { ExternalLink } from '../../core/ui/ExternalLink';
import { Icon } from '../../core/ui/Icon';
import { LIST_PAGE, Pager, usePaging } from '../../core/ui/Pager';
import { SKIP_SECONDS, SPEEDS, type Speed, useAudioPlayer, useMediaSession } from './player';
import { BOOK, findTracks, formatTime, LESSONS, SOURCE, type Track, TRACKS } from './tracks';

const speedLabel = (s: Speed) => `${s}×`;

/** Keys that belong to whatever has focus: typing, a button, a slider, a link. */
const OWN_KEYS = 'input, select, textarea, button, a, summary, [contenteditable]';

export function ListenPage() {
  const player = useAudioPlayer();
  const [current, setCurrent] = useState<Track | null>(null);
  const [lesson, setLessonState] = useState(() =>
    readPref('listen.lesson', 0, isNumberIn(0, Math.max(0, LESSONS.length - 1))),
  );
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
    if (current?.index === track.index && !player.state.failed) {
      player.toggle();
      return;
    }
    setCurrent(track);
    if (track.lessonIndex !== lesson) setLesson(track.lessonIndex);
    player.start(track);
  };

  const previous = current && current.index > 0 ? TRACKS[current.index - 1] : undefined;
  const next = current ? TRACKS[current.index + 1] : undefined;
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
    return (
      <li key={track.index} class={isCurrent ? 'listen-current' : undefined}>
        <button
          type="button"
          class="ghost listen-track"
          aria-current={isCurrent ? 'true' : undefined}
          aria-label={`${playing ? 'Pause' : 'Play'} ${track.title}${where ? `, ${where}` : ''}`}
          onClick={() => {
            pick(track);
          }}
        >
          <Icon name={playing ? 'pause' : 'play'} />
          <span class="grow">
            <span class="listen-title">{track.title}</span>
            {where && <span class="muted small listen-where">{where}</span>}
          </span>
        </button>
      </li>
    );
  };

  const shownLesson = LESSONS[lesson];

  return (
    <>
      <div class="page-head">
        <h1>Listen</h1>
      </div>
      <p class="muted">
        The audio for {BOOK}: the textbook and the Student Activities Manual. Pick a track to play it here,
        where you can slow it down and go back a few seconds at a time.
      </p>
      <p class="small muted">
        It plays from Pearson's site, so you need an internet connection. Audio © Pearson Education.
      </p>

      {LESSONS.length === 0 ? (
        <div class="notice error" role="alert">
          The track list couldn't be loaded. The audio is still on{' '}
          <ExternalLink url={SOURCE || 'https://media.pearsoncmg.com/'}>Pearson's site</ExternalLink>.
        </div>
      ) : (
        <section class="panel" id="listen-tracks">
          <div class="listen-find">
            <div class="field">
              <label class="field-label" for="listen-lesson">
                Lesson
              </label>
              <select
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
              <label class="field-label" for="listen-search">
                Search every lesson
              </label>
              <input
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
              <p class="small muted" aria-live="polite">
                {found.length === 0
                  ? `No track matches “${q}”.`
                  : `${found.length} ${found.length === 1 ? 'track matches' : 'tracks match'}.`}
              </p>
              <Pager paging={paging} label="Search result pages" />
              <ul class="list">{paging.shown.map((t) => row(t, `${t.lesson} · ${t.group}`))}</ul>
              <Pager paging={paging} label="Search result pages" bottom topId="listen-tracks" />
            </>
          ) : (
            shownLesson?.groups.map((group) => (
              <div key={group.name} class="listen-group">
                <h2>{group.name}</h2>
                <ul class="list">{group.tracks.map((t) => row(t))}</ul>
              </div>
            ))
          )}
        </section>
      )}

      {/* No controls attribute: the panel below is the player. preload="none": nothing is
          fetched from Pearson until a track is picked. */}
      <audio ref={player.ref} preload="none" />

      {current && (
        <section class="panel listen-player" aria-label="Player">
          <div class="listen-now">
            <strong class="listen-title">{current.title}</strong>
            <span class="muted small">
              {current.lesson} · {current.group}
            </span>
          </div>
          <div class="listen-seek">
            <span class="small muted">{formatTime(player.state.time)}</span>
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
            <span class="small muted">{formatTime(player.state.duration)}</span>
          </div>
          <div class="listen-controls">
            <div class="row">
              <button
                type="button"
                class="icon-only"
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
                class="primary icon-only listen-play"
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
                class="icon-only"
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
              <label class="check">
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
              <div class="notice error listen-error">
                <span>
                  Couldn't play this track. Check your internet connection. If it keeps failing, Pearson may
                  have moved it; the original site is on the <a href={href('/resources')}>Resources</a> page.
                </span>
              </div>
            ) : (
              player.state.loading && <p class="small muted">Loading…</p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
