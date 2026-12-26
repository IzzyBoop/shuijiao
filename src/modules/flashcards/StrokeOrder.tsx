import { useEffect, useRef, useState } from 'preact/hooks';
import type { Card } from '../../core/db/model';
import { closePracticeNews } from '../../core/notices';
import { loadStrokes, strokeChars, StrokesUnavailable } from '../../core/lang/strokes';
import {
  PRACTICE_SIZES,
  STROKE_SPEEDS,
  updateStudyPrefs,
  useStudyPrefs,
  type PracticeSize,
  type StrokeSpeed,
} from '../../core/study-prefs';

// The animation library (MIT) loads on first use, so nobody pays for it until they look.
const loadWriter = () => import('hanzi-writer');
type Writer = InstanceType<Awaited<ReturnType<typeof loadWriter>>['default']>;

const SPEED: Record<StrokeSpeed, { label: string; speed: number; delay: number }> = {
  slow: { label: 'Slow', speed: 0.5, delay: 500 },
  normal: { label: 'Normal', speed: 1, delay: 250 },
  fast: { label: 'Fast', speed: 2.2, delay: 100 },
};
const SIZE = 220;
/** Misses on one stroke before practice flashes it as a hint. */
const HINT_AFTER = 3;
/**
 * How forgiving practice is about where a stroke lands (Hanzi Writer's default is 1). At 1, a
 * character written a little small or off-centre often had a right stroke marked wrong; at 1.5
 * it passes, while a wrong stroke (二's bottom line drawn first) is still a mistake.
 */
const LENIENCY = 1.5;

const strokesText = (n: number) => `${n} ${n === 1 ? 'stroke' : 'strokes'}`;

const reducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Colours from the current theme: strokes in the text colour, the radical in the accent
 *  (Ink's orange in 墨 Ink), and strokes still to come as a faint outline. In practice, the
 *  line being drawn is the text colour and hints flash in the accent. */
function themeColours() {
  const css = getComputedStyle(document.documentElement);
  const value = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const ink = document.documentElement.dataset.style === 'ink';
  const accent = ink ? value('--sun', '#ce5e32') : value('--accent', '#0969da');
  return {
    strokeColor: value('--text', '#333'),
    radicalColor: accent,
    outlineColor: value('--surface-2', '#ddd'),
    drawingColor: value('--text', '#333'),
    highlightColor: accent,
  };
}

/** Changes whenever the theme or style changes, so the drawing can be redone in new colours. */
function useThemeKey(): string {
  const read = () =>
    `${document.documentElement.dataset.theme ?? ''}|${document.documentElement.dataset.style ?? ''}`;
  const [key, setKey] = useState(read);
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setKey(read());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-style'],
    });
    return () => {
      observer.disconnect();
    };
  }, []);
  return key;
}

/**
 * "筆順 Stroke order" under the answer: how each character of the card is written,
 * animated stroke by stroke (mainland standard), with a practice mode for writing it
 * yourself by mouse, finger, or pencil. Folded up until opened; the student's choice is
 * remembered. Keys pressed inside it don't reach the study session.
 */
export function StrokeOrder({ card }: { card: Card }) {
  const prefs = useStudyPrefs();
  const [open, setOpen] = useState(prefs.strokesOpen);
  const chars = strokeChars(card.traditional);
  if (!prefs.showStrokes || chars.length === 0) return null;
  return (
    <details
      class="strokes"
      open={open}
      onToggle={(e) => {
        const now = e.currentTarget.open;
        setOpen(now);
        if (now !== prefs.strokesOpen) updateStudyPrefs({ strokesOpen: now });
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
      }}
    >
      <summary>
        <span lang="zh-Hant" class="hanzi-trad">
          筆順
        </span>{' '}
        Stroke order
      </summary>
      {open && (
        <StrokePanel
          card={card}
          speed={prefs.strokeSpeed}
          outline={prefs.practiceOutline}
          boxSize={prefs.practiceSize}
        />
      )}
    </details>
  );
}

const SIZE_LABEL: Record<PracticeSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };

function StrokePanel({
  card,
  speed,
  outline,
  boxSize,
}: {
  card: Card;
  speed: StrokeSpeed;
  outline: boolean;
  /** Practice only: the writing box's size. A change redraws it (see the ResizeObserver). */
  boxSize: PracticeSize;
}) {
  const trad = strokeChars(card.traditional);
  const simp = strokeChars(card.simplified);
  const differs = simp.length > 0 && simp.join('') !== trad.join('');
  const [script, setScript] = useState<'trad' | 'simp'>('trad');
  const chars = script === 'simp' && differs ? simp : trad;
  const [index, setIndex] = useState(0);
  const char = chars[Math.min(index, chars.length - 1)] ?? '';
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [count, setCount] = useState(0);
  /** Strokes shown in step mode; null while animating or showing the whole character. */
  const [step, setStep] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const [practising, setPractising] = useState(false);
  /** Practice so far: strokes written, misses, and whether the character is finished. */
  const [progress, setProgress] = useState({ done: 0, mistakes: 0, finished: false });
  const themeKey = useThemeKey();
  const box = useRef<HTMLDivElement>(null);
  const writer = useRef<Writer | null>(null);
  const size = useRef(SIZE);
  /** The writing box's width after the window changed it, so the drawing is redone to fit. */
  const [resized, setResized] = useState(0);
  const practisingNow = useRef(practising);
  practisingNow.current = practising;
  const outlineNow = useRef(outline);
  outlineNow.current = outline;

  /** Starts (or restarts) practice: the student writes each stroke in order and it is checked. */
  const beginPractice = (w: Writer) => {
    const current = () => writer.current === w;
    setStep(null);
    setProgress({ done: 0, mistakes: 0, finished: false });
    void (outlineNow.current ? w.showOutline({ duration: 0 }) : w.hideOutline({ duration: 0 }));
    void w.quiz({
      showHintAfterMisses: HINT_AFTER,
      leniency: LENIENCY,
      highlightOnComplete: !reducedMotion(),
      onCorrectStroke: (d) => {
        if (current()) setProgress((p) => ({ ...p, done: d.strokeNum + 1, mistakes: d.totalMistakes }));
      },
      onMistake: (d) => {
        if (current()) setProgress((p) => ({ ...p, mistakes: d.totalMistakes }));
      },
      onComplete: (d) => {
        if (current()) setProgress((p) => ({ ...p, mistakes: d.totalMistakes, finished: true }));
      },
    });
  };

  useEffect(() => {
    const el = box.current;
    if (!el || !char) return;
    let alive = true;
    setStatus('loading');
    setStep(null);
    // Practice has a bigger box that fits a phone: measure it once it's laid out.
    size.current = el.clientWidth || SIZE;
    void loadWriter().then(({ default: HanziWriter }) => {
      if (!alive) return;
      el.replaceChildren();
      const s = SPEED[speed];
      const w = HanziWriter.create(el, char, {
        width: size.current,
        height: size.current,
        padding: 8,
        showCharacter: false,
        showOutline: !practisingNow.current || outlineNow.current,
        strokeAnimationSpeed: reducedMotion() ? 8 : s.speed,
        delayBetweenStrokes: reducedMotion() ? 0 : s.delay,
        ...themeColours(),
        charDataLoader: (c, onLoad, onError) => {
          loadStrokes(c).then(
            (data) => {
              if (alive) setCount(data.strokes.length);
              onLoad(data);
            },
            (err: unknown) => {
              onError(err instanceof Error ? err : String(err));
            },
          );
        },
        onLoadCharDataSuccess: () => {
          if (!alive) return;
          setStatus('ready');
          if (practisingNow.current) beginPractice(w);
          else if (reducedMotion()) void w.showCharacter();
          else void w.animateCharacter();
        },
        onLoadCharDataError: (err) => {
          if (alive) setStatus(err instanceof StrokesUnavailable ? 'unavailable' : 'error');
        },
      });
      writer.current = w;
    });
    return () => {
      alive = false;
      writer.current = null;
      el.replaceChildren(); // removes the drawing (the library's own teardown uses innerHTML)
    };
  }, [char, speed, themeKey, retry, practising, resized]);

  // When the box changes size on its own (a phone turned sideways), draw it again to fit.
  // (The library's own resize uses innerHTML, which our Trusted Types policy rightly blocks.)
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(() => {
      const now = el.clientWidth;
      if (now > 0 && now !== size.current) setResized(now);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const w = writer.current;
    if (!practising || !w || status !== 'ready') return;
    void (outline ? w.showOutline() : w.hideOutline());
  }, [outline]);

  const startAgain = () => {
    if (writer.current) beginPractice(writer.current);
  };
  const hint = () => {
    if (!progress.finished) void writer.current?.highlightStroke(progress.done);
  };

  const replay = () => {
    setStep(null);
    void writer.current?.hideCharacter({ duration: 0 }).then(() => writer.current?.animateCharacter());
  };
  const nextStroke = () => {
    const w = writer.current;
    if (!w || count === 0) return;
    const at = step === null || step >= count ? 0 : step;
    const go = () => {
      setStep(at + 1);
      void w.animateStroke(at);
    };
    if (at === 0) void w.hideCharacter({ duration: 0 }).then(go);
    else go();
  };
  const showAll = () => {
    setStep(null);
    void writer.current?.showCharacter({ duration: 0 });
  };

  const button = (label: string, onClick: () => void, disabled = false) => (
    <button class="ink-button" type="button" disabled={disabled || status !== 'ready'} onClick={onClick}>
      {label}
    </button>
  );

  const mistakes = `${progress.mistakes} ${progress.mistakes === 1 ? 'mistake' : 'mistakes'}`;
  let countText: string;
  if (status === 'loading') countText = 'Loading…';
  else if (status !== 'ready') countText = '';
  else if (!practising) countText = step === null ? strokesText(count) : `Stroke ${step} of ${count}`;
  else if (progress.finished)
    countText = progress.mistakes === 0 ? 'Well done! No mistakes.' : `Finished, with ${mistakes}.`;
  else
    countText = `Draw stroke ${progress.done + 1} of ${count}${progress.mistakes > 0 ? ` · ${mistakes}` : ''}`;

  return (
    <div class="strokes-panel">
      {(chars.length > 1 || differs) && (
        <div class="strokes-picker">
          {chars.length > 1 && (
            <div class="strokes-chars" role="group" aria-label="Character">
              {chars.map((c, i) => (
                <button
                  key={`${script}-${c}`}
                  type="button"
                  class="ink-button strokes-char hanzi-trad"
                  lang={script === 'simp' ? 'zh-Hans' : 'zh-Hant'}
                  aria-pressed={c === char}
                  onClick={() => {
                    setIndex(i);
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          {differs && (
            <div class="ink-segmented" role="group" aria-label="Characters">
              {(['trad', 'simp'] as const).map((sc) => (
                <button
                  class="ink-button"
                  key={sc}
                  type="button"
                  aria-pressed={script === sc}
                  onClick={() => {
                    setScript(sc);
                    setIndex(0);
                  }}
                >
                  {sc === 'trad' ? '繁 Traditional' : '简 Simplified'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div class="ink-segmented" role="group" aria-label="Watch or practice">
        {([false, true] as const).map((practise) => (
          <button
            class="ink-button"
            key={String(practise)}
            type="button"
            aria-pressed={practising === practise}
            onClick={() => {
              setPractising(practise);
              if (practise) closePracticeNews(); // they've found it: no need to announce it
            }}
          >
            {practise ? 'Practice' : 'Watch'}
          </button>
        ))}
      </div>

      <div class="strokes-stage">
        <div
          ref={box}
          class={practising ? `strokes-canvas is-practice size-${boxSize}` : 'strokes-canvas'}
          role="img"
          aria-label={
            practising
              ? `Writing box for ${char}: draw each stroke in order`
              : `How to write ${char}${count ? `, ${strokesText(count)}` : ''}`
          }
        />
        {status === 'unavailable' && (
          <p class="ink-small ink-muted strokes-message">Stroke order isn't available for {char}.</p>
        )}
        {status === 'error' && (
          <p class="ink-small ink-muted strokes-message">
            Couldn't load the stroke order. Check your connection.{' '}
            <button
              class="ink-button"
              type="button"
              onClick={() => {
                setRetry((n) => n + 1);
              }}
            >
              Try again
            </button>
          </p>
        )}
      </div>

      <p class="ink-small ink-muted strokes-count" aria-live="polite">
        {countText}
      </p>

      {practising ? (
        <>
          <div class="row strokes-controls">
            {button('Start again', startAgain)}
            {button('Hint', hint, progress.finished)}
          </div>
          <div class="ink-segmented" role="group" aria-label="Outline">
            {([true, false] as const).map((trace) => (
              <button
                class="ink-button"
                key={String(trace)}
                type="button"
                aria-pressed={outline === trace}
                onClick={() => {
                  updateStudyPrefs({ practiceOutline: trace });
                }}
              >
                {trace ? 'Trace' : 'From memory'}
              </button>
            ))}
          </div>
          <div class="ink-segmented" role="group" aria-label="Box size">
            {PRACTICE_SIZES.map((sz) => (
              <button
                class="ink-button"
                key={sz}
                type="button"
                aria-pressed={boxSize === sz}
                onClick={() => {
                  updateStudyPrefs({ practiceSize: sz });
                }}
              >
                {SIZE_LABEL[sz]}
              </button>
            ))}
          </div>
          <p class="ink-small ink-muted strokes-tip">
            {outline
              ? 'Draw over the faint outline, one stroke at a time.'
              : 'No outline: write it from memory, one stroke at a time.'}{' '}
            After {HINT_AFTER} misses, the stroke flashes as a hint. This is only practice, so it doesn't rate
            the card.
          </p>
        </>
      ) : (
        <>
          <div class="row strokes-controls">
            {button('Replay', replay)}
            {button('Next stroke', nextStroke)}
            {button('Show all', showAll)}
          </div>
          <div class="ink-segmented strokes-speed" role="group" aria-label="Speed">
            {STROKE_SPEEDS.map((sp) => (
              <button
                class="ink-button"
                key={sp}
                type="button"
                aria-pressed={speed === sp}
                onClick={() => {
                  updateStudyPrefs({ strokeSpeed: sp });
                }}
              >
                {SPEED[sp].label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
