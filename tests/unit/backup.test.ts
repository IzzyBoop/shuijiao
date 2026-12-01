import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { BACKUP_FORMAT, parseBackup, type Backup } from '../../src/core/db/backup-schema';
import { PortalDB } from '../../src/core/db/database';
import { LocalStudyStore } from '../../src/core/db/store';
import { DEFAULT_DECK_ID } from '../../src/core/db/defaults';
import { deckNameKey, LIMITS, type Card } from '../../src/core/db/model';

const card = (over: Partial<Card> = {}): Card => ({
  id: 'card-1',
  deckId: DEFAULT_DECK_ID,
  kind: 'word',
  traditional: '銀行',
  simplified: '银行',
  pinyin: 'yínháng',
  meaning: 'bank',
  notes: '',
  tags: [],
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  deleted: 0,
  ...over,
});

const backup = (over: Partial<Backup> = {}): Backup => ({
  format: BACKUP_FORMAT,
  version: 1,
  exportedAt: 1_700_000_000_000,
  decks: [],
  cards: [card()],
  templates: [],
  reviewStates: [],
  reviewLogs: [],
  links: [],
  ...over,
});

const link = (over: Partial<Backup['links'][number]> = {}): Backup['links'][number] => ({
  id: 'link-1',
  title: 'Grammar videos',
  url: 'https://example.com/grammar',
  note: '',
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  deleted: 0,
  ...over,
});

describe('parseBackup', () => {
  it('accepts a valid backup', () => {
    expect(parseBackup(JSON.stringify(backup())).ok).toBe(true);
  });

  it('rejects non-JSON and wrong formats', () => {
    expect(parseBackup('not json').ok).toBe(false);
    expect(parseBackup('[]').ok).toBe(false);
    expect(parseBackup(JSON.stringify({ ...backup(), format: 'other' })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ ...backup(), version: 2 })).ok).toBe(false);
  });

  it('rejects prototype-pollution keys', () => {
    const text = JSON.stringify(backup()).replace('"format"', '"__proto__":{"polluted":true},"format"');
    expect(parseBackup(text).ok).toBe(false);
    const inCard = JSON.stringify(backup()).replace(
      '"id":"card-1"',
      '"id":"card-1","constructor":{"prototype":{"x":1}}',
    );
    expect(parseBackup(inCard).ok).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects unknown fields, oversized strings, and bad ids', () => {
    expect(
      parseBackup(JSON.stringify(backup({ cards: [{ ...card(), html: '<img onerror=x>' } as Card] }))).ok,
    ).toBe(false);
    expect(parseBackup(JSON.stringify(backup({ cards: [card({ meaning: 'x'.repeat(5000) })] }))).ok).toBe(
      false,
    );
    expect(parseBackup(JSON.stringify(backup({ cards: [card({ id: '../../etc' })] }))).ok).toBe(false);
    expect(parseBackup(JSON.stringify(backup({ cards: [card({ meaning: 'evil‮txt' })] }))).ok).toBe(false);
  });

  it('rejects wrong types and out-of-range numbers', () => {
    expect(
      parseBackup(JSON.stringify(backup({ cards: [{ ...card(), tags: 'x' } as unknown as Card] }))).ok,
    ).toBe(false);
    expect(parseBackup(JSON.stringify(backup({ cards: [card({ createdAt: -1 })] }))).ok).toBe(false);
    expect(parseBackup(JSON.stringify(backup({ cards: [card({ deleted: 2 as 0 })] }))).ok).toBe(false);
  });

  it('treats markup in text as plain text (it is never rendered as HTML)', () => {
    const result = parseBackup(
      JSON.stringify(backup({ cards: [card({ meaning: '<script>alert(1)</script>' })] })),
    );
    expect(result.ok).toBe(true);
  });

  it('rejects files over the size limit', () => {
    expect(parseBackup(' '.repeat(LIMITS.importBytes + 1)).ok).toBe(false);
  });
});

describe('parseBackup links', () => {
  it('accepts backups made before links existed', () => {
    const old: Record<string, unknown> = { ...backup() };
    delete old.links;
    const result = parseBackup(JSON.stringify(old));
    expect(result.ok ? result.backup.links : null).toEqual([]);
  });

  it('accepts a valid link', () => {
    const result = parseBackup(JSON.stringify(backup({ links: [link()] })));
    expect(result.ok ? result.backup.links.length : 0).toBe(1);
  });

  it.each([
    'javascript:alert(1)',
    'http://example.com/',
    'data:text/html,x',
    'https://u:p@example.com/',
    'example.com',
  ])('rejects a link to %s', (url) => {
    expect(parseBackup(JSON.stringify(backup({ links: [link({ url })] }))).ok).toBe(false);
  });

  it('rejects unknown fields in a link', () => {
    const evil = { ...link(), onclick: 'alert(1)' } as Backup['links'][number];
    expect(parseBackup(JSON.stringify(backup({ links: [evil] }))).ok).toBe(false);
  });
});

describe('LocalStudyStore import', () => {
  let store: LocalStudyStore;
  beforeEach(() => {
    store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
  });

  it('seeds the default deck and built-in templates', async () => {
    expect((await store.listDecks()).map((d) => d.id)).toEqual([DEFAULT_DECK_ID]);
    expect((await store.listTemplates()).length).toBe(4);
  });

  it('an edited copy of the same card is asked about; an identical copy merges quietly', async () => {
    await store.saveCard(card({ meaning: 'local' }));
    const local = await store.getCard('card-1');
    const later = (local?.updatedAt ?? 0) + 1;

    // Identical content (only the date differs): nothing to decide, nothing changes.
    const identical = backup({ cards: [card({ meaning: 'local', updatedAt: 1 })] });
    expect(await store.findImportDuplicates(identical)).toEqual([]);
    expect((await store.applyImport(identical)).cards.skipped).toBe(1);

    // Edited copy, newer: by default your card is kept…
    const edited = backup({ cards: [card({ meaning: 'new', updatedAt: later })] });
    expect((await store.applyImport(edited)).duplicatesKeptOld).toBe(1);
    expect((await store.getCard('card-1'))?.meaning).toBe('local');
    // …and "keep new" takes it, keeping the same card.
    const result = await store.applyImport(edited, { deckMode: 'keep', duplicates: { default: 'new' } });
    expect(result.cards.updated).toBe(1);
    expect((await store.getCard('card-1'))?.meaning).toBe('new');
    // Importing the same file again: now identical, so nothing to decide.
    expect(await store.findImportDuplicates(edited)).toEqual([]);
  });

  it('never overwrites built-in templates and moves cards from unknown decks to the default deck', async () => {
    const b = backup({
      cards: [card({ id: 'card-2', deckId: 'missing-deck' })],
      templates: [
        {
          id: 'tpl-reading',
          name: 'Hacked',
          front: ['meaning'],
          back: ['audio'],
          builtin: true,
          createdAt: 1,
          updatedAt: 9e12,
          deleted: 0,
        },
      ],
    });
    await store.applyImport(b);
    expect((await store.listTemplates()).find((t) => t.id === 'tpl-reading')?.name).not.toBe('Hacked');
    expect((await store.getCard('card-2'))?.deckId).toBe(DEFAULT_DECK_ID);
  });

  it('drops review states that point at missing cards', async () => {
    const b = backup({
      cards: [],
      reviewStates: [
        {
          key: 'ghost|tpl-reading',
          cardId: 'ghost',
          templateId: 'tpl-reading',
          due: 1,
          stability: 1,
          stabilityFast: 1,
          difficulty: 5,
          scheduledDays: 1,
          learningStep: 0,
          reps: 1,
          lapses: 0,
          state: 2,
          scheduleStatus: 'review',
          lastReview: 1,
          updatedAt: 1,
        },
      ],
    });
    const preview = await store.previewImport(b);
    expect(preview.orphans).toBe(1);
    expect(preview.reviewStates.added).toBe(0);
  });

  it('export → erase → import restores the same cards', async () => {
    await store.saveCard(card());
    await store.saveCard(card({ id: 'card-3', traditional: '頭髮', simplified: '头发' }));
    await store.saveLink(link());
    const exported = await store.exportBackup();
    const parsed = parseBackup(JSON.stringify(exported));
    expect(parsed.ok).toBe(true);
    await store.eraseAll();
    expect(await store.countCards()).toBe(0);
    if (parsed.ok) await store.applyImport(parsed.backup);
    expect((await store.listCards()).map((c) => c.id).sort()).toEqual(['card-1', 'card-3']);
    expect((await store.listLinks()).map((l) => l.title)).toEqual(['Grammar videos']);
  });
});

describe('LocalStudyStore import duplicates: reading and rewording', () => {
  let store: LocalStudyStore;
  beforeEach(() => {
    store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
  });

  const progress = (cardId: string, reps: number) => ({
    key: `${cardId}|tpl-reading`,
    cardId,
    templateId: 'tpl-reading',
    due: 2,
    stability: 3,
    stabilityFast: 3,
    difficulty: 5,
    scheduledDays: 3,
    learningStep: 0,
    reps,
    lapses: 0,
    state: 2 as const,
    scheduleStatus: 'review' as const,
    lastReview: 1,
    updatedAt: 1,
  });

  it('the same characters with a different reading are different words, not duplicates', async () => {
    await store.saveCard(card({ id: 'hang', traditional: '行', simplified: '行', pinyin: 'háng' }));
    const incoming = backup({
      cards: [card({ id: 'xing', traditional: '行', simplified: '行', pinyin: 'xíng', meaning: 'to walk' })],
    });
    expect(await store.findImportDuplicates(incoming)).toEqual([]);
    await store.applyImport(incoming, { deckMode: 'keep', duplicates: { default: 'new' } });
    expect((await store.listCards()).map((c) => c.id).sort()).toEqual(['hang', 'xing']);
  });

  it('tone changes (不 bù / bú) and neutral tones are still the same word', async () => {
    await store.saveCard(card({ id: 'bu', traditional: '不', simplified: '不', pinyin: 'bù' }));
    await store.saveCard(card({ id: 'xx', traditional: '謝謝', simplified: '谢谢', pinyin: 'xièxie' }));
    const incoming = backup({
      cards: [
        card({ id: 'bu2', traditional: '不', simplified: '不', pinyin: 'bú' }),
        card({ id: 'xx2', traditional: '謝謝', simplified: '谢谢', pinyin: 'xiè xiè' }),
      ],
    });
    expect((await store.findImportDuplicates(incoming)).map((d) => d.existing.map((c) => c.id))).toEqual([
      ['bu'],
      ['xx'],
    ]);
  });

  it('compares pinyin loosely, and a card without pinyin matches on its characters', async () => {
    await store.saveCard(card({ id: 'mine', pinyin: 'Yín háng' }));
    expect(
      await store.findImportDuplicates(backup({ cards: [card({ id: 'a', pinyin: 'yínháng' })] })),
    ).toHaveLength(1);
    expect(await store.findImportDuplicates(backup({ cards: [card({ id: 'b', pinyin: '' })] }))).toHaveLength(
      1,
    );
  });

  it('"Keep new" rewords your card in place: same card, same deck, your progress kept', async () => {
    const deck = { id: 'deck-mine', name: 'Mine', createdAt: 1, updatedAt: 1, deleted: 0 as const };
    await store.saveDeck(deck);
    await store.saveCard(card({ id: 'mine', deckId: 'deck-mine', meaning: 'bank', tags: ['old'] }));
    await store.recordReview(progress('mine', 7), {
      id: 'log-mine',
      cardId: 'mine',
      templateId: 'tpl-reading',
      rating: 3,
      state: 2,
      due: 1,
      stability: 1,
      stabilityFast: 1,
      difficulty: 5,
      scheduledDays: 1,
      learningStep: 0,
      review: 1,
    });
    const incoming = backup({
      cards: [card({ id: 'theirs', meaning: 'bank; financial institution', notes: 'L3', tags: ['course'] })],
      reviewStates: [progress('theirs', 99)],
    });
    const result = await store.applyImport(incoming, { deckMode: 'keep', duplicates: { default: 'new' } });
    expect(result.duplicatesReplaced).toBe(1);

    const cards = await store.listCards();
    expect(cards.map((c) => c.id)).toEqual(['mine']);
    expect(cards[0]).toMatchObject({
      deckId: 'deck-mine',
      meaning: 'bank; financial institution',
      notes: 'L3',
      tags: ['course'],
    });
    const states = await store.listReviewStates(['tpl-reading']);
    expect(states.map((s) => [s.cardId, s.reps])).toEqual([['mine', 7]]);
  });
});

describe('LocalStudyStore tidying up deleted cards', () => {
  const DAY = 86_400_000;
  const NOW = 1_800_000_000_000;
  let db: PortalDB;
  let store: LocalStudyStore;
  beforeEach(() => {
    db = new PortalDB(`test-${crypto.randomUUID()}`);
    store = new LocalStudyStore(db);
  });

  const history = async (cardId: string) => {
    await db.reviewStates.put({
      key: `${cardId}|tpl-reading`,
      cardId,
      templateId: 'tpl-reading',
      due: 1,
      stability: 1,
      stabilityFast: 1,
      difficulty: 5,
      scheduledDays: 1,
      learningStep: 0,
      reps: 1,
      lapses: 0,
      state: 2,
      scheduleStatus: 'review',
      lastReview: 1,
      updatedAt: 1,
    });
    await db.reviewLogs.put({
      id: `log-${cardId}`,
      cardId,
      templateId: 'tpl-reading',
      rating: 3,
      state: 2,
      due: 1,
      stability: 1,
      stabilityFast: 1,
      difficulty: 5,
      scheduledDays: 1,
      learningStep: 0,
      review: 1,
    });
  };

  it('strips cards deleted over 30 days ago, keeping a marker; recent ones stay whole', async () => {
    await db.cards.bulkPut([
      card({ id: 'old', deleted: 1, updatedAt: NOW - 31 * DAY }),
      card({ id: 'recent', deleted: 1, updatedAt: NOW - 2 * DAY }),
      card({ id: 'live', updatedAt: NOW - 400 * DAY }),
    ]);
    for (const id of ['old', 'recent', 'live']) await history(id);

    expect(await store.compactDeleted(NOW)).toBe(1);
    const old = await db.cards.get('old');
    expect(old).toMatchObject({
      deleted: 1,
      traditional: '',
      meaning: '',
      tags: [],
      updatedAt: NOW - 31 * DAY,
    });
    expect((await db.cards.get('recent'))?.meaning).toBe('bank');
    expect((await db.cards.get('live'))?.meaning).toBe('bank');
    expect((await db.reviewStates.toArray()).map((r) => r.cardId).sort()).toEqual(['live', 'recent']);
    expect((await db.reviewLogs.toArray()).map((r) => r.cardId).sort()).toEqual(['live', 'recent']);
    // Nothing more to do the second time.
    expect(await store.compactDeleted(NOW)).toBe(0);
    // The marker still makes a valid backup.
    expect(parseBackup(JSON.stringify(await store.exportBackup())).ok).toBe(true);
  });

  it('an older backup still holding the card does not bring it back', async () => {
    await db.cards.put(card({ id: 'gone', deleted: 1, updatedAt: NOW - 40 * DAY }));
    await store.compactDeleted(NOW);
    await store.applyImport(backup({ cards: [card({ id: 'gone', updatedAt: NOW - 50 * DAY })] }));
    expect(await store.countCards()).toBe(0);
    expect((await db.cards.get('gone'))?.deleted).toBe(1);
  });

  it('deleted cards do not count toward the card limit', async () => {
    await db.cards.bulkPut([card({ id: 'a', deleted: 1 }), card({ id: 'b' })]);
    expect(await store.countCards()).toBe(1);
  });
});

describe('LocalStudyStore undo', () => {
  let store: LocalStudyStore;
  beforeEach(() => {
    store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
  });

  const reviewOf = (cardId: string, review: number) => ({
    id: crypto.randomUUID(),
    cardId,
    templateId: 'tpl-reading',
    rating: 3 as const,
    state: 0 as const,
    due: review,
    stability: 1,
    stabilityFast: 1,
    difficulty: 5,
    scheduledDays: 0,
    learningStep: 0,
    review,
  });

  it('has nothing to undo at first', async () => {
    expect(await store.getUndo()).toBeNull();
    await expect(store.undoLast()).rejects.toThrow('nothing to undo');
  });

  it('undoes an import that reworded a card, bringing back your wording', async () => {
    await store.saveCard(card({ id: 'mine', meaning: 'bank (mine)' }));
    await store.setMeta('lastBackupAt', 123);
    const incoming = backup({ cards: [card({ id: 'theirs', meaning: 'bank (theirs)' })] });
    await store.applyImport(incoming, {
      deckMode: 'keep',
      duplicates: { default: 'new' },
      undoLabel: 'course.json',
    });
    expect((await store.getCard('mine'))?.meaning).toBe('bank (theirs)');

    const undo = await store.getUndo();
    expect(undo).toMatchObject({ kind: 'import', label: 'course.json', reviewsSince: 0 });
    await store.undoLast();
    expect((await store.getCard('mine'))?.meaning).toBe('bank (mine)');
    expect(await store.getMeta('lastBackupAt')).toBe(123);
    expect(await store.getUndo()).toBeNull();
  });

  it('counts the answers given since, which an undo would lose', async () => {
    await store.applyImport(backup());
    const takenAt = (await store.getUndo())?.takenAt ?? 0;
    await store.recordReview(
      {
        key: 'card-1|tpl-reading',
        cardId: 'card-1',
        templateId: 'tpl-reading',
        due: takenAt + 5,
        stability: 1,
        stabilityFast: 1,
        difficulty: 5,
        scheduledDays: 0,
        learningStep: 0,
        reps: 1,
        lapses: 0,
        state: 1,
        scheduleStatus: 'learning',
        lastReview: takenAt + 5,
        updatedAt: takenAt + 5,
      },
      reviewOf('card-1', takenAt + 5),
    );
    expect((await store.getUndo())?.reviewsSince).toBe(1);
  });

  it('a second import replaces the copy: undo goes back to just before the latest one', async () => {
    await store.applyImport(backup({ cards: [card({ id: 'a' })] }), { deckMode: 'keep', undoLabel: 'first' });
    await store.applyImport(backup({ cards: [card({ id: 'b', traditional: '頭', simplified: '头' })] }), {
      deckMode: 'keep',
      undoLabel: 'second',
    });
    expect((await store.getUndo())?.label).toBe('second');
    await store.undoLast();
    expect((await store.listCards()).map((c) => c.id)).toEqual(['a']);
  });

  it('undoes an erase, unless the student chose not to keep a copy', async () => {
    await store.saveCard(card());
    await store.eraseAll();
    expect(await store.countCards()).toBe(0);
    expect((await store.getUndo())?.kind).toBe('erase');
    await store.undoLast();
    expect((await store.listCards()).map((c) => c.id)).toEqual(['card-1']);

    await store.eraseAll({ keepCopy: false });
    expect(await store.getUndo()).toBeNull();
    expect(await store.countCards()).toBe(0);
  });

  it('the copy kept for undo is never part of a backup', async () => {
    await store.applyImport(backup());
    expect(Object.keys(await store.exportBackup())).not.toContain('undo');
    await store.discardUndo();
    expect(await store.getUndo()).toBeNull();
  });
});

describe('LocalStudyStore links', () => {
  it('saves, lists newest first, and soft-deletes links', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await store.saveLink(link({ id: 'a', title: 'First', createdAt: 1 }));
    await store.saveLink(link({ id: 'b', title: 'Second', createdAt: 2 }));
    expect((await store.listLinks()).map((l) => l.title)).toEqual(['Second', 'First']);
    await store.deleteLink('a');
    expect((await store.listLinks()).map((l) => l.id)).toEqual(['b']);
  });
});

describe('LocalStudyStore bulk card operations', () => {
  it('deletes, restores, and moves several cards at once', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    const now = Date.now();
    await store.saveDeck({ id: 'l2', name: 'Lesson 2', createdAt: now, updatedAt: now, deleted: 0 });
    await store.saveCard(card({ id: 'a' }));
    await store.saveCard(card({ id: 'b' }));
    await store.saveCard(card({ id: 'c' }));

    await store.deleteCards(['a', 'b']);
    expect((await store.listCards()).map((c) => c.id)).toEqual(['c']);
    await store.restoreCards(['a', 'b']);
    expect((await store.listCards()).map((c) => c.id).sort()).toEqual(['a', 'b', 'c']);

    await store.moveCards(['a', 'c'], 'l2');
    expect((await store.listCards('l2')).map((c) => c.id).sort()).toEqual(['a', 'c']);
    await expect(store.moveCards(['b'], 'no-such-deck')).rejects.toThrow(/no longer exists/);
  });
});

describe('LocalStudyStore deck deletion', () => {
  const deck = (id: string, name: string, createdAt: number) => ({
    id,
    name,
    createdAt,
    updatedAt: createdAt,
    deleted: 0 as const,
  });

  it('can delete "My cards", moving its cards to another deck', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await store.saveDeck(deck('l1', 'Lesson 1', 5));
    await store.saveCard(card({ id: 'a' }));
    await store.deleteDeck(DEFAULT_DECK_ID, 'l1');
    expect((await store.listDecks()).map((d) => d.id)).toEqual(['l1']);
    expect((await store.getCard('a'))?.deckId).toBe('l1');
  });

  it('deletes the cards too when not moving them', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await store.saveDeck(deck('l1', 'Lesson 1', 5));
    await store.saveCard(card({ id: 'a' }));
    await store.deleteDeck(DEFAULT_DECK_ID);
    expect(await store.countCards()).toBe(0);
  });

  it('refuses to delete the last deck, or to move cards into the deck being deleted', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await expect(store.deleteDeck(DEFAULT_DECK_ID)).rejects.toThrow(/at least one deck/);
    await store.saveDeck(deck('l1', 'Lesson 1', 5));
    await expect(store.deleteDeck('l1', 'l1')).rejects.toThrow(/another deck/);
    await expect(store.deleteDeck('l1', 'no-such-deck')).rejects.toThrow(/another deck/);
  });

  it('deletes several decks at once, moving their cards to a deck that stays', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await store.saveDeck(deck('l1', 'Lesson 1', 5));
    await store.saveDeck(deck('l2', 'Lesson 2', 6));
    await store.saveCard(card({ id: 'a', deckId: 'l1' }));
    await store.saveCard(card({ id: 'b', deckId: 'l2' }));
    await store.deleteDecks(['l1', 'l2'], DEFAULT_DECK_ID);
    expect((await store.listDecks()).map((d) => d.id)).toEqual([DEFAULT_DECK_ID]);
    expect((await store.listCards()).map((c) => c.deckId)).toEqual([DEFAULT_DECK_ID, DEFAULT_DECK_ID]);
  });

  it('deletes several decks with their cards, or none if that would leave no deck', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await store.saveDeck(deck('l1', 'Lesson 1', 5));
    await store.saveCard(card({ id: 'a', deckId: 'l1' }));
    await expect(store.deleteDecks(['l1', DEFAULT_DECK_ID])).rejects.toThrow(/at least one deck/);
    await expect(store.deleteDecks(['l1'], 'l1')).rejects.toThrow(/another deck/);
    expect(await store.countCards()).toBe(1); // nothing happened
    await store.saveDeck(deck('l2', 'Lesson 2', 6));
    await store.deleteDecks(['l1', DEFAULT_DECK_ID]);
    expect((await store.listDecks()).map((d) => d.id)).toEqual(['l2']);
    expect(await store.countCards()).toBe(0);
  });

  it('"keep" restores a deleted deck from the file and sends deckless cards to My cards', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await store.saveDeck(deck('l1', 'Lesson 1', 5));
    await store.deleteDeck(DEFAULT_DECK_ID, 'l1');
    // An older backup still has its cards in "My cards", plus one whose deck isn't in the file.
    const file = backup({
      decks: [deck(DEFAULT_DECK_ID, 'My cards', 1)],
      cards: [card({ id: 'x', deckId: DEFAULT_DECK_ID }), card({ id: 'y', deckId: 'gone' })],
    });
    expect((await store.previewImport(file, { deckMode: 'keep' })).decksCreated).toEqual(['My cards']);
    await store.applyImport(file, { deckMode: 'keep' });
    expect((await store.listDecks()).map((d) => d.name)).toEqual(['Lesson 1', 'My cards']);
    expect((await store.listCards(DEFAULT_DECK_ID)).map((c) => c.id).sort()).toEqual(['x', 'y']);
  });
});

describe('LocalStudyStore import deck choice', () => {
  const deck = (id: string, name: string) => ({
    id,
    name,
    createdAt: 1,
    updatedAt: 1,
    deleted: 0 as const,
  });
  const file = () =>
    backup({
      decks: [deck('l1', 'Lesson 1'), deck('l2', 'Lesson 2')],
      cards: [
        card({ id: 'a', deckId: 'l1' }),
        card({ id: 'b', deckId: 'l2' }),
        card({ id: 'c', deckId: 'l2' }),
      ],
    });
  const fresh = () => new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));

  it('"keep" creates the decks the cards came from', async () => {
    const store = fresh();
    const preview = await store.previewImport(file(), { deckMode: 'keep' });
    expect(preview.decksCreated).toEqual(['Lesson 1', 'Lesson 2']);
    await store.applyImport(file(), { deckMode: 'keep' });
    expect((await store.listCards('l2')).map((c) => c.id).sort()).toEqual(['b', 'c']);
    expect((await store.listDecks()).map((d) => d.name)).toEqual(['Lesson 1', 'Lesson 2', 'My cards']);
  });

  it('"my-cards" puts everything in My cards and creates no other decks', async () => {
    const store = fresh();
    const preview = await store.previewImport(file(), { deckMode: 'my-cards' });
    expect(preview.decksCreated).toEqual([]);
    await store.applyImport(file(), { deckMode: 'my-cards' });
    expect((await store.listDecks()).map((d) => d.name)).toEqual(['My cards']);
    expect((await store.listCards(DEFAULT_DECK_ID)).map((c) => c.id).sort()).toEqual(['a', 'b', 'c']);
  });

  it('"my-cards" brings My cards back if it was deleted', async () => {
    const store = fresh();
    await store.saveDeck(deck('mine', 'Lesson 9'));
    await store.deleteDeck(DEFAULT_DECK_ID);
    expect((await store.previewImport(file(), { deckMode: 'my-cards' })).decksCreated).toEqual(['My cards']);
    await store.applyImport(file(), { deckMode: 'my-cards' });
    expect((await store.listDecks()).map((d) => d.name)).toEqual(['Lesson 9', 'My cards']);
    expect(await store.countCards()).toBe(3);
  });

  it('"my-cards" makes a new My cards if the original was renamed', async () => {
    const store = fresh();
    await store.saveDeck({ ...deck(DEFAULT_DECK_ID, 'Homework'), createdAt: 0 });
    await store.applyImport(file(), { deckMode: 'my-cards' });
    const decks = await store.listDecks();
    expect(decks.map((d) => d.name)).toEqual(['Homework', 'My cards']);
    const myCards = decks.find((d) => d.name === 'My cards');
    expect((await store.listCards(myCards?.id)).length).toBe(3);
    expect((await store.listCards(DEFAULT_DECK_ID)).length).toBe(0);
  });
});

describe('LocalStudyStore import duplicates', () => {
  const fresh = () => new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
  // You already have 銀行 (card "mine"); the backup has a different 银行 card ("theirs").
  const setup = async () => {
    const store = fresh();
    await store.saveCard(card({ id: 'mine', meaning: 'bank (mine)' }));
    const file = backup({
      cards: [
        card({ id: 'theirs', traditional: '銀行', simplified: '银行', meaning: 'bank (theirs)' }),
        card({ id: 'other', traditional: '你好', simplified: '你好', meaning: 'hello' }),
      ],
    });
    return { store, file };
  };

  it('finds cards with the same characters in either script', async () => {
    const { store, file } = await setup();
    const dups = await store.findImportDuplicates(file);
    expect(dups.map((d) => [d.incoming.id, d.existing.map((c) => c.id), d.sameCard])).toEqual([
      ['theirs', ['mine'], false],
    ]);
    expect(dups[0]?.differences).toEqual(['meaning']);
    // An identical copy of the same card is not a duplicate.
    expect(
      await store.findImportDuplicates(backup({ cards: [card({ id: 'mine', meaning: 'bank (mine)' })] })),
    ).toEqual([]);
  });

  it('keep old: skips the imported duplicate', async () => {
    const { store, file } = await setup();
    const result = await store.applyImport(file, { deckMode: 'keep', duplicates: { default: 'old' } });
    expect(result.duplicatesKeptOld).toBe(1);
    expect((await store.listCards()).map((c) => c.meaning).sort()).toEqual(['bank (mine)', 'hello']);
  });

  it("keep new: your card takes the duplicate's wording; nothing is deleted", async () => {
    const { store, file } = await setup();
    const result = await store.applyImport(file, { deckMode: 'keep', duplicates: { default: 'new' } });
    expect(result.duplicatesReplaced).toBe(1);
    expect((await store.listCards()).map((c) => [c.id, c.meaning]).sort()).toEqual([
      ['mine', 'bank (theirs)'],
      ['other', 'hello'],
    ]);
  });

  it('the preview is the same when it is given the duplicates found earlier', async () => {
    const { store, file } = await setup();
    const known = await store.findImportDuplicates(file);
    for (const choice of ['old', 'new'] as const) {
      const options = { deckMode: 'keep' as const, duplicates: { default: choice } };
      expect(await store.previewImport(file, options, known)).toEqual(
        await store.previewImport(file, options),
      );
    }
  });

  it('per card: individual choices override the default', async () => {
    const { store, file } = await setup();
    await store.applyImport(file, {
      deckMode: 'keep',
      duplicates: { default: 'old', choices: { theirs: 'new' } },
    });
    expect((await store.listCards()).map((c) => [c.id, c.meaning]).sort()).toEqual([
      ['mine', 'bank (theirs)'],
      ['other', 'hello'],
    ]);
  });

  it('skipping a duplicate also drops its study progress from the file', async () => {
    const { store } = await setup();
    const file = backup({
      cards: [card({ id: 'theirs' })],
      reviewStates: [
        {
          key: 'theirs|tpl-reading',
          cardId: 'theirs',
          templateId: 'tpl-reading',
          due: 1,
          stability: 1,
          stabilityFast: 1,
          difficulty: 5,
          scheduledDays: 1,
          learningStep: 0,
          reps: 1,
          lapses: 0,
          state: 2,
          scheduleStatus: 'review',
          lastReview: 1,
          updatedAt: 1,
        },
      ],
    });
    const preview = await store.previewImport(file, { deckMode: 'keep' });
    expect(preview.reviewStates.added).toBe(0);
    expect(preview.orphans).toBe(0);
  });
});

describe('LocalStudyStore import: edited copies of the same cards', () => {
  // Two backups from the same device: the later one has small edits (notes, tags, meaning).
  const teacher = card({ id: 'teacher', traditional: '老師', simplified: '老师', meaning: 'teacher' });
  const bye = card({ id: 'bye', traditional: '再見', simplified: '再见', meaning: 'goodbye' });
  const plural = card({ id: 'plural', traditional: '們', simplified: '们', meaning: 'plural marker' });
  const same = card({ id: 'same', traditional: '好', simplified: '好', meaning: 'good' });
  const before = [teacher, bye, plural, same];
  const after = [
    { ...teacher, tags: ['test'], updatedAt: teacher.updatedAt + 10 },
    { ...bye, meaning: 'goodbye. test', updatedAt: bye.updatedAt + 10 },
    { ...plural, notes: 'test', updatedAt: plural.updatedAt + 10 },
    same,
  ];
  const progress = (cardId: string, reps: number) => ({
    key: `${cardId}|tpl-reading`,
    cardId,
    templateId: 'tpl-reading',
    due: 2,
    stability: 1,
    stabilityFast: 1,
    difficulty: 5,
    scheduledDays: 1,
    learningStep: 0,
    reps,
    lapses: 0,
    state: 2 as const,
    scheduleStatus: 'review' as const,
    lastReview: 1,
    updatedAt: reps,
  });

  it('lists each edited card with what changed', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await store.applyImport(backup({ cards: before }));
    const dups = await store.findImportDuplicates(backup({ cards: after }));
    expect(dups.map((d) => [d.incoming.id, d.sameCard, d.differences])).toEqual([
      ['teacher', true, ['tags']],
      ['bye', true, ['meaning']],
      ['plural', true, ['notes']],
    ]);
  });

  it('keep new overwrites an edited card even when the backup copy is older', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await store.applyImport(backup({ cards: after }));
    await store.applyImport(backup({ cards: before }), {
      deckMode: 'keep',
      duplicates: { default: 'old', choices: { bye: 'new' } },
    });
    expect((await store.getCard('bye'))?.meaning).toBe('goodbye');
    expect((await store.getCard('teacher'))?.tags).toEqual(['test']);
  });

  it('keeping your copy of the same card still merges study progress from the file', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    await store.applyImport(backup({ cards: before }));
    const preview = await store.previewImport(backup({ cards: after, reviewStates: [progress('bye', 3)] }), {
      deckMode: 'keep',
      duplicates: { default: 'old' },
    });
    expect(preview.duplicatesKeptOld).toBe(3);
    expect(preview.reviewStates.added).toBe(1);
  });
});

describe('LocalStudyStore decks with the same name', () => {
  const fresh = () => new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
  const deck = (id: string, name: string, createdAt = 1) => ({
    id,
    name,
    createdAt,
    updatedAt: createdAt,
    deleted: 0 as const,
  });

  it('imports into your deck with the same name instead of making a second one', async () => {
    const store = fresh();
    await store.saveDeck(deck('mine', 'Lesson 1', 5));
    // A deck called "Lesson 1" made on another device has a different id.
    const file = backup({
      decks: [deck('theirs', ' lesson  1 ')],
      cards: [card({ id: 'a', deckId: 'theirs', traditional: '你', simplified: '你' })],
    });
    expect((await store.previewImport(file, { deckMode: 'keep' })).decksCreated).toEqual([]);
    await store.applyImport(file, { deckMode: 'keep' });
    expect((await store.listDecks()).filter((d) => deckNameKey(d.name) === 'lesson 1')).toHaveLength(1);
    expect((await store.getCard('a'))?.deckId).toBe('mine');
  });

  it('two decks with the same name in one file become one deck', async () => {
    const store = fresh();
    const file = backup({
      decks: [deck('x', 'Lesson 2', 1), deck('y', 'lesson 2', 2)],
      cards: [
        card({ id: 'a', deckId: 'x', traditional: '你', simplified: '你' }),
        card({ id: 'b', deckId: 'y', traditional: '好', simplified: '好' }),
      ],
    });
    expect((await store.previewImport(file, { deckMode: 'keep' })).decksCreated).toEqual(['Lesson 2']);
    await store.applyImport(file, { deckMode: 'keep' });
    const lesson2 = (await store.listDecks()).filter((d) => deckNameKey(d.name) === 'lesson 2');
    expect(lesson2).toHaveLength(1);
    expect((await store.listCards(lesson2[0]?.id)).map((c) => c.id).sort()).toEqual(['a', 'b']);
  });

  it("won't create or rename a deck to a name you already use", async () => {
    const store = fresh();
    await store.saveDeck(deck('l1', 'Lesson 1'));
    await expect(store.saveDeck(deck('l1b', 'LESSON 1'))).rejects.toThrow(
      /already have a deck called “Lesson 1”/,
    );
    await store.saveDeck(deck('l2', 'Lesson 2'));
    await expect(store.saveDeck({ ...deck('l2', 'lesson 1') })).rejects.toThrow(/already have/);
    // Changing the capitals of a deck's own name is fine.
    await store.saveDeck(deck('l1', 'LESSON 1'));
    expect((await store.listDecks()).map((d) => d.name)).toContain('LESSON 1');
  });
});

describe('LocalStudyStore bulk edits', () => {
  it('changes type, tags, and deck for many cards, and can put them back', async () => {
    const store = new LocalStudyStore(new PortalDB(`test-${crypto.randomUUID()}`));
    const now = Date.now();
    await store.saveDeck({ id: 'l2', name: 'Lesson 2', createdAt: now, updatedAt: now, deleted: 0 });
    await store.saveCard(card({ id: 'a', tags: ['old'] }));
    await store.saveCard(card({ id: 'b', tags: [] }));

    const before = await store.updateCards(['a', 'b'], { kind: 'sentence', addTags: ['lesson-3'] });
    expect(before.map((c) => c.kind)).toEqual(['word', 'word']);
    expect((await store.getCard('a'))?.kind).toBe('sentence');
    expect((await store.getCard('a'))?.tags).toEqual(['old', 'lesson-3']);
    expect((await store.getCard('b'))?.tags).toEqual(['lesson-3']);

    await store.updateCards(['a'], { removeTags: ['old'], deckId: 'l2' });
    expect((await store.getCard('a'))?.tags).toEqual(['lesson-3']);
    expect((await store.getCard('a'))?.deckId).toBe('l2');

    // Undo the first change: both cards go back to how they were.
    await store.restoreCardVersions(before);
    expect((await store.getCard('a'))?.kind).toBe('word');
    expect((await store.getCard('a'))?.tags).toEqual(['old']);
    expect((await store.getCard('b'))?.tags).toEqual([]);

    await expect(store.updateCards(['a'], { deckId: 'gone' })).rejects.toThrow(/no longer exists/);
  });
});
