import { useState } from 'preact/hooks';
import { encodeBackupFile, formatSize } from '../../core/db/backup-file';
import { parseBackup } from '../../core/db/backup-schema';
import { cardsToShare, shareFile } from '../../core/db/share';
import { store } from '../../core/db/store';
import { localDateStamp, compareNames } from '../../core/format';
import { ImportBackupButton } from '../../core/import/ImportBackupButton';
import { downloadBlob } from '../../core/ui/download';
import { Icon } from '../../core/ui/Icon';
import { problemFrom } from '../../core/ui/problem';
import { useAsync } from '../../core/ui/useAsync';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Settings → Share cards: download a file of just some cards (picked by deck, by tag, or
 * both) to give to someone else, and import such a file. See core/db/share.ts.
 */
export function SharePanel() {
  const data = useAsync(async () => {
    const [decks, cards] = await Promise.all([store.listDecks(), store.listCards()]);
    const perDeck = new Map<string, number>();
    const perTag = new Map<string, number>();
    for (const c of cards) {
      perDeck.set(c.deckId, (perDeck.get(c.deckId) ?? 0) + 1);
      for (const t of c.tags) perTag.set(t, (perTag.get(t) ?? 0) + 1);
    }
    const tags = [...perTag].sort(([a], [b]) => compareNames(a, b));
    return { decks: decks.filter((d) => perDeck.has(d.id)), cards, perDeck, tags };
  }, []);
  const [deckIds, setDeckIds] = useState<ReadonlySet<string>>(new Set());
  const [tags, setTags] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const d = data.data;
  const chosen = d ? cardsToShare(d.cards, deckIds, tags).length : 0;

  const download = async () => {
    if (!d || chosen === 0) return;
    setBusy(true);
    setStatus(null);
    try {
      const backup = shareFile(await store.listDecks(), await store.listCards(), deckIds, tags, Date.now());
      const text = JSON.stringify(backup);
      // The file must import cleanly for whoever receives it.
      const check = parseBackup(text);
      if (!check.ok) throw new Error(check.errors.join(' '));
      const file = await encodeBackupFile(text);
      downloadBlob(file.blob, `shuijiao-cards-${localDateStamp()}${file.extension}`);
      setStatus({
        kind: 'ok',
        text: `Downloaded ${plural(backup.cards.length, 'card')} (${formatSize(file.blob.size)}). Send the file to whoever you'd like to share them with.`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: problemFrom(err, 'Sharing cards').text });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="ink-panel stack" id="share">
      <h2 class="ink-heading">Share cards</h2>
      <p class="ink-muted">
        Make a file of some of your cards to give to a classmate, a friend, or your teacher. Pick decks, tags,
        or both: a card goes in if it's in any deck or has any tag you pick, and only once, even if it matches
        both.
      </p>
      <p class="ink-small ink-muted">
        Unlike a backup, it holds only those cards (characters, pinyin, meaning, and tags) and the names of
        their decks. Your notes and your study progress stay with you. Whoever gets it adds the cards with{' '}
        <strong>Import shared cards</strong>; cards they already have aren't added twice.
      </p>

      {!d ? (
        <p class="ink-muted ink-small">Loading…</p>
      ) : d.cards.length === 0 ? (
        <p class="ink-muted ink-small">You have no cards to share yet.</p>
      ) : (
        <>
          <PickList
            title="Decks"
            noun="deck"
            items={d.decks.map((deck) => ({
              key: deck.id,
              label: deck.name,
              count: d.perDeck.get(deck.id) ?? 0,
            }))}
            chosen={deckIds}
            onChange={setDeckIds}
          />
          {d.tags.length > 0 && (
            <PickList
              title="Tags"
              noun="tag"
              items={d.tags.map(([tag, n]) => ({ key: tag, label: `#${tag}`, count: n }))}
              chosen={tags}
              onChange={setTags}
            />
          )}
          <p class="ink-small" aria-live="polite">
            {chosen === 0 ? 'Pick at least one deck or tag.' : `${plural(chosen, 'card')} chosen.`}
          </p>
        </>
      )}

      {status && (
        <div class={`ink-notice ${status.kind === 'ok' ? 'is-good' : 'is-bad'}`} role="status">
          {status.text}
        </div>
      )}
      <div class="row">
        <button
          type="button"
          class="ink-button is-primary"
          disabled={busy || chosen === 0}
          onClick={() => void download()}
        >
          <Icon name="download" /> Download shared cards
        </button>
        <ImportBackupButton
          label="Import shared cards…"
          source="shared"
          back={{ path: '/settings', label: 'Settings' }}
          onError={(text) => {
            setStatus(text === null ? null : { kind: 'error', text });
          }}
        />
      </div>
    </section>
  );
}

/** Lists longer than this fold up and get a search box. */
const LONG_LIST = 8;

interface PickItem {
  key: string;
  label: string;
  count: number;
}

/**
 * Checkboxes for decks or tags, built for long lists too: the heading folds it up and says
 * how many are chosen. Lists longer than LONG_LIST start folded, with a search box and
 * "Select all" / "Clear" for whatever the search shows. The list itself scrolls.
 */
function PickList({
  title,
  noun,
  items,
  chosen,
  onChange,
}: {
  title: string;
  noun: string;
  items: readonly PickItem[];
  chosen: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
}) {
  const long = items.length > LONG_LIST;
  const [query, setQuery] = useState('');
  const q = query.trim().toLocaleLowerCase();
  const shown = q ? items.filter((i) => i.label.toLocaleLowerCase().includes(q)) : items;
  const picked = items.filter((i) => chosen.has(i.key)).length;

  const set = (keys: readonly string[], on: boolean) => {
    const next = new Set(chosen);
    for (const k of keys) {
      if (on) next.add(k);
      else next.delete(k);
    }
    onChange(next);
  };

  return (
    <details class="ink-fold share-fold" open={!long}>
      <summary>
        <h3 class="ink-label">{title}</h3>
        <span class="fold-count ink-muted ink-small">
          {picked} of {items.length} chosen
        </span>
      </summary>
      {long && (
        <div class="share-tools">
          <input
            class="ink-input"
            type="search"
            value={query}
            placeholder={`Find a ${noun}`}
            aria-label={`Find a ${noun}`}
            onInput={(e) => {
              setQuery(e.currentTarget.value);
            }}
          />
          <div class="row">
            <button
              class="ink-button"
              type="button"
              disabled={shown.length === 0}
              onClick={() => {
                set(
                  shown.map((i) => i.key),
                  true,
                );
              }}
            >
              {q ? 'Select these' : 'Select all'}
            </button>
            <button
              class="ink-button"
              type="button"
              disabled={picked === 0}
              onClick={() => {
                set(
                  (q ? shown : items).map((i) => i.key),
                  false,
                );
              }}
            >
              {q ? 'Clear these' : 'Clear'}
            </button>
          </div>
        </div>
      )}
      <fieldset class={long ? 'choice-group share-pick long' : 'choice-group share-pick'}>
        <legend class="ink-label ink-sr-only">{title}</legend>
        {shown.length === 0 && (
          <p class="ink-small ink-muted">
            No {noun} matches “{query.trim()}”.
          </p>
        )}
        {shown.map((item) => (
          <label key={item.key} class="ink-check">
            <input
              type="checkbox"
              checked={chosen.has(item.key)}
              onChange={(e) => {
                set([item.key], e.currentTarget.checked);
              }}
            />
            <span>
              {item.label} <span class="ink-small ink-muted">· {plural(item.count, 'card')}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </details>
  );
}
