import { LoadError } from '../../core/ui/LoadError';
import { store } from '../../core/db/store';
import { andList } from '../../core/format';
import { setPendingImport } from '../../core/import/pending';
import { href, navigate } from '../../core/router';
import { Pinyin, Trad } from '../../core/ui/chinese';
import { Icon } from '../../core/ui/Icon';
import { Pager, usePaging } from '../../core/ui/Pager';
import { useAsync } from '../../core/ui/useAsync';
import {
  loadCourseDeck,
  markCourseSeen,
  summarizeCourse,
  type CourseCardStatus,
  type CourseDeckSummary,
} from './course-deck';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const STATUS_BADGE: Record<CourseCardStatus, { label: string; class: string }> = {
  new: { label: 'New to you', class: 'ink-chip is-signal' },
  have: { label: 'You have it', class: 'ink-chip is-good' },
  changed: { label: 'Yours is different', class: 'ink-chip is-caution' },
};

export function CoursePage() {
  const data = useAsync(async () => {
    const load = await loadCourseDeck();
    if (load.kind !== 'ok') return { load, summary: null, myCount: 0 };
    const [mine, duplicates] = await Promise.all([
      store.listCards(),
      store.findImportDuplicates(load.backup),
    ]);
    const summary = summarizeCourse(load.backup, mine, duplicates);
    await markCourseSeen(store, load.backup.exportedAt, summary.counts.new); // for the Study page's banner
    return { load, summary, myCount: mine.length };
  }, []);

  const head = (canImport: (() => void) | null) => (
    <div class="page-head">
      <h1>Course cards</h1>
      {canImport && (
        <button type="button" class="ink-button is-primary" onClick={canImport}>
          <Icon name="download" /> Import these cards
        </button>
      )}
    </div>
  );

  if (data.error) return <LoadError error={data.error} retry={data.reload} what="the course cards" />;
  if (!data.data) {
    return (
      <>
        {head(null)}
        <p class="ink-muted">Loading…</p>
      </>
    );
  }

  const { load, summary, myCount } = data.data;
  if (load.kind === 'none' || (load.kind === 'ok' && summary?.total === 0)) {
    return (
      <>
        {head(null)}
        <section class="ink-panel stack">
          <p>There are no course cards yet. Check back after the next class.</p>
          <p>
            <a class="ink-button" href={href('/')}>
              Back to Study
            </a>
          </p>
        </section>
      </>
    );
  }
  if (load.kind === 'error' || !summary) {
    return (
      <>
        {head(null)}
        <div class="ink-notice is-bad" role="alert">
          <Icon name="alert" />
          <span class="grow">{load.kind === 'error' ? load.message : 'Something went wrong.'}</span>
          <button class="ink-button" type="button" onClick={data.reload}>
            Try again
          </button>
        </div>
      </>
    );
  }

  const updated = new Date(summary.updatedAt).toLocaleDateString(undefined, { dateStyle: 'long' });
  const importNow = () => {
    setPendingImport({
      backup: load.backup,
      source: 'course',
      label: `Updated ${updated}`,
      back: { path: '/course', label: 'Course cards' },
    });
    navigate('/import');
  };
  const { counts } = summary;
  const compare = myCount > 0;
  const kinds = [plural(summary.words, 'word'), plural(summary.sentences, 'sentence')].filter(
    (s) => !s.startsWith('0 '),
  );

  return (
    <>
      {head(importNow)}

      <section class="ink-panel stack">
        <p>
          The cards for our course, ready to add to your own. They're updated as the course goes on, so check
          back after new lessons.
        </p>
        <div class="course-stats">
          <div>
            <div class="stat">{summary.total}</div>
            <div class="ink-muted ink-small">{andList(kinds)}</div>
          </div>
          <div>
            <div class="stat">{summary.decks.length}</div>
            <div class="ink-muted ink-small">{summary.decks.length === 1 ? 'deck' : 'decks'}</div>
          </div>
          <div>
            <div class="stat-text">{updated}</div>
            <div class="ink-muted ink-small">last updated</div>
          </div>
        </div>
        {compare &&
          (counts.new === 0 && counts.changed === 0 ? (
            <div class="ink-notice is-good" role="status">
              <Icon name="check" /> You already have all of these cards.
            </div>
          ) : (
            <p>
              Compared with your cards:{' '}
              {andList(
                [
                  counts.new > 0 && `${counts.new} new to you`,
                  counts.have > 0 && `${counts.have} you already have`,
                  counts.changed > 0 &&
                    `${counts.changed} you have, but with different details (you choose which to keep)`,
                ].filter((s): s is string => typeof s === 'string'),
              )}
              .
            </p>
          ))}
        <p class="ink-small ink-muted">
          Importing lets you choose which decks the cards go into and what to do with cards you already have.
          Nothing changes until you confirm. Your study progress is kept.
        </p>
      </section>

      {summary.decks.map((deck) => (
        <CourseDeck key={deck.id || 'other'} deck={deck} compare={compare} />
      ))}
    </>
  );
}

/** One deck of course cards, folded away until opened, a page at a time. */
function CourseDeck({ deck, compare }: { deck: CourseDeckSummary; compare: boolean }) {
  const paging = usePaging(deck.cards, []);
  const fresh = deck.cards.filter((c) => c.status === 'new').length;
  const topId = `course-deck-${deck.id || 'other'}`;
  return (
    <details class="ink-panel course-deck" id={topId}>
      <summary>
        <span class="course-deck-name">{deck.name}</span>{' '}
        <span class="ink-muted ink-small">
          {plural(deck.cards.length, 'card')}
          {compare && fresh > 0 ? ` · ${fresh} new to you` : ''}
        </span>
      </summary>
      <div class="stack">
        <Pager paging={paging} label={`${deck.name} pages`} />
        <ul class="list card-list">
          {paging.shown.map(({ card, status }) => (
            <li key={card.id}>
              <div class="grow">
                <div class="row">
                  <Trad text={card.traditional} class="card-row-hanzi" />
                  <Pinyin text={card.pinyin} />
                  {compare && <span class={STATUS_BADGE[status].class}>{STATUS_BADGE[status].label}</span>}
                </div>
                <div class="ink-muted ink-small truncate">{card.meaning}</div>
              </div>
            </li>
          ))}
        </ul>
        <Pager paging={paging} label={`${deck.name} pages`} bottom topId={topId} />
      </div>
    </details>
  );
}
