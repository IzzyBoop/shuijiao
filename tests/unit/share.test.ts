import { describe, expect, it } from 'vitest';
import { parseBackup } from '../../src/core/db/backup-schema';
import type { Card, Deck } from '../../src/core/db/model';
import { cardsToShare, shareFile } from '../../src/core/db/share';

const deck = (id: string, deleted: 0 | 1 = 0): Deck => ({
  id,
  name: id,
  createdAt: 1,
  updatedAt: 1,
  deleted,
});
const card = (id: string, deckId: string, tags: string[] = [], deleted: 0 | 1 = 0): Card => ({
  id,
  deckId,
  kind: 'word',
  traditional: id,
  simplified: id,
  pinyin: 'x',
  meaning: 'y',
  notes: `my note on ${id}`,
  tags,
  createdAt: 1,
  updatedAt: 1,
  deleted,
});

const decks = [deck('l1'), deck('l2'), deck('l3'), deck('gone', 1)];
const cards = [
  card('a', 'l1', ['food']),
  card('b', 'l1'),
  card('c', 'l2', ['food', 'verbs']),
  card('d', 'l2'),
  card('e', 'l3', ['verbs']),
  card('f', 'l1', ['food'], 1), // deleted
];
const ids = (list: readonly Card[]) => list.map((c) => c.id);

describe('sharing cards', () => {
  it('takes every card in the chosen decks, or with the chosen tags, each once', () => {
    expect(ids(cardsToShare(cards, new Set(['l1']), new Set()))).toEqual(['a', 'b']);
    expect(ids(cardsToShare(cards, new Set(), new Set(['food'])))).toEqual(['a', 'c']);
    // a is in Lesson 1 and tagged food: still once.
    expect(ids(cardsToShare(cards, new Set(['l1']), new Set(['food'])))).toEqual(['a', 'b', 'c']);
    expect(ids(cardsToShare(cards, new Set(['l1', 'l3']), new Set(['food', 'verbs'])))).toEqual([
      'a',
      'b',
      'c',
      'e',
    ]);
    expect(cardsToShare(cards, new Set(), new Set())).toEqual([]);
  });

  it('makes a file with only those cards and their decks, without notes or study data', () => {
    const file = shareFile(decks, cards, new Set(), new Set(['verbs']), 1_763_287_200_000);
    expect(ids(file.cards)).toEqual(['c', 'e']);
    expect(file.decks.map((d) => d.id)).toEqual(['l2', 'l3']); // not l1: none of its cards are shared
    expect(file.cards.every((c) => c.notes === '')).toBe(true);
    expect(file.reviewStates).toEqual([]);
    expect(file.reviewLogs).toEqual([]);
    expect(file.templates).toEqual([]);
    expect(file.links).toEqual([]);
    // It is a valid backup file, so the usual Import reads it.
    expect(parseBackup(JSON.stringify(file)).ok).toBe(true);
  });
});
