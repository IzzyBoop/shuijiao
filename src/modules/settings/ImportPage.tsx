import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import {
  store,
  type DuplicateChoice,
  type ImportDeckMode,
  type CardDifference,
  type ImportDuplicate,
  type ImportOptions,
  type ImportPreview,
} from '../../core/db/store';
import type { Card } from '../../core/db/model';
import { diffText } from '../../core/diff';
import { andList } from '../../core/format';
import { href, navigate } from '../../core/router';
import { Pinyin } from '../../core/ui/chinese';
import { Icon } from '../../core/ui/Icon';
import { Pager, usePaging } from '../../core/ui/Pager';
import { useAsync } from '../../core/ui/useAsync';
import { clearPendingImport, getPendingImport, type PendingImport } from '../../core/import/pending';
import { problemFrom, ProblemNotice, type Problem } from '../../core/ui/problem';

type DuplicateMode = DuplicateChoice | 'choose';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const TITLE = {
  backup: 'Import a backup',
  shared: 'Import shared cards',
  course: 'Import the course cards',
} as const;

export function ImportPage() {
  const pending = getPendingImport();
  const [done, setDone] = useState<{ result: ImportPreview; back: PendingImport['back'] } | null>(null);

  if (done) return <ImportDone result={done.result} back={done.back} />;
  if (!pending) {
    return (
      <section class="ink-panel stack">
        <h1>Import a backup</h1>
        <p>There's no backup waiting to be imported.</p>
        <p>
          <a class="ink-button is-primary" href={href('/settings')}>
            Choose a backup file in Settings
          </a>
        </p>
      </section>
    );
  }
  return (
    <ImportFlow
      pending={pending}
      onDone={(result) => {
        setDone({ result, back: pending.back });
      }}
    />
  );
}

function ImportDone({ result, back }: { result: ImportPreview; back: PendingImport['back'] }) {
  const [undo, setUndo] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<Problem | null>(null);
  const undoImport = async () => {
    setUndo('busy');
    setError(null);
    try {
      await store.undoLast();
      setUndo('done');
    } catch (err) {
      setError(problemFrom(err, 'Undoing an import'));
      setUndo('idle');
    }
  };
  if (undo === 'done') {
    return (
      <section class="ink-panel stack">
        <h1>Import undone</h1>
        <div class="ink-notice is-good" role="status">
          <Icon name="check" /> Everything is back as it was before the import.
        </div>
        <div class="row">
          <a class="ink-button is-primary" href={href(back.path)}>
            Back to {back.label}
          </a>
        </div>
      </section>
    );
  }
  const parts = [plural(result.cards.added, 'new card'), `${result.cards.updated} updated`];
  if (result.duplicatesReplaced > 0)
    parts.push(`${plural(result.duplicatesReplaced, 'card')} of yours updated`);
  if (result.duplicatesKeptOld > 0) parts.push(`${plural(result.duplicatesKeptOld, 'duplicate')} skipped`);
  return (
    <section class="ink-panel stack">
      <h1>Import complete</h1>
      <div class="ink-notice is-good" role="status">
        <Icon name="check" /> Imported: {andList(parts)}.
      </div>
      <div class="row">
        <a class="ink-button is-primary" href={href('/cards')}>
          Go to your cards
        </a>
        <a class="ink-button" href={href(back.path)}>
          Back to {back.label}
        </a>
        <button class="ink-button" type="button" disabled={undo === 'busy'} onClick={() => void undoImport()}>
          Undo this import
        </button>
      </div>
      {error && <ProblemNotice problem={error} />}
      <p class="ink-small ink-muted">You can also undo it later in Settings, until your next import.</p>
    </section>
  );
}

function ImportFlow({ pending, onDone }: { pending: PendingImport; onDone: (r: ImportPreview) => void }) {
  const { backup, label, source, back } = pending;
  const [deckMode, setDeckMode] = useState<ImportDeckMode>('keep');
  const [dupMode, setDupMode] = useState<DuplicateMode>('old');
  const [choices, setChoices] = useState<Record<string, DuplicateChoice>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Problem | null>(null);

  const duplicates = useAsync(() => store.findImportDuplicates(backup), [backup]);
  const decks = useAsync(() => store.listDecks(), []);
  const dups = duplicates.data ?? [];

  const options: ImportOptions = useMemo(
    () => ({
      deckMode,
      duplicates: dupMode === 'choose' ? { default: 'old', choices } : { default: dupMode },
    }),
    [deckMode, dupMode, choices],
  );
  // Reuses the duplicates found above, so changing an option doesn't search all your cards again.
  const preview = useAsync(
    () => store.previewImport(backup, options, duplicates.data),
    [backup, options, duplicates.data],
  );

  const localDeckName = (id: string) => decks.data?.find((d) => d.id === id)?.name ?? 'Unknown deck';
  const fileDeckNames = useMemo(() => new Map(backup.decks.map((d) => [d.id, d.name])), [backup]);
  const incomingDeckName = (card: Card) =>
    deckMode === 'my-cards' ? 'My cards' : (fileDeckNames.get(card.deckId) ?? 'My cards');

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await store.applyImport(backup, {
        ...options,
        undoLabel: source === 'course' ? 'the course cards' : label,
      });
      clearPendingImport();
      onDone(result);
    } catch (err) {
      setError(problemFrom(err, 'Importing'));
      setBusy(false);
    }
  };

  const cancel = () => {
    clearPendingImport();
    navigate(back.path);
  };

  const p = preview.data;

  return (
    <>
      <div class="page-head">
        <h1>{TITLE[source]}</h1>
        <span class="ink-chip truncate">{label}</span>
      </div>

      {error && <ProblemNotice problem={error} />}

      <section class="ink-panel stack">
        <h2 class="ink-heading">1. Which decks should the cards go into?</h2>
        <fieldset class="choice-group">
          <legend class="ink-label ink-sr-only">Decks for imported cards</legend>
          <label class="ink-check">
            <input
              type="radio"
              name="import-decks"
              checked={deckMode === 'keep'}
              onChange={() => {
                setDeckMode('keep');
              }}
            />
            <span>
              The decks they were in <span class="ink-muted ink-small">(missing decks are created)</span>
            </span>
          </label>
          <label class="ink-check">
            <input
              type="radio"
              name="import-decks"
              checked={deckMode === 'my-cards'}
              onChange={() => {
                setDeckMode('my-cards');
              }}
            />
            <span>
              All into “My cards” <span class="ink-muted ink-small">(created if you don’t have it)</span>
            </span>
          </label>
        </fieldset>
        {p && (
          <p class="ink-small">
            {p.decksCreated.length > 0
              ? `This creates ${p.decksCreated.length === 1 ? 'a deck' : 'decks'}: ${andList(p.decksCreated.map((n) => `“${n}”`))}.`
              : 'No new decks are created.'}
          </p>
        )}
      </section>

      {dups.length > 0 && (
        <section class="ink-panel stack">
          <h2 class="ink-heading">2. Cards you already have</h2>
          <p>{describeDuplicates(dups)} What should happen?</p>
          <fieldset class="choice-group">
            <legend class="ink-label ink-sr-only">Duplicate cards</legend>
            <label class="ink-check">
              <input
                type="radio"
                name="import-dups"
                checked={dupMode === 'old'}
                onChange={() => {
                  setDupMode('old');
                }}
              />
              <span>
                Keep old{' '}
                <span class="ink-muted ink-small">(keep your cards; skip these from the backup)</span>
              </span>
            </label>
            <label class="ink-check">
              <input
                type="radio"
                name="import-dups"
                checked={dupMode === 'new'}
                onChange={() => {
                  setDupMode('new');
                }}
              />
              <span>
                Keep new{' '}
                <span class="ink-muted ink-small">
                  (use the backup’s wording for these cards; your study progress is kept)
                </span>
              </span>
            </label>
            <label class="ink-check">
              <input
                type="radio"
                name="import-dups"
                checked={dupMode === 'choose'}
                onChange={() => {
                  setDupMode('choose');
                }}
              />
              <span>Choose for each card</span>
            </label>
          </fieldset>
          {dupMode === 'new' && (
            <p class="ink-small ink-muted">
              Your cards take the backup’s wording and keep their deck and study progress. Nothing is deleted.
            </p>
          )}
          {dupMode === 'choose' && (
            <DuplicateChooser
              duplicates={dups}
              choices={choices}
              onChange={setChoices}
              localDeckName={localDeckName}
              incomingDeckName={incomingDeckName}
            />
          )}
        </section>
      )}

      <section class="ink-panel stack">
        <h2 class="ink-heading">{dups.length > 0 ? '3. Import' : '2. Import'}</h2>
        {p ? <ImportSummary preview={p} /> : <p class="ink-muted">Working out what will change…</p>}
        <p class="ink-small ink-muted">
          Study progress is combined: where a card was studied in both places, the more recent progress is
          kept.
        </p>
        <div class="row">
          <button
            type="button"
            class="ink-button is-primary"
            disabled={busy || !p}
            onClick={() => void run()}
          >
            Import
          </button>
          <button class="ink-button" type="button" onClick={cancel}>
            Cancel
          </button>
        </div>
      </section>
    </>
  );
}

function ImportSummary({ preview }: { preview: ImportPreview }) {
  const rows: [
    string,
    keyof Pick<ImportPreview, 'decks' | 'cards' | 'templates' | 'reviewStates' | 'reviewLogs' | 'links'>,
  ][] = [
    ['Decks', 'decks'],
    ['Cards', 'cards'],
    ['Card types', 'templates'],
    ['Study progress', 'reviewStates'],
    ['Review history', 'reviewLogs'],
    ['My links', 'links'],
  ];
  return (
    <>
      <table class="gloss-table">
        <thead>
          <tr>
            <td />
            <td>New</td>
            <td>Updated</td>
            <td>Unchanged</td>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, key]) => (
            <tr key={key}>
              <td>{label}</td>
              <td>{preview[key].added}</td>
              <td>{preview[key].updated}</td>
              <td>{preview[key].skipped}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {(preview.duplicatesKeptOld > 0 || preview.duplicatesReplaced > 0) && (
        <p class="ink-small">
          Duplicates: {preview.duplicatesKeptOld} kept as you have them, {preview.duplicatesReplaced} updated
          with the backup’s wording (keeping your study progress).
        </p>
      )}
      {preview.orphans > 0 && (
        <p class="ink-small ink-muted">
          {preview.orphans} records refer to missing cards and will be skipped.
        </p>
      )}
    </>
  );
}

const DIFFERENCE_LABELS: Record<CardDifference, string> = {
  traditional: 'traditional characters',
  simplified: 'simplified characters',
  pinyin: 'pinyin',
  meaning: 'meaning',
  notes: 'notes',
  tags: 'tags',
  kind: 'word/sentence',
  deck: 'deck',
};

/** E.g. "3 cards in this backup are edited versions of cards you have, and 1 is a different card…" */
function describeDuplicates(dups: readonly ImportDuplicate[]): string {
  const edited = dups.filter((d) => d.sameCard).length;
  const other = dups.length - edited;
  const editedPart = (lead: boolean) =>
    `${lead ? plural(edited, 'card') + ' in this backup' : edited} ${
      edited === 1 ? 'is an edited version of a card' : 'are edited versions of cards'
    } you have`;
  const otherPart = (lead: boolean) =>
    `${lead ? plural(other, 'card') + ' in this backup' : other} ${
      other === 1 ? 'is a different card' : 'are different cards'
    } with the same characters and pinyin as yours`;
  if (edited > 0 && other > 0) return `${editedPart(true)}, and ${otherPart(false)}.`;
  return edited > 0 ? `${editedPart(true)}.` : `${otherPart(true)}.`;
}

type Side = 'old' | 'new';

/**
 * Text with the parts that differ from the other version marked: removed text is
 * struck through on "You have", added text highlighted on "In the backup".
 */
function DiffText({ text, other, side }: { text: string; other: string; side: Side }) {
  if (text === other) return <>{text}</>;
  const diff = side === 'old' ? diffText(text, other).before : diffText(other, text).after;
  return (
    <>
      {diff.map((seg, i) =>
        !seg.changed ? (
          <span key={i}>{seg.text}</span>
        ) : side === 'old' ? (
          <del key={i} class="diff-del">
            {seg.text}
          </del>
        ) : (
          <ins key={i} class="diff-add">
            {seg.text}
          </ins>
        ),
      )}
    </>
  );
}

/** One field line; it gets a coloured bar when it differs from the other version. */
function Field({
  changed,
  class: cls = '',
  children,
}: {
  changed: boolean;
  class?: string;
  children: ComponentChildren;
}) {
  return <div class={`${cls}${changed ? ' diff-field' : ''}`}>{children}</div>;
}

function CardSummary({
  card,
  other,
  side,
  deck,
  otherDeck,
  newer,
}: {
  card: Card;
  /** The version on the other side, to highlight differences against. */
  other: Card;
  side: Side;
  deck: string;
  otherDeck: string;
  newer: boolean;
}) {
  const otherTags = new Set(other.tags);
  const tagsChanged = card.tags.length !== other.tags.length || card.tags.some((t) => !otherTags.has(t));
  const charsChanged = card.traditional !== other.traditional || card.simplified !== other.simplified;
  return (
    <div class="stack-tight">
      <Field changed={charsChanged || card.pinyin !== other.pinyin} class="row">
        <span lang="zh-Hant" class="hanzi-trad card-row-hanzi">
          <DiffText text={card.traditional} other={other.traditional} side={side} />
        </span>
        {(card.simplified !== card.traditional || other.simplified !== other.traditional) && (
          <span lang="zh-Hans" class="hanzi-simp ink-muted">
            <DiffText text={card.simplified} other={other.simplified} side={side} />
          </span>
        )}
        {card.pinyin === other.pinyin ? (
          <Pinyin text={card.pinyin} />
        ) : (
          <span class="pinyin">
            <DiffText text={card.pinyin} other={other.pinyin} side={side} />
          </span>
        )}
      </Field>
      <Field changed={card.meaning !== other.meaning} class="ink-small">
        <DiffText text={card.meaning} other={other.meaning} side={side} />
      </Field>
      {(card.notes || other.notes) && (
        <Field changed={card.notes !== other.notes} class="ink-small ink-muted">
          {card.notes ? (
            <>
              Notes: <DiffText text={card.notes} other={other.notes} side={side} />
            </>
          ) : (
            <em>(no notes)</em>
          )}
        </Field>
      )}
      {(card.tags.length > 0 || other.tags.length > 0) && (
        <Field changed={tagsChanged} class="ink-small ink-muted">
          {card.tags.length === 0 ? (
            <em>(no tags)</em>
          ) : (
            <>
              Tags:{' '}
              {card.tags.map((tag, i) => (
                <span key={tag}>
                  {i > 0 && ', '}
                  {otherTags.has(tag) ? (
                    tag
                  ) : side === 'old' ? (
                    <del class="diff-del">{tag}</del>
                  ) : (
                    <ins class="diff-add">{tag}</ins>
                  )}
                </span>
              ))}
            </>
          )}
        </Field>
      )}
      {card.kind !== other.kind && (
        <Field changed class="ink-small ink-muted">
          {side === 'old' ? <del class="diff-del">{card.kind}</del> : <ins class="diff-add">{card.kind}</ins>}
        </Field>
      )}
      <div class="row ink-small ink-muted">
        <span class={`ink-chip${deck !== otherDeck ? ' diff-badge' : ''}`}>{deck}</span>
        <span>Changed {new Date(card.updatedAt).toLocaleString()}</span>
        {newer && <span class="ink-chip is-good">Newer</span>}
      </div>
    </div>
  );
}

/** Old and new cards side by side, a page at a time, each with Keep old / Keep new. */
function DuplicateChooser({
  duplicates,
  choices,
  onChange,
  localDeckName,
  incomingDeckName,
}: {
  duplicates: readonly ImportDuplicate[];
  choices: Readonly<Record<string, DuplicateChoice>>;
  onChange: (next: Record<string, DuplicateChoice>) => void;
  localDeckName: (id: string) => string;
  incomingDeckName: (card: Card) => string;
}) {
  const paging = usePaging(duplicates, []);
  const shown = paging.shown;
  const choiceOf = (id: string): DuplicateChoice => choices[id] ?? 'old';
  const newCount = duplicates.filter((d) => choiceOf(d.incoming.id) === 'new').length;

  const setAll = (choice: DuplicateChoice) => {
    onChange(Object.fromEntries(duplicates.map((d) => [d.incoming.id, choice])));
  };
  const set = (id: string, choice: DuplicateChoice) => {
    onChange({ ...choices, [id]: choice });
  };

  return (
    <div class="stack" id="dup-chooser">
      <div class="row spread">
        <span class="ink-small">
          Keeping {duplicates.length - newCount} old · {newCount} new
        </span>
        <span class="row">
          <button
            class="ink-button"
            type="button"
            onClick={() => {
              setAll('old');
            }}
          >
            Keep old for all
          </button>
          <button
            class="ink-button"
            type="button"
            onClick={() => {
              setAll('new');
            }}
          >
            Keep new for all
          </button>
        </span>
      </div>
      <Pager paging={paging} label="Duplicate pages" />
      <ul class="dup-pairs">
        {shown.map(({ incoming, existing, sameCard, differences }) => {
          const choice = choiceOf(incoming.id);
          const mineLatest = Math.max(...existing.map((c) => c.updatedAt));
          return (
            <li key={incoming.id} class="dup-pair" aria-label={`Duplicate: ${incoming.traditional}`}>
              <p class="dup-summary ink-small">
                <strong>
                  {sameCard ? 'Edited copy of the same card' : 'Different card, same characters and pinyin'}
                </strong>
                {' · '}
                {differences.length > 0
                  ? `Differs in ${andList(differences.map((d) => DIFFERENCE_LABELS[d]))}`
                  : 'Same content'}
              </p>
              <div class={`dup-card${choice === 'old' ? ' chosen' : ''}`}>
                <div class="dup-label">You have</div>
                {existing.map((card) => (
                  <CardSummary
                    key={card.id}
                    card={card}
                    other={incoming}
                    side="old"
                    deck={localDeckName(card.deckId)}
                    otherDeck={incomingDeckName(incoming)}
                    newer={card.updatedAt > incoming.updatedAt}
                  />
                ))}
                <button
                  class="ink-button"
                  type="button"
                  aria-pressed={choice === 'old'}
                  onClick={() => {
                    set(incoming.id, 'old');
                  }}
                >
                  {choice === 'old' && <Icon name="check" />} Keep old
                </button>
              </div>
              <div class={`dup-card${choice === 'new' ? ' chosen' : ''}`}>
                <div class="dup-label">In the backup</div>
                <CardSummary
                  card={incoming}
                  other={existing[0] ?? incoming}
                  side="new"
                  deck={incomingDeckName(incoming)}
                  otherDeck={existing[0] ? localDeckName(existing[0].deckId) : incomingDeckName(incoming)}
                  newer={incoming.updatedAt > mineLatest}
                />
                <button
                  class="ink-button"
                  type="button"
                  aria-pressed={choice === 'new'}
                  onClick={() => {
                    set(incoming.id, 'new');
                  }}
                >
                  {choice === 'new' && <Icon name="check" />} Keep new
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <Pager paging={paging} label="Duplicate pages" bottom topId="dup-chooser" />
    </div>
  );
}
