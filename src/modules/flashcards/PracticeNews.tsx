import { useState } from 'preact/hooks';
import shui from 'hanzi-writer-data/水.json';
import { closePracticeNews, practiceNewsClosed } from '../../core/notices';
import { href } from '../../core/router';
import { Icon } from '../../core/ui/Icon';

/**
 * On the Study page: tells students about writing practice, with a small picture of 水
 * being written the way Practice works (a line is drawn, then the stroke snaps in).
 * Shown until closed or until Practice is first used, then never again.
 */
export function PracticeNews() {
  const [show, setShow] = useState(() => !practiceNewsClosed());
  if (!show) return null;
  return (
    <div class="ink-notice practice-news">
      <svg class="practice-demo" viewBox="0 0 1024 1024" aria-hidden="true" focusable="false">
        <g transform="scale(1, -1) translate(0, -900)">
          {shui.strokes.map((d) => (
            <path key={d} class="practice-demo-outline" d={d} />
          ))}
          {shui.strokes.map((d, i) => (
            <path key={d} class={`practice-demo-stroke s${i + 1}`} d={d} />
          ))}
          {shui.medians.map((points, i) => (
            <polyline
              key={i}
              class={`practice-demo-pen s${i + 1}`}
              points={points.map((p) => p.join(',')).join(' ')}
              pathLength={1}
            />
          ))}
        </g>
      </svg>
      <span class="grow">
        <strong>New: write the characters yourself.</strong> On a card's answer, open{' '}
        <strong>
          <span lang="zh-Hant" class="hanzi-trad">
            筆順
          </span>{' '}
          Stroke order
        </strong>{' '}
        and choose <strong>Practice</strong>, then draw with a mouse, a finger, or an Apple Pencil.{' '}
        <a href={href('/help/studying')}>How it works</a>
      </span>
      <button
        type="button"
        class="ink-button is-quiet icon-only notice-close"
        aria-label="Close this message"
        title="Close"
        onClick={() => {
          closePracticeNews();
          setShow(false);
        }}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}
