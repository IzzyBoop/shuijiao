import { useEffect, useRef, useState } from 'preact/hooks';
import { isOneOf, readPref, writePref } from '../../core/safe/prefs';
import { BOOK, type Track } from './tracks';

export const SPEEDS = ['0.5', '0.6', '0.75', '0.9', '1', '1.25', '1.5'] as const;
export type Speed = (typeof SPEEDS)[number];

/** How far the back and ahead buttons (and the ← → keys) skip, in seconds. */
export const SKIP_SECONDS = 5;

export interface PlayerState {
  playing: boolean;
  /** Waiting for Pearson's server (starting, or after a seek). */
  loading: boolean;
  time: number;
  duration: number;
  failed: boolean;
}

const IDLE: PlayerState = { playing: false, loading: false, time: 0, duration: 0, failed: false };

/**
 * One <audio> element, driven by Shuijiao's own controls. `start` must be called straight
 * from a click or key handler: iPhones only let sound start inside the tap that asked for it.
 */
export function useAudioPlayer() {
  const ref = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<PlayerState>(IDLE);
  const [speed, setSpeedState] = useState<Speed>(() => readPref('listen.speed', '1', isOneOf(SPEEDS)));
  const [repeat, setRepeatState] = useState(false);

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    // What each of the element's events changes.
    const changes: Record<string, () => Partial<PlayerState>> = {
      play: () => ({ playing: true, failed: false }),
      pause: () => ({ playing: false, loading: false }),
      ended: () => ({ playing: false, loading: false }),
      waiting: () => ({ loading: true }),
      playing: () => ({ loading: false }),
      canplay: () => ({ loading: false }),
      timeupdate: () => ({ time: a.currentTime }),
      seeked: () => ({ time: a.currentTime }),
      durationchange: () => ({ duration: Number.isFinite(a.duration) ? a.duration : 0 }),
      // A failed load: offline, or Pearson has moved or removed the file.
      error: () => ({ playing: false, loading: false, failed: true }),
    };
    const handlers = Object.entries(changes).map(([type, change]) => {
      const fn = () => {
        setState((s) => ({ ...s, ...change() }));
      };
      return [type, fn] as const;
    });
    for (const [type, fn] of handlers) a.addEventListener(type, fn);
    return () => {
      for (const [type, fn] of handlers) a.removeEventListener(type, fn);
    };
  }, []);

  const start = (track: Track) => {
    const a = ref.current;
    if (!a) return;
    setState({ ...IDLE, loading: true });
    a.src = track.url;
    // Loading a new file resets the speed to the default one, so set both.
    a.defaultPlaybackRate = Number(speed);
    a.playbackRate = Number(speed);
    a.preservesPitch = true;
    a.loop = repeat;
    // A rejected play() is reported through the element's own events (error, pause), or is
    // an earlier play() being replaced by this one.
    a.play().catch(() => undefined);
  };

  const play = () => {
    const a = ref.current;
    if (a?.src) a.play().catch(() => undefined);
  };

  const pause = () => {
    ref.current?.pause();
  };

  const toggle = () => {
    if (ref.current?.paused) play();
    else pause();
  };

  const seek = (to: number) => {
    const a = ref.current;
    if (!a?.src || !Number.isFinite(a.duration)) return;
    a.currentTime = Math.min(Math.max(0, to), a.duration);
    setState((s) => ({ ...s, time: a.currentTime }));
  };

  const skip = (by: number) => {
    seek((ref.current?.currentTime ?? 0) + by);
  };

  const setSpeed = (next: Speed) => {
    setSpeedState(next);
    writePref('listen.speed', next);
    const a = ref.current;
    if (a) {
      a.defaultPlaybackRate = Number(next);
      a.playbackRate = Number(next);
    }
  };

  const setRepeat = (on: boolean) => {
    setRepeatState(on);
    if (ref.current) ref.current.loop = on;
  };

  return { ref, state, speed, repeat, start, play, pause, toggle, seek, skip, setSpeed, setRepeat };
}

export type AudioPlayer = ReturnType<typeof useAudioPlayer>;

type Handler = Parameters<MediaSession['setActionHandler']>;

/**
 * The phone's lock screen, notification and headphone buttons: what's playing, and
 * play/pause, previous/next, and skipping. No artwork, so nothing is fetched for it.
 */
export function useMediaSession(
  track: Track | null,
  player: AudioPlayer,
  go: { previous: (() => void) | undefined; next: (() => void) | undefined },
) {
  const session = 'mediaSession' in navigator ? navigator.mediaSession : null;

  useEffect(() => {
    if (!session || !track) return;
    session.metadata = new MediaMetadata({
      title: track.title,
      artist: BOOK,
      album: `${track.lesson} · ${track.group}`,
    });
    return () => {
      session.metadata = null;
    };
  }, [session, track]);

  useEffect(() => {
    if (!session) return;
    session.playbackState = player.state.playing ? 'playing' : track ? 'paused' : 'none';
  }, [session, track, player.state.playing]);

  // Handlers are set again on every render so they always see the current track and state.
  useEffect(() => {
    if (!session) return;
    const set = (...[action, fn]: Handler) => {
      try {
        session.setActionHandler(action, track ? fn : null);
      } catch {
        // This browser doesn't support that action.
      }
    };
    set('play', () => {
      player.play();
    });
    set('pause', () => {
      player.pause();
    });
    set('previoustrack', go.previous ?? null);
    set('nexttrack', go.next ?? null);
    set('seekbackward', (d) => {
      player.skip(-(d.seekOffset ?? SKIP_SECONDS));
    });
    set('seekforward', (d) => {
      player.skip(d.seekOffset ?? SKIP_SECONDS);
    });
    set('seekto', (d) => {
      if (d.seekTime !== undefined) player.seek(d.seekTime);
    });
  });

  useEffect(
    () => () => {
      if (!session) return;
      for (const action of [
        'play',
        'pause',
        'previoustrack',
        'nexttrack',
        'seekbackward',
        'seekforward',
        'seekto',
      ] as const) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // Not supported.
        }
      }
      session.playbackState = 'none';
    },
    [session],
  );
}
