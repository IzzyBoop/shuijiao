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
import { StorageTip } from './StorageTip';
import { ProgressSection } from './ProgressSection';
import { CourseBanner } from '../course/CourseBanner';
import { LoadError } from '../../core/ui/LoadError';
import { reportProblemUrl } from '../../core/report';
import { ExternalLink } from '../../core/ui/ExternalLink';
import { updateStudyPrefs, useStudyPrefs } from '../../core/study-prefs';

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
  if (!data.data) return <p class="muted">Loading…</p>;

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
          class="version-chip"
          href={href('/about')}
          aria-label={`Version ${__APP_VERSION__}: what's new`}
          title="What's new"
        >
          <span class="version-chip-mark" aria-hidden="true" />v{__APP_VERSION__}
        </a>
        <div class="row">
          <a class="button" href={href('/course')}>
            <Icon name="book" /> Course cards
          </a>
          <a class="button" href={href('/add')}>
            <Icon name="plus" /> Add card
          </a>
        </div>
      </div>

      {backupOld && !backupSnoozed && (
        <div class="notice warn">
          <Icon name="alert" />
          <span class="grow">
            Your cards are stored only in this browser. <a href={href('/settings')}>Download a backup</a> so
            you don't lose them.
          </span>
          <button
            type="button"
            class="icon-only ghost notice-close"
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

      {all.totalCards > 0 && <StorageTip />}
      {all.totalCards > 0 && <CourseBanner />}

      {all.totalCards === 0 ? (
        <section class="panel stack">
          <h2>Welcome! 歡迎!</h2>
          <p>
            Start by adding words or sentences from class. Type them in Chinese, in traditional or simplified,
            and the portal fills in the other script, pinyin, and meaning for you to check.
          </p>
          <p>
            You can also start from the <a href={href('/course')}>course cards</a>, or bring in your cards
            from another device with a backup file.
          </p>
          {importError && (
            <div class="notice error" role="alert">
              {importError}
            </div>
          )}
          <div class="row">
            <a class="button primary" href={href('/add')}>
              <Icon name="plus" /> Add your first card
            </a>
            <ImportBackupButton back={{ path: '/', label: 'Study' }} onError={setImportError} />
          </div>
        </section>
      ) : (
        <section class="panel">
          <div class="row spread">
            {counts.due + counts.fresh > 0 ? (
              <div>
                <div class="stat">
                  {counts.due + counts.fresh} <span class="stat-label">to study</span>
                </div>
                <div class="muted">
                  {counts.due} due · {counts.fresh} new · {plural(all.totalCards, 'card')} total
                </div>
              </div>
            ) : (
              <div>
                <div class="stat-done">
                  <Icon name="check" /> All done for today
                </div>
                <div class="muted">Nothing is due · {plural(all.totalCards, 'card')} total</div>
              </div>
            )}
            <div class="row">
              <a class="button" href={href('/browse')}>
                <Icon name="cards" /> Flip through
              </a>
              {counts.due + counts.fresh > 0 ? (
                <a class="button primary" href={href('/review')}>
                  <Icon name="study" /> Study now
                </a>
              ) : (
                <a class="button" href={href('/study-ahead')}>
                  <Icon name="study" /> Study ahead
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {perDeck.length > 1 && (
        <section class="panel">
          <details
            class="fold"
            open={prefs.decksOpen}
            onToggle={(e) => {
              const open = e.currentTarget.open;
              if (open !== prefs.decksOpen) updateStudyPrefs({ decksOpen: open });
            }}
          >
            <summary>
              <h2>Decks</h2>
              {!prefs.decksOpen && (
                <span class="fold-count muted small">{plural(perDeck.length, 'deck')}</span>
              )}
            </summary>
            <ul class="list">
              {perDeck.map(({ deck, session }) => {
                const c = countQueue(session.queue);
                return (
                  <li key={deck.id} class="deck-row">
                    <div class="grow">
                      <div class="truncate">{deck.name}</div>
                      <div class="muted small">
                        {c.due} due · {c.fresh} new · {plural(session.totalCards, 'card')}
                      </div>
                    </div>
                    <div class="row">
                      <a class="button" href={href(`/cards/deck/${deck.id}`)}>
                        Cards
                      </a>
                      <a class="button" href={href(`/browse/${deck.id}`)}>
                        Flip through
                      </a>
                      {/* With nothing due, the session page offers to study ahead. */}
                      <a class="button" href={href(`/review/${deck.id}`)}>
                        Study
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </details>
        </section>
      )}

      {perTag.length > 0 && (
        <section class="panel">
          <h2>Tags</h2>
          <p class="muted small">
            Study just the cards with one tag. Add tags to cards when you add or edit them, or several at once
            on the <a href={href('/cards')}>Cards</a> page.
          </p>
          <ul class="list">
            {perTag.map(({ tag, session }) => {
              const c = countQueue(session.queue);
              const slug = tagSlug(tag);
              return (
                <li key={tag} class="deck-row">
                  <div class="grow">
                    <div class="truncate">#{tag}</div>
                    <div class="muted small">
                      {c.due} due · {c.fresh} new · {plural(session.totalCards, 'card')}
                    </div>
                  </div>
                  <div class="row">
                    <a class="button" href={href(`/browse/tag/${slug}`)} aria-label={`Flip through #${tag}`}>
                      Flip through
                    </a>
                    <a class="button" href={href(`/review/tag/${slug}`)} aria-label={`Study #${tag}`}>
                      Study
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {all.totalCards > 0 && <ProgressSection decks={decks} />}

      <p class="small muted">
        Studying: {andList(all.templates.map((t) => t.name))} ·{' '}
        <a href={href('/templates')}>Change card types</a>
      </p>
      <p class="small muted">
        Something not working, or an idea for the portal?{' '}
        <ExternalLink url={reportProblemUrl()}>Report an issue or suggest a feature</ExternalLink>
      </p>
    </>
  );
}
