import type { ComponentChildren } from 'preact';
import { compareNames } from '../../core/format';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { store } from '../../core/db/store';
import { deckNameKey, LIMITS, newId, type Card, type CardKind, type Deck } from '../../core/db/model';
import { cleanTags, cleanText } from '../../core/safe/text';
import { Icon } from '../../core/ui/Icon';
import { problemFrom, problemText, ReportLink, type ProblemOrText } from '../../core/ui/problem';

const EDIT_FIELDS = [
  { key: 'traditional', label: 'Traditional', max: LIMITS.hanzi, lang: 'zh-Hant' },
  { key: 'simplified', label: 'Simplified', max: LIMITS.hanzi, lang: 'zh-Hans' },
  { key: 'pinyin', label: 'Pinyin', max: LIMITS.pinyin, lang: undefined },
  { key: 'meaning', label: 'Meaning', max: LIMITS.meaning, lang: undefined },
] as const;

type EditKey = (typeof EDIT_FIELDS)[number]['key'];

/** The deck dropdown's last option, which opens a name box instead of choosing a deck. */
const NEW_DECK = ':new-deck'; // deck ids never contain ":" (ID_PATTERN)

/**
 * The quick card editor shared by the Cards list, Study, and Flip through.
 * Enter saves, Escape cancels. `onSaved` receives the card as saved.
 */
export function CardEditForm({
  card,
  decks,
  onCancel,
  onSaved,
  footer,
  onOpenFullEditor,
  onDeckCreated,
}: {
  card: Card;
  decks: readonly Deck[];
  onCancel: () => void;
  onSaved: (card: Card) => void;
  /** Shown at the start of the button row (e.g. a link to the full editor). */
  footer?: ComponentChildren;
  /** Offers "Open full editor", handing over the card as it is in the form (not saved). */
  onOpenFullEditor?: (draft: Card) => void;
  /** A deck was made here: the page should reload its list of decks. */
  onDeckCreated?: (deck: Deck) => void;
}) {
  // Decks made here are added straight away, before the caller's list catches up.
  const [created, setCreated] = useState<Deck[]>([]);
  const deckList = [...decks, ...created.filter((c) => !decks.some((d) => d.id === c.id))].sort((a, b) =>
    compareNames(a.name, b.name),
  );
  /** The name being typed for a new deck; null when the deck dropdown is showing. */
  const [newDeck, setNewDeck] = useState<string | null>(null);
  const newDeckInput = useRef<HTMLInputElement>(null);
  const newDeckId = useId();
  useEffect(() => {
    if (newDeck !== null) newDeckInput.current?.focus();
  }, [newDeck === null]);

  /** Creates the deck and picks it (or picks an existing deck with that name). */
  const createDeck = async () => {
    const name = cleanText(newDeck ?? '', LIMITS.deckName);
    if (!name) return;
    const same = deckList.find((d) => deckNameKey(d.name) === deckNameKey(name));
    if (same) {
      setDeckId(same.id);
      setNewDeck(null);
      return;
    }
    const now = Date.now();
    const deck: Deck = { id: newId(), name, createdAt: now, updatedAt: now, deleted: 0 };
    try {
      await store.saveDeck(deck);
      setCreated((c) => [...c, deck]);
      onDeckCreated?.(deck);
      setDeckId(deck.id);
      setNewDeck(null);
    } catch (err) {
      setError(problemFrom(err, 'Creating a deck'));
    }
  };

  const [values, setValues] = useState<Record<EditKey, string>>({
    traditional: card.traditional,
    simplified: card.simplified,
    pinyin: card.pinyin,
    meaning: card.meaning,
  });
  const [notes, setNotes] = useState(card.notes);
  const [tags, setTags] = useState(card.tags.join(', '));
  const [deckId, setDeckId] = useState(card.deckId);
  const [kind, setKind] = useState<CardKind>(card.kind);
  const [error, setError] = useState<ProblemOrText | null>(null);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
  }, []);

  const save = async () => {
    const cleaned = {
      traditional: cleanText(values.traditional, LIMITS.hanzi),
      simplified: cleanText(values.simplified, LIMITS.hanzi),
      pinyin: cleanText(values.pinyin, LIMITS.pinyin),
      meaning: cleanText(values.meaning, LIMITS.meaning, true),
    };
    const missing = EDIT_FIELDS.find((f) => !cleaned[f.key]);
    if (missing) {
      setError(`${missing.label} can't be empty.`);
      return;
    }
    const updated: Card = {
      ...card,
      ...cleaned,
      notes: cleanText(notes, LIMITS.notes, true),
      tags: cleanTags(tags),
      deckId,
      kind,
      updatedAt: Date.now(),
    };
    try {
      await store.saveCard(updated);
      onSaved(updated);
    } catch (err) {
      setError(problemFrom(err, 'Saving a card'));
    }
  };

  return (
    <form
      class="full"
      aria-label={`Edit ${card.traditional}`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
    >
      {error && (
        <div class="ink-notice is-bad" role="alert">
          {problemText(error)}
          <ReportLink problem={error} />
        </div>
      )}
      <div class="grid">
        {EDIT_FIELDS.map((f, i) => (
          <label class="field" key={f.key}>
            <span class="ink-label">{f.label}</span>
            <input
              class="ink-input"
              type="text"
              ref={i === 0 ? first : null}
              lang={f.lang}
              maxLength={f.max}
              value={values[f.key]}
              onInput={(e) => {
                const v = e.currentTarget.value;
                setValues((prev) => ({ ...prev, [f.key]: v }));
              }}
            />
          </label>
        ))}
        <label class="field">
          <span class="ink-label">Notes</span>
          <input
            class="ink-input"
            type="text"
            maxLength={LIMITS.notes}
            value={notes}
            onInput={(e) => {
              setNotes(e.currentTarget.value);
            }}
          />
        </label>
        <label class="field">
          <span class="ink-label">Tags</span>
          <input
            class="ink-input"
            type="text"
            value={tags}
            onInput={(e) => {
              setTags(e.currentTarget.value);
            }}
          />
        </label>
        <label class="field">
          <span class="ink-label">Word or sentence</span>
          <select
            class="ink-select"
            value={kind}
            onChange={(e) => {
              setKind(e.currentTarget.value === 'sentence' ? 'sentence' : 'word');
            }}
          >
            <option value="word">Word</option>
            <option value="sentence">Sentence</option>
          </select>
        </label>
        {newDeck === null ? (
          <label class="field">
            <span class="ink-label">Deck</span>
            <select
              class="ink-select"
              value={deckId}
              onChange={(e) => {
                const value = e.currentTarget.value;
                if (value === NEW_DECK) {
                  e.currentTarget.value = deckId; // stay on the current deck until one is created
                  setNewDeck('');
                } else {
                  setDeckId(value);
                }
              }}
            >
              {deckList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              <option value={NEW_DECK}>＋ New deck…</option>
            </select>
          </label>
        ) : (
          <div class="field">
            <label class="ink-label" for={newDeckId}>
              New deck
            </label>
            <div class="row">
              <input
                id={newDeckId}
                type="text"
                class="ink-input grow"
                placeholder="e.g. Lesson 4"
                maxLength={LIMITS.deckName}
                value={newDeck}
                ref={newDeckInput}
                onInput={(e) => {
                  setNewDeck(e.currentTarget.value);
                }}
                onKeyDown={(e) => {
                  // Enter creates the deck (not the card); Escape closes just this.
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void createDeck();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setNewDeck(null);
                  }
                }}
              />
              <button
                class="ink-button"
                type="button"
                disabled={!newDeck.trim()}
                onClick={() => void createDeck()}
              >
                Create
              </button>
              <button
                class="ink-button"
                type="button"
                onClick={() => {
                  setNewDeck(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
      <div class="row spread mt">
        <span class="row">
          {footer}
          {onOpenFullEditor && (
            <button
              type="button"
              class="ink-button is-quiet"
              onClick={() => {
                onOpenFullEditor({
                  ...card,
                  ...values,
                  notes,
                  tags: cleanTags(tags),
                  deckId,
                  kind,
                });
              }}
            >
              Open full editor
            </button>
          )}
        </span>
        <div class="row">
          <button class="ink-button" type="button" onClick={onCancel}>
            Cancel <span class="kbd">Esc</span>
          </button>
          <button type="submit" class="ink-button is-primary">
            <Icon name="check" /> Save <span class="kbd">Enter</span>
          </button>
        </div>
      </div>
    </form>
  );
}
