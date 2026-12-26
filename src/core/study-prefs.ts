import { useEffect, useState } from 'preact/hooks';
import { DEFAULT_ACTIVE_TEMPLATES } from './db/defaults';
import { ID_PATTERN } from './db/model';
import { isBoolean, isNumberIn, isOneOf, isShortString, readPref, writePref } from './safe/prefs';

export type HanziFont = 'sans' | 'serif' | 'kai';

/** Cards per page the student can pick in card lists. 0 means all of them. */
export const PAGE_SIZES = [10, 25, 50, 100, 0] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const isPageSize = (v: unknown): v is PageSize => (PAGE_SIZES as readonly unknown[]).includes(v);

export interface StudyPrefs {
  activeTemplates: string[];
  newPerDay: number;
  voiceUri: string;
  speechRate: number;
  autoPlay: boolean;
  toneColors: boolean;
  hanziFont: HanziFont;
  showSimplified: boolean;
  /** Cards per page in card lists; 0 shows them all. */
  pageSize: PageSize;
  /** Show each word's (or character's) meaning under the answer. */
  showBreakdown: boolean;
  /** Offer the stroke order of each character under the answer. */
  showStrokes: boolean;
  /** Whether the stroke order section is open (it stays as the student left it). */
  strokesOpen: boolean;
  strokeSpeed: StrokeSpeed;
  /** Writing practice: show the faint outline to trace (off means writing from memory). */
  practiceOutline: boolean;
  /** Writing practice: how big the box to draw in is (it never gets wider than the screen). */
  practiceSize: PracticeSize;
  /** Whether the list of decks on the Study page is open (it stays as the student left it). */
  decksOpen: boolean;
  /** The same for the list of tags. */
  tagsOpen: boolean;
}

export const STROKE_SPEEDS = ['slow', 'normal', 'fast'] as const;
export type StrokeSpeed = (typeof STROKE_SPEEDS)[number];

export const PRACTICE_SIZES = ['small', 'medium', 'large'] as const;
export type PracticeSize = (typeof PRACTICE_SIZES)[number];

const isIdList = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length >= 1 &&
  v.length <= 50 &&
  v.every((x) => typeof x === 'string' && ID_PATTERN.test(x));

const FONTS = ['sans', 'serif', 'kai'] as const;

function load(): StudyPrefs {
  return {
    activeTemplates: readPref('study.activeTemplates', DEFAULT_ACTIVE_TEMPLATES, isIdList),
    newPerDay: readPref('study.newPerDay', 20, isNumberIn(0, 500)),
    voiceUri: readPref('study.voiceUri', '', isShortString(300)),
    speechRate: readPref('study.speechRate', 0.9, isNumberIn(0.5, 1.5)),
    autoPlay: readPref('study.autoPlay', false, isBoolean),
    toneColors: readPref('study.toneColors', true, isBoolean),
    hanziFont: readPref('study.hanziFont', 'sans', isOneOf(FONTS)),
    showSimplified: readPref('study.showSimplified', true, isBoolean),
    pageSize: readPref('study.pageSize', 50, isPageSize),
    showBreakdown: readPref('study.showBreakdown', true, isBoolean),
    showStrokes: readPref('study.showStrokes', true, isBoolean),
    strokesOpen: readPref('study.strokesOpen', false, isBoolean),
    strokeSpeed: readPref('study.strokeSpeed', 'normal', isOneOf(STROKE_SPEEDS)),
    practiceOutline: readPref('study.practiceOutline', true, isBoolean),
    practiceSize: readPref('study.practiceSize', 'medium', isOneOf(PRACTICE_SIZES)),
    decksOpen: readPref('study.decksOpen', true, isBoolean),
    tagsOpen: readPref('study.tagsOpen', true, isBoolean),
  };
}

let current = load();
const listeners = new Set<(p: StudyPrefs) => void>();

function applyDocumentPrefs(p: StudyPrefs): void {
  document.documentElement.dataset.hanziFont = p.hanziFont;
  document.documentElement.dataset.toneColors = p.toneColors ? 'on' : 'off';
}

export function getStudyPrefs(): StudyPrefs {
  return current;
}

export function updateStudyPrefs(patch: Partial<StudyPrefs>): void {
  current = { ...current, ...patch };
  for (const [key, value] of Object.entries(patch)) writePref(`study.${key}`, value);
  applyDocumentPrefs(current);
  for (const l of listeners) l(current);
}

export function initStudyPrefs(): void {
  applyDocumentPrefs(current);
}

export function useStudyPrefs(): StudyPrefs {
  const [prefs, setPrefs] = useState(current);
  useEffect(() => {
    listeners.add(setPrefs);
    return () => {
      listeners.delete(setPrefs);
    };
  }, []);
  return prefs;
}
