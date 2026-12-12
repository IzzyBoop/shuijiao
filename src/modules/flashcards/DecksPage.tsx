import { useState } from 'preact/hooks';
import { store } from '../../core/db/store';
import { href } from '../../core/router';
import { deckNameKey, LIMITS, newId, type Deck } from '../../core/db/model';
import { cleanText } from '../../core/safe/text';
import { Dialog } from '../../core/ui/Dialog';
import { Icon } from '../../core/ui/Icon';
import { LIST_PAGE, Pager, usePaging } from '../../core/ui/Pager';
import { useAsync } from '../../core/ui/useAsync';
import { problemFrom, problemText, ReportLink, type ProblemOrText } from '../../core/ui/problem';

export function DecksPage() {
  const data = useAsync(async () => {
    const [decks, cards] = await Promise.all([store.listDecks(), store.listCards()]);
    const counts = new Map<string, number>();
    for (const c of cards) counts.set(c.deckId, (counts.get(c.deckId) ?? 0) + 1);
    return { decks, counts };
  }, []);
  const [name, setName] = useState('');
  const [error, setError] = useState<ProblemOrText | null>(null);

  const add = async () => {
    const clean = cleanText(name, LIMITS.deckName);
    if (!clean) return;
    if ((data.data?.decks.length ?? 0) >= LIMITS.decks) {
      setError('You have reached the maximum number of decks.');
      return;
    }
    const now = Date.now();
    try {
      await store.saveDeck({ id: newId(), name: clean, createdAt: now, updatedAt: now, deleted: 0 });
      setError(null);
      setName('');
      data.reload();
    } catch (err) {
      setError(problemFrom(err, 'Creating a deck'));
    }
  };

  const rename = async (deck: Deck) => {
    const next = window.prompt('New deck name', deck.name);
    if (next === null) return;
    const clean = cleanText(next, LIMITS.deckName);
    if (!clean) return;
    try {
      await store.saveDeck({ ...deck, name: clean });
      setError(null);
      data.reload();
    } catch (err) {
      setError(problemFrom(err, 'Renaming a deck'));
    }
  };

  const [deleting, setDeleting] = useState<readonly Deck[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const decks = data.data?.decks ?? [];
  // Only decks that still exist (one may have gone since it was ticked).
  const chosen = decks.filter((d) => selected.has(d.id));
  const [query, setQuery] = useState('');
  const q = query.trim().toLocaleLowerCase();
  const found = q ? decks.filter((d) => d.name.toLocaleLowerCase().includes(q)) : decks;
  const paging = usePaging(found, [q], LIST_PAGE);
  const select = (ids: readonly string[], on: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    setSelected(next);
  };

  // Decks that share a name (e.g. made before names had to be unique, or by an older import).
  const byName = new Map<string, Deck[]>();
  for (const d of decks) {
    const key = deckNameKey(d.name);
    byName.set(key, [...(byName.get(key) ?? []), d]);
  }
  const sameNameGroups = [...byName.values()].filter((g) => g.length > 1);

  /** Moves every card into the oldest deck of the group and removes the others. */
  const merge = async (group: readonly Deck[]) => {
    const [keep, ...rest] = [...group].sort((a, b) => a.createdAt - b.createdAt);
    if (!keep) return;
    try {
      for (const d of rest) await store.deleteDeck(d.id, keep.id);
      setError(null);
    } catch (err) {
      setError(problemFrom(err, 'Merging decks with the same name'));
    }
    data.reload();
  };

  return (
    <>
      <div class="page-head">
        <h1>Decks</h1>
      </div>
      {error && (
        <div class="ink-notice is-bad" role="alert">
          {problemText(error)}
          <ReportLink problem={error} />
        </div>
      )}
      {sameNameGroups.map((group) => {
        const cards = group.reduce((n, d) => n + (data.data?.counts.get(d.id) ?? 0), 0);
        return (
          <div class="ink-notice is-caution" key={deckNameKey(group[0]?.name ?? '')}>
            <Icon name="alert" />
            <span class="grow">
              You have {group.length} decks called “{group[0]?.name}” ({cards} card{cards === 1 ? '' : 's'} in
              total).
            </span>
            <button type="button" class="ink-button is-primary" onClick={() => void merge(group)}>
              Merge into one
            </button>
          </div>
        );
      })}
      <form
        class="ink-panel row"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          type="text"
          class="ink-input grow"
          placeholder="New deck name, e.g. Lesson 4"
          aria-label="New deck name"
          value={name}
          maxLength={LIMITS.deckName}
          onInput={(e) => {
            setName(e.currentTarget.value);
          }}
        />
        <button type="submit" class="ink-button is-primary" disabled={!name.trim()}>
          <Icon name="plus" /> Add deck
        </button>
      </form>
      <section class="ink-panel stack-tight" id="deck-list">
        {decks.length > LIST_PAGE && (
          <input
            class="ink-input"
            type="search"
            value={query}
            placeholder="Find a deck"
            aria-label="Find a deck"
            onInput={(e) => {
              setQuery(e.currentTarget.value);
            }}
          />
        )}
        {decks.length > 1 && (
          <div class="row deck-bulk" role="group" aria-label="Selected decks">
            <span class="ink-small ink-muted grow" aria-live="polite">
              {chosen.length === 0
                ? 'Tick decks to delete several at once.'
                : `${chosen.length} of ${decks.length} selected`}
            </span>
            <button
              class="ink-button"
              type="button"
              disabled={found.every((d) => selected.has(d.id))}
              onClick={() => {
                select(
                  found.map((d) => d.id),
                  true,
                );
              }}
            >
              {q ? `Select these ${found.length}` : 'Select all'}
            </button>
            <button
              class="ink-button"
              type="button"
              disabled={chosen.length === 0}
              onClick={() => {
                setSelected(new Set());
              }}
            >
              Clear
            </button>
            <button
              type="button"
              class="ink-button is-danger"
              disabled={chosen.length === 0 || chosen.length === decks.length}
              title={chosen.length === decks.length ? 'You need to keep at least one deck' : undefined}
              onClick={() => {
                setError(null);
                setDeleting(chosen);
              }}
            >
              <Icon name="trash" /> Delete selected…
            </button>
          </div>
        )}
        {decks.length > 1 && chosen.length === decks.length && (
          <p class="ink-small ink-muted">
            You need to keep at least one deck, so untick one to delete the rest.
          </p>
        )}
        <Pager paging={paging} label="Deck pages" />
        {found.length === 0 && <p class="ink-small ink-muted">No deck matches “{query.trim()}”.</p>}
        <ul class="list">
          {paging.shown.map((d) => {
            const count = data.data?.counts.get(d.id) ?? 0;
            return (
              <li key={d.id}>
                {decks.length > 1 && (
                  <input
                    type="checkbox"
                    aria-label={`Select ${d.name}`}
                    checked={selected.has(d.id)}
                    onChange={(e) => {
                      select([d.id], e.currentTarget.checked);
                    }}
                  />
                )}
                <div class="grow">
                  <a class="truncate" href={href(`/cards/deck/${d.id}`)}>
                    {d.name}
                  </a>
                  <div class="ink-small ink-muted">
                    {count} card{count === 1 ? '' : 's'}
                  </div>
                </div>
                <button
                  type="button"
                  class="ink-button icon-only"
                  aria-label={`Rename ${d.name}`}
                  onClick={() => void rename(d)}
                >
                  <Icon name="edit" />
                </button>
                <button
                  type="button"
                  class="ink-button is-danger is-quiet icon-only"
                  aria-label={`Delete ${d.name}`}
                  disabled={decks.length <= 1}
                  title={decks.length <= 1 ? 'You need at least one deck' : undefined}
                  onClick={() => {
                    setError(null);
                    setDeleting([d]);
                  }}
                >
                  <Icon name="trash" />
                </button>
              </li>
            );
          })}
        </ul>
        <Pager paging={paging} label="Deck pages" bottom topId="deck-list" />
      </section>
      {decks.length <= 1 && (
        <p class="ink-small ink-muted">You need at least one deck, so the last one can't be deleted.</p>
      )}

      {deleting && (
        <DeleteDeckDialog
          decks={deleting}
          count={deleting.reduce((n, d) => n + (data.data?.counts.get(d.id) ?? 0), 0)}
          others={decks.filter((d) => !deleting.includes(d))}
          onClose={() => {
            setDeleting(null);
          }}
          onDone={(err) => {
            setDeleting(null);
            if (err) setError(err);
            else setSelected(new Set());
            data.reload();
          }}
        />
      )}
    </>
  );
}

/** How many deck names the dialog lists before "and N more". */
const NAMES_SHOWN = 6;

/** Asks what to do with the cards of one or more decks before deleting them. */
function DeleteDeckDialog({
  decks,
  count,
  others,
  onClose,
  onDone,
}: {
  decks: readonly Deck[];
  count: number;
  others: readonly Deck[];
  onClose: () => void;
  onDone: (error?: ProblemOrText) => void;
}) {
  const [mode, setMode] = useState<'move' | 'delete'>('move');
  const [target, setTarget] = useState(others[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const cards = `${count} card${count === 1 ? '' : 's'}`;
  const one = decks.length === 1 ? decks[0] : undefined;
  const deckWord = one ? 'deck' : `${decks.length} decks`;

  const confirm = async () => {
    setBusy(true);
    try {
      await store.deleteDecks(
        decks.map((d) => d.id),
        count > 0 && mode === 'move' ? target : undefined,
      );
      onDone();
    } catch (err) {
      onDone(problemFrom(err, one ? 'Deleting a deck' : 'Deleting decks'));
    }
  };

  return (
    <Dialog
      open
      title={one ? `Delete “${one.name}”?` : `Delete ${decks.length} decks?`}
      onClose={onClose}
      actions={
        <>
          <button type="button" class="ink-button is-primary" autofocus onClick={onClose}>
            Cancel
          </button>
          <button type="button" class="ink-button is-danger" disabled={busy} onClick={() => void confirm()}>
            <Icon name="trash" />{' '}
            {count > 0 && mode === 'delete' ? `Delete ${deckWord} and ${cards}` : `Delete ${deckWord}`}
          </button>
        </>
      }
    >
      {!one && (
        <p>
          {decks
            .slice(0, NAMES_SHOWN)
            .map((d) => `“${d.name}”`)
            .join(', ')}
          {decks.length > NAMES_SHOWN && `, and ${decks.length - NAMES_SHOWN} more`}.
        </p>
      )}
      {count === 0 ? (
        <p>{one ? 'This deck is empty.' : 'They are all empty.'}</p>
      ) : (
        <fieldset class="choice-group">
          <legend class="ink-label">
            {one ? 'It has' : 'Together they have'} {cards}. What should happen to{' '}
            {count === 1 ? 'it' : 'them'}?
          </legend>
          <label class="ink-check">
            <input
              type="radio"
              name="deck-cards"
              checked={mode === 'move'}
              onChange={() => {
                setMode('move');
              }}
            />
            Move {count === 1 ? 'it' : 'them'} to
            <select
              class="ink-select"
              aria-label="Deck to move the cards to"
              value={target}
              onFocus={() => {
                setMode('move');
              }}
              onChange={(e) => {
                setTarget(e.currentTarget.value);
                setMode('move');
              }}
            >
              {others.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label class="ink-check">
            <input
              type="radio"
              name="deck-cards"
              checked={mode === 'delete'}
              onChange={() => {
                setMode('delete');
              }}
            />
            Delete {count === 1 ? 'it' : 'them'} too, with {count === 1 ? 'its' : 'their'} study history
          </label>
        </fieldset>
      )}
      <p class="ink-small ink-muted">
        {count > 0 && mode === 'delete'
          ? "This can't be undone unless you have a backup."
          : 'Moved cards keep their study progress.'}
      </p>
    </Dialog>
  );
}
