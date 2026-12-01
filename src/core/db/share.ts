import { BACKUP_FORMAT, BACKUP_VERSION, type Backup } from './backup-schema';
import type { Card, Deck } from './model';

/**
 * Shared cards: a file of some of a student's cards, to give to someone else. It is a
 * backup file in form (so the usual Import reads it, with its duplicate handling), but it
 * holds only the chosen cards and their decks: no notes, no study progress or history, no
 * card types, links, or settings. A backup is for keeping everything; this is for sharing.
 */

/**
 * The cards to share: every live card in any of the chosen decks, or with any of the
 * chosen tags. A card that matches both a deck and a tag is included once.
 */
export function cardsToShare(
  cards: readonly Card[],
  deckIds: ReadonlySet<string>,
  tags: ReadonlySet<string>,
): Card[] {
  return cards.filter((c) => c.deleted === 0 && (deckIds.has(c.deckId) || c.tags.some((t) => tags.has(t))));
}

/** The shared-cards file for these choices (see cardsToShare). */
export function shareFile(
  decks: readonly Deck[],
  cards: readonly Card[],
  deckIds: ReadonlySet<string>,
  tags: ReadonlySet<string>,
  now: number,
): Backup {
  // Notes stay private: they are often personal reminders.
  const shared = cardsToShare(cards, deckIds, tags).map((c) => ({ ...c, notes: '' }));
  const used = new Set(shared.map((c) => c.deckId));
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    decks: decks.filter((d) => d.deleted === 0 && used.has(d.id)),
    cards: shared,
    templates: [],
    reviewStates: [],
    reviewLogs: [],
    links: [],
  };
}
