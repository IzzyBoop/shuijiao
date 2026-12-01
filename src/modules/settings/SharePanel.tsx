import { useState } from 'preact/hooks';
import { encodeBackupFile, formatSize } from '../../core/db/backup-file';
import { parseBackup } from '../../core/db/backup-schema';
import { cardsToShare, shareFile } from '../../core/db/share';
import { store } from '../../core/db/store';
import { localDateStamp } from '../../core/format';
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
    const tags = [...perTag].sort(([a], [b]) => a.localeCompare(b));
    return { decks: decks.filter((d) => perDeck.has(d.id)), cards, perDeck, tags };
  }, []);
  const [deckIds, setDeckIds] = useState<ReadonlySet<string>>(new Set());
  const [tags, setTags] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (set: ReadonlySet<string>, value: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(value);
    else next.delete(value);
    return next;
  };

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
    <section class="panel stack" id="share">
      <h2>Share cards</h2>
      <p class="muted">
        Make a file of some of your cards to give to a classmate, a friend, or your teacher. Pick decks, tags,
        or both: a card goes in if it's in any deck or has any tag you pick, and only once, even if it matches
        both.
      </p>
      <p class="small muted">
        Unlike a backup, it holds only those cards (characters, pinyin, meaning, and tags) and the names of
        their decks. Your notes and your study progress stay with you. Whoever gets it adds the cards with{' '}
        <strong>Import shared cards</strong>; cards they already have aren't added twice.
      </p>

      {!d ? (
        <p class="muted small">Loading…</p>
      ) : d.cards.length === 0 ? (
        <p class="muted small">You have no cards to share yet.</p>
      ) : (
        <>
          <fieldset class="choice-group share-pick">
            <legend>Decks</legend>
            {d.decks.map((deck) => (
              <label key={deck.id} class="check">
                <input
                  type="checkbox"
                  checked={deckIds.has(deck.id)}
                  onChange={(e) => {
                    setDeckIds(toggle(deckIds, deck.id, e.currentTarget.checked));
                  }}
                />
                <span>
                  {deck.name} <span class="small muted">· {plural(d.perDeck.get(deck.id) ?? 0, 'card')}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {d.tags.length > 0 && (
            <fieldset class="choice-group share-pick">
              <legend>Tags</legend>
              {d.tags.map(([tag, n]) => (
                <label key={tag} class="check">
                  <input
                    type="checkbox"
                    checked={tags.has(tag)}
                    onChange={(e) => {
                      setTags(toggle(tags, tag, e.currentTarget.checked));
                    }}
                  />
                  <span>
                    #{tag} <span class="small muted">· {plural(n, 'card')}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <p class="small" aria-live="polite">
            {chosen === 0 ? 'Pick at least one deck or tag.' : `${plural(chosen, 'card')} chosen.`}
          </p>
        </>
      )}

      {status && (
        <div class={`notice ${status.kind}`} role="status">
          {status.text}
        </div>
      )}
      <div class="row">
        <button type="button" class="primary" disabled={busy || chosen === 0} onClick={() => void download()}>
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
