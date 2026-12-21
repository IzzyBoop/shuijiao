import { useState } from 'preact/hooks';
import { store } from '../../core/db/store';
import { ImportBackupButton } from '../../core/import/ImportBackupButton';
import { backupReminderAfterMs, backupReminderSnoozed, snoozeBackupReminder } from '../../core/notices';
import { andList } from '../../core/format';
import { href } from '../../core/router';
import { countQueue } from '../../core/srs/queue';
import { Icon } from '../../core/ui/Icon';
import { useAsync } from '../../core/ui/useAsync';
import { loadOverview } from './session-data';
import { tagSlug } from '../../core/tags';
import { PracticeNews } from './PracticeNews';
import { StorageTip } from './StorageTip';
import { ProgressSection } from './ProgressSection';
import { CourseBanner } from '../course/CourseBanner';
import { LoadError } from '../../core/ui/LoadError';
import { reportProblemUrl } from '../../core/report';
import { ExternalLink } from '../../core/ui/ExternalLink';
import { updateStudyPrefs, useStudyPrefs } from '../../core/study-prefs';
import { LIST_PAGE, Pager, usePaging } from '../../core/ui/Pager';
import type { ComponentChildren, VNode } from 'preact';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function StudyHome() {
  const data = useAsync(async () => {
    const decks = await store.listDecks();
    const overview = await loadOverview(decks.map((d) => d.id));
    const all = overview.all;
    const perDeck = decks.flatMap((deck) => {
      const session = overview.perDeck.get(deck.id);
      return session ? [{ deck, session }] : [];
    });
    const lastBackup = await store.getMeta('lastBackupAt');
    const perTag = [...overview.perTag].map(([tag, session]) => ({ tag, session }));
    return { all, perDeck, perTag, lastBackup, decks };
  }, []);

  const prefs = useStudyPrefs();
  const [importError, setImportError] = useState<string | null>(null);
  const [backupSnoozed, setBackupSnoozed] = useState(() => backupReminderSnoozed());

  if (data.error) return <LoadError error={data.error} retry={data.reload} />;
  if (!data.data) return <p class="ink-muted">Loading…</p>;

  const { all, perDeck, perTag, lastBackup, decks } = data.data;
  const counts = countQueue(all.queue);
  const backupOld =
    all.totalCards >= 10 &&
    (typeof lastBackup !== 'number' || Date.now() - lastBackup > backupReminderAfterMs());

  return (
    <>
      <div class="page-head study-head">
        <h1>Study</h1>
        <a
          class="ink-version"
          href={href('/about')}
          aria-label={`Version ${__APP_VERSION__}: what's new`}
          title="What's new"
        >
          <span class="ink-version-mark" aria-hidden="true" />v{__APP_VERSION__}
        </a>
        <div class="row">
          <a class="ink-button" href={href('/course')}>
            <Icon name="book" /> Course cards
          </a>
          <a class="ink-button" href={href('/add')}>
            <Icon name="plus" /> Add card
          </a>
        </div>
      </div>

      {backupOld && !backupSnoozed && (
        <div class="ink-notice is-caution">
          <Icon name="alert" />
          <span class="grow">
            Your cards are stored only in this browser. <a href={href('/settings')}>Download a backup</a> so
            you don't lose them.
          </span>
          <button
            type="button"
            class="ink-button is-quiet icon-only notice-close"
            aria-label="Hide this reminder for a week"
            title="Hide for a week"
            onClick={() => {
              snoozeBackupReminder();
              setBackupSnoozed(true);
            }}
          >
            <Icon name="x" />
          </button>
        </div>
      )}

      {all.totalCards > 0 && <PracticeNews />}
      {all.totalCards > 0 && <StorageTip />}
      {all.totalCards > 0 && <CourseBanner />}

      {all.totalCards === 0 ? (
        <section class="ink-panel stack">
          <h2 class="ink-heading">Welcome! 歡迎!</h2>
          <p>
            Start by adding words or sentences from class. Type them in Chinese, in traditional or simplified,
            and the portal fills in the other script, pinyin, and meaning for you to check.
          </p>
          <p>
            You can also start from the <a href={href('/course')}>course cards</a>, or bring in your cards
            from another device with a backup file.
          </p>
          <p>
            New here? The <a href={href('/help')}>How-to guide</a> walks you through everything, one step at a
            time.
          </p>
          {importError && (
            <div class="ink-notice is-bad" role="alert">
              {importError}
            </div>
          )}
          <div class="row">
            <a class="ink-button is-primary" href={href('/add')}>
              <Icon name="plus" /> Add your first card
            </a>
            <ImportBackupButton back={{ path: '/', label: 'Study' }} onError={setImportError} />
          </div>
        </section>
      ) : (
        <section class="ink-panel">
          <div class="row spread">
            {counts.due + counts.fresh > 0 ? (
              <div>
                <div class="stat">
                  {counts.due + counts.fresh} <span class="stat-label">to study</span>
                </div>
                <div class="ink-muted">
                  {counts.due} due · {counts.fresh} new · {plural(all.totalCards, 'card')} total
                </div>
              </div>
            ) : (
              <div>
                <div class="stat-done">
                  <Icon name="check" /> All done for today
                </div>
                <div class="ink-muted">Nothing is due · {plural(all.totalCards, 'card')} total</div>
              </div>
            )}
            <div class="row">
              <a class="ink-button" href={href('/browse')}>
                <Icon name="cards" /> Flip through
              </a>
              {counts.due + counts.fresh > 0 ? (
                <a class="ink-button is-primary" href={href('/review')}>
                  <Icon name="study" /> Study now
                </a>
              ) : (
                <a class="ink-button" href={href('/study-ahead')}>
                  <Icon name="study" /> Study ahead
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {perDeck.length > 1 && (
        <FoldList
          title="Decks"
          noun="deck"
          items={perDeck}
          name={({ deck }) => deck.name}
          open={prefs.decksOpen}
          onToggle={(open) => {
            updateStudyPrefs({ decksOpen: open });
          }}
        >
          {({ deck, session }) => {
            const c = countQueue(session.queue);
            return (
              <li key={deck.id} class="deck-row">
                <div class="grow">
                  <div class="truncate">{deck.name}</div>
                  <div class="ink-muted ink-small">
                    {c.due} due · {c.fresh} new · {plural(session.totalCards, 'card')}
                  </div>
                </div>
                <div class="row">
                  <a class="ink-button" href={href(`/cards/deck/${deck.id}`)}>
                    Cards
                  </a>
                  <a class="ink-button" href={href(`/browse/${deck.id}`)}>
                    Flip through
                  </a>
                  {/* With nothing due, the session page offers to study ahead. */}
                  <a class="ink-button" href={href(`/review/${deck.id}`)}>
                    Study
                  </a>
                </div>
              </li>
            );
          }}
        </FoldList>
      )}

      {perTag.length > 0 && (
        <FoldList
          title="Tags"
          noun="tag"
          items={perTag}
          name={({ tag }) => tag}
          open={prefs.tagsOpen}
          onToggle={(open) => {
            updateStudyPrefs({ tagsOpen: open });
          }}
          intro={
            <p class="ink-muted ink-small">
              Study just the cards with one tag. Add tags to cards when you add or edit them, or several at
              once on the <a href={href('/cards')}>Cards</a> page.
            </p>
          }
        >
          {({ tag, session }) => {
            const c = countQueue(session.queue);
            const slug = tagSlug(tag);
            return (
              <li key={tag} class="deck-row">
                <div class="grow">
                  <div class="truncate">#{tag}</div>
                  <div class="ink-muted ink-small">
                    {c.due} due · {c.fresh} new · {plural(session.totalCards, 'card')}
                  </div>
                </div>
                <div class="row">
                  <a
                    class="ink-button"
                    href={href(`/browse/tag/${slug}`)}
                    aria-label={`Flip through #${tag}`}
                  >
                    Flip through
                  </a>
                  <a class="ink-button" href={href(`/review/tag/${slug}`)} aria-label={`Study #${tag}`}>
                    Study
                  </a>
                </div>
              </li>
            );
          }}
        </FoldList>
      )}

      {all.totalCards > 0 && <ProgressSection decks={decks} />}

      <p class="ink-small ink-muted">
        Studying: {andList(all.templates.map((t) => t.name))} ·{' '}
        <a href={href('/templates')}>Change card types</a>
      </p>
      {/* New students already have the guide in the welcome panel. */}
      {all.totalCards > 0 && (
        <p class="ink-small ink-muted">
          Not sure how something works? See the <a href={href('/help')}>How-to guide</a>.
        </p>
      )}
      <p class="ink-small ink-muted">
        Something not working, or an idea for the portal?{' '}
        <ExternalLink url={reportProblemUrl()}>Report an issue or suggest a feature</ExternalLink>
      </p>
    </>
  );
}

/**
 * A folding panel listing decks or tags: the heading opens and closes it (remembered), and
 * a long list gets a search box and pages of LIST_PAGE.
 */
function FoldList<T>({
  title,
  noun,
  items,
  name,
  open,
  onToggle,
  intro,
  children: row,
}: {
  title: string;
  noun: string;
  items: readonly T[];
  /** What the search matches against. */
  name: (item: T) => string;
  open: boolean;
  onToggle: (open: boolean) => void;
  intro?: ComponentChildren;
  children: (item: T) => VNode;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLocaleLowerCase();
  const found = q ? items.filter((i) => name(i).toLocaleLowerCase().includes(q)) : items;
  const paging = usePaging(found, [q], LIST_PAGE);
  const topId = `${noun}-list`;
  return (
    <section class="ink-panel" id={topId}>
      <details
        class="ink-fold"
        open={open}
        onToggle={(e) => {
          const now = e.currentTarget.open;
          if (now !== open) onToggle(now);
        }}
      >
        <summary>
          <h2 class="ink-heading">{title}</h2>
          {!open && <span class="fold-count ink-muted ink-small">{plural(items.length, noun)}</span>}
        </summary>
        {intro}
        {items.length > LIST_PAGE && (
          <input
            type="search"
            class="ink-input fold-search"
            value={query}
            placeholder={`Find a ${noun}`}
            aria-label={`Find a ${noun}`}
            onInput={(e) => {
              setQuery(e.currentTarget.value);
            }}
          />
        )}
        <Pager paging={paging} label={`${title} pages`} />
        {found.length === 0 ? (
          <p class="ink-small ink-muted">
            No {noun} matches “{query.trim()}”.
          </p>
        ) : (
          <ul class="list">{paging.shown.map(row)}</ul>
        )}
        <Pager paging={paging} label={`${title} pages`} bottom topId={topId} />
      </details>
    </section>
  );
}
