import type { Deck } from '../../core/db/model';
import { store } from '../../core/db/store';
import { href } from '../../core/router';
import { Pinyin, Trad } from '../../core/ui/chinese';
import { useAsync } from '../../core/ui/useAsync';
import {
  accuracyByDeck,
  accuracySince,
  forecast,
  heatmap,
  streaks,
  RECOVERED_AFTER,
  troubleCards,
  type Forecast,
  type HeatDay,
} from './progress-stats';
import { activeTemplates } from './session-data';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const shortDate = (time: number) =>
  new Date(time).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
/**
 * A share (0–1) as a whole percentage, for SVG bar lengths. The bars are SVG shapes so
 * their sizes are attributes, not inline styles (see the Content Security Policy in
 * SECURITY.md).
 */
const percent = (share: number) => Math.round(Math.min(1, Math.max(0, share)) * 100);
const weekdayName = (time: number) => new Date(time).toLocaleDateString(undefined, { weekday: 'short' });

/**
 * The Progress part of the Study page: streaks, a calendar of study days, the reviews
 * coming up, how well each deck is remembered, and the cards forgotten most often. It
 * loads on its own, after the rest of the page, so studying never waits for it.
 */
export function ProgressSection({ decks }: { decks: readonly Deck[] }) {
  const data = useAsync(async () => {
    const now = Date.now();
    const [times, logs, cards, templates, active] = await Promise.all([
      store.listReviewTimes(),
      store.listReviewLogsSince(accuracySince(now)),
      store.listCards(),
      store.listTemplates(),
      activeTemplates(),
    ]);
    const live = new Set(cards.map((c) => c.id));
    const states = (await store.listReviewStates(templates.map((t) => t.id))).filter((s) =>
      live.has(s.cardId),
    );
    const activeIds = new Set(active.map((t) => t.id));
    const studied = states.filter((s) => activeIds.has(s.templateId));
    // Only the forgotten cards' history is needed, to see which have stuck again since.
    const forgotten = [...new Set(studied.filter((s) => s.lapses > 0).map((s) => s.cardId))];
    const forgottenLogs = await store.listReviewLogsForCards(forgotten);
    return {
      reviewed: times.length > 0,
      streak: streaks(times, now),
      weeks: heatmap(times, now),
      coming: forecast(studied, now),
      answers30: logs.length,
      accuracy: accuracyByDeck(logs, cards, decks),
      trouble: troubleCards(studied, cards, forgottenLogs),
    };
  }, [decks]);

  const p = data.data;
  if (!p) return null; // loading, or it failed: the rest of the page matters more
  return (
    <section class="ink-panel stack progress" aria-labelledby="progress-heading">
      <h2 class="ink-heading" id="progress-heading">
        Progress
      </h2>
      {!p.reviewed ? (
        <p class="ink-muted">Your progress shows up here once you've studied a few cards.</p>
      ) : (
        <>
          <div class="stat-tiles">
            <div class="stat-tile">
              <div class="stat-tile-value">{p.streak.current}</div>
              <div class="stat-tile-label">{p.streak.current === 1 ? 'day' : 'days'} in a row</div>
            </div>
            <div class="stat-tile">
              <div class="stat-tile-value">{p.streak.longest}</div>
              <div class="stat-tile-label">longest streak (days)</div>
            </div>
            <div class="stat-tile">
              <div class="stat-tile-value">{p.answers30}</div>
              <div class="stat-tile-label">answers in the last 30 days</div>
            </div>
          </div>

          <h3 class="ink-label">Study days</h3>
          <Heatmap weeks={p.weeks} />

          <h3 class="ink-label">Coming up</h3>
          <ForecastBars coming={p.coming} />

          {p.accuracy.length > 0 && (
            <>
              <h3 class="ink-label">Remembered in the last 30 days</h3>
              <ul class="ink-meters is-stacked accuracy-list">
                {p.accuracy.map(({ deck, answers, share }) => (
                  <li key={deck.id} class="ink-meter">
                    <span class="ink-meter-label">
                      {deck.name}
                      <small>Good or Easy, of {plural(answers, 'answer')}</small>
                    </span>
                    <svg
                      class="ink-meter-bar"
                      viewBox="0 0 100 6"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <rect class="ink-meter-track" width="100" height="6" />
                      <rect class="ink-meter-fill" width={percent(share)} height="6" />
                    </svg>
                    <span class="ink-meter-count">{percent(share)}%</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 class="ink-label">Cards you keep forgetting</h3>
          {p.trouble.length === 0 ? (
            <p class="ink-muted ink-small">
              None right now. A card you forget after learning it shows up here until you've remembered it{' '}
              {RECOVERED_AFTER} times in a row.
            </p>
          ) : (
            <>
              <p class="ink-muted ink-small">
                Forgotten after you'd learned them. A note or an example sentence on the card can help it
                stick. Remember one {RECOVERED_AFTER} times in a row and it leaves this list.
              </p>
              <ul class="list trouble-list">
                {p.trouble.map(({ card, lapses }) => (
                  <li key={card.id}>
                    <div class="grow">
                      <Trad text={card.traditional} /> <Pinyin text={card.pinyin} />
                      <div class="ink-muted ink-small truncate">{card.meaning}</div>
                    </div>
                    <span class="ink-small ink-muted">
                      forgotten {lapses === 1 ? 'once' : `${lapses} times`}
                    </span>
                    <a
                      class="ink-button"
                      href={href(`/cards/${card.id}`)}
                      aria-label={`Edit ${card.traditional}`}
                    >
                      Edit
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Heatmap({ weeks }: { weeks: HeatDay[][] }) {
  const days = weeks.flat().filter((d) => !d.future);
  const studied = days.filter((d) => d.count > 0).length;
  // A month's name over the week it starts in (and over the first week, unless the next
  // month starts too soon after it to leave room for both names).
  const monthOf = (i: number) => new Date(weeks[i]?.[0]?.time ?? 0).getMonth();
  const starts = weeks.map((_, i) => i > 0 && monthOf(i) !== monthOf(i - 1));
  const firstChange = starts.indexOf(true);
  const month = (column: HeatDay[], i: number) => {
    const first = column[0];
    const show = starts[i] === true || (i === 0 && (firstChange === -1 || firstChange >= 3));
    return first && show ? new Date(first.time).toLocaleDateString(undefined, { month: 'short' }) : '';
  };
  return (
    <div
      class="ink-heatmap"
      role="img"
      aria-label={`Reviews per day over the last ${weeks.length} weeks: you studied on ${plural(studied, 'day')}.`}
    >
      <div class="ink-heatmap-months" aria-hidden="true">
        {weeks.map((column, i) => (
          <span key={i}>{month(column, i)}</span>
        ))}
      </div>
      <div class="ink-heatmap-body" aria-hidden="true">
        <div class="ink-heatmap-days">
          <span>Mon</span>
          <span />
          <span>Wed</span>
          <span />
          <span>Fri</span>
          <span />
          <span />
        </div>
        <div class="ink-heatmap-grid">
          {weeks.flat().map((d) => (
            <span
              key={d.key}
              class={`ink-heat ${d.future ? 'is-future' : `is-${d.level}`}`}
              title={d.future ? undefined : `${shortDate(d.time)}: ${plural(d.count, 'answer')}`}
            />
          ))}
        </div>
      </div>
      <div class="ink-heatmap-key" aria-hidden="true">
        <span>Less</span>
        {([0, 1, 2, 3, 4] as const).map((l) => (
          <span key={l} class={`ink-heat is-${l}`} />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}

function ForecastBars({ coming }: { coming: Forecast }) {
  const max = Math.max(1, ...coming.days.map((d) => d.count));
  const label = (time: number, i: number) => (i === 0 ? 'Today' : weekdayName(time));
  // A day with any reviews gets at least a sliver of bar, so it doesn't read as empty.
  const height = (count: number) => (count === 0 ? 0 : Math.max(4, Math.round((count / max) * 64)));
  return (
    <>
      <ul
        class="ink-bars forecast"
        role="img"
        aria-label={`Cards due: ${coming.days.map((d, i) => `${label(d.time, i)} ${d.count}`).join(', ')}.`}
      >
        {coming.days.map((d, i) => (
          <li
            key={d.time}
            class={i === 0 ? 'is-current' : undefined}
            title={`${shortDate(d.time)}: ${plural(d.count, 'card')}`}
          >
            <span class="ink-bars-count">{d.count}</span>
            <svg class="ink-bars-plot" viewBox="0 0 16 64" preserveAspectRatio="none">
              <rect
                class="ink-bars-fill"
                x="0"
                y={64 - height(d.count)}
                width="16"
                height={height(d.count)}
              />
            </svg>
            <span class="ink-bars-name">{label(d.time, i)}</span>
          </li>
        ))}
      </ul>
      <p class="ink-small ink-muted">{plural(coming.next30, 'review')} due in the next 30 days.</p>
    </>
  );
}
