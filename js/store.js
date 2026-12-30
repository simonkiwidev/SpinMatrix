/*
 * Saved data for Spin Matrix.
 *
 * Everything is kept on this device:
 *  - settings and lists in localStorage (kept between visits)
 *  - the pick history in sessionStorage (cleared when the app is closed)
 *
 * Data shape (version 1):
 * {
 *   version: 1,
 *   lists: [{ id, name, items: [string], removePicked: bool, picked: [string] }],
 *   pickerCount: 1 | 2,
 *   pickers: [{ listId, style }, { listId, style }],
 *   spin: { seconds, random, min, max },     // seconds, 1 to 10
 *   celebrate: bool, sound: bool, theme: 'auto' | 'light' | 'dark',
 *   skin: 'graphite' | 'signature' | 'clay' | 'sporty'   (the look), skinChosen: bool,
 *   view: 'present' | 'teacher'   (lesson view with just the picker, or all controls),
 *   rules: [ see js/rules.js ]
 * }
 *
 * `picked` holds the items already picked when removePicked is on. It is
 * stored by name (not position) so editing the list mid-lesson keeps track
 * of who has already had a turn. Later ideas (weights, sharing) can add
 * fields to lists without breaking this.
 */

import { sanitizeRules } from './rules.js';

const KEY = 'spinMatrix.v1';
const HISTORY_KEY = 'spinMatrix.history';
export const MAX_HISTORY = 50;
export const MIN_SECONDS = 1;
export const MAX_SECONDS = 10;

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function makeList(name, items = []) {
  return { id: uid(), name, items, removePicked: false, picked: [] };
}

function defaults() {
  const names = makeList('My class', [
    'Ava', 'Ben', 'Chloe', 'Dev', 'Ella', 'Finn',
    'Grace', 'Harry', 'Isla', 'Jack', 'Kai', 'Lily'
  ]);
  const warmups = makeList('Warm-up exercises', [
    'Star jumps', 'Burpees', 'Squats', 'Lunges',
    'Mountain climbers', 'High knees', 'Plank (20 s)', 'Sprint to the cone'
  ]);
  return {
    version: 1,
    lists: [names, warmups],
    pickerCount: 1,
    pickers: [
      { listId: names.id, style: 'wheel' },
      { listId: warmups.id, style: 'wheel' }
    ],
    spin: { seconds: 4, random: false, min: 3, max: 7 },
    celebrate: true,
    sound: false,
    theme: 'auto',
    skin: 'graphite',
    skinChosen: false,
    view: 'present',
    rules: []
  };
}

const clampSec = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, Math.round(n * 10) / 10)) : d;
};

/** Repairs anything missing or malformed so the app never starts broken. */
function sanitize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;

  const lists = Array.isArray(raw.lists) ? raw.lists
    .filter((l) => l && typeof l === 'object')
    .map((l) => ({
      ...l,
      id: typeof l.id === 'string' ? l.id : uid(),
      name: typeof l.name === 'string' && l.name.trim() ? l.name : 'Untitled list',
      items: Array.isArray(l.items) ? l.items.filter((s) => typeof s === 'string') : [],
      removePicked: !!l.removePicked,
      picked: Array.isArray(l.picked) ? l.picked.filter((s) => typeof s === 'string') : []
    })) : [];
  if (!lists.length) return d;

  const pickers = [0, 1].map((i) => {
    const p = (Array.isArray(raw.pickers) && raw.pickers[i]) || {};
    const fallback = lists[Math.min(i, lists.length - 1)].id;
    return {
      ...p,
      listId: lists.some((l) => l.id === p.listId) ? p.listId : fallback,
      style: typeof p.style === 'string' ? p.style : 'wheel'
    };
  });

  const s = raw.spin || {};
  return {
    version: 1,
    lists,
    pickerCount: raw.pickerCount === 2 ? 2 : 1,
    pickers,
    spin: {
      seconds: clampSec(s.seconds, 4),
      random: !!s.random,
      min: clampSec(s.min, 3),
      max: clampSec(s.max, 7)
    },
    celebrate: raw.celebrate !== false,
    sound: raw.sound === true,
    theme: ['light', 'dark'].includes(raw.theme) ? raw.theme : 'auto',
    // Graphite is the default look. Sporty was always picked on purpose, so it
    // stays; Signature and Clay (earlier defaults) stay only if picked in Settings.
    skin: raw.skin === 'sporty' || (['clay', 'signature', 'graphite'].includes(raw.skin) && raw.skinChosen) ? raw.skin : 'graphite',
    skinChosen: !!raw.skinChosen,
    view: raw.view === 'teacher' ? 'teacher' : 'present',
    rules: sanitizeRules(raw.rules, new Set(lists.map((l) => l.id)))
  };
}

/* ── Backup files: lists, rules and which list each picker shows ── */
const BACKUP_KIND = 'spin-matrix-backup';

export function makeBackup(state) {
  return {
    kind: BACKUP_KIND,
    version: 1,
    saved: new Date().toISOString(),
    lists: state.lists,
    rules: state.rules,
    pickers: state.pickers,
    pickerCount: state.pickerCount
  };
}

/** Checks a parsed backup file. Returns the tidied-up parts, or null if it isn't a Spin Matrix backup. */
export function readBackup(raw) {
  if (!raw || raw.kind !== BACKUP_KIND || !Array.isArray(raw.lists) || !raw.lists.length) return null;
  const clean = sanitize(raw);
  return { lists: clean.lists, rules: clean.rules, pickers: clean.pickers, pickerCount: clean.pickerCount };
}

export function load() {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return defaults();
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked (e.g. private mode): keep working in memory */
  }
}

export function loadHistory() {
  try {
    const h = JSON.parse(sessionStorage.getItem(HISTORY_KEY));
    return Array.isArray(h) ? h : [];
  } catch {
    return [];
  }
}

export function saveHistory(history) {
  try {
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch { /* ignore */ }
}

/** Turns pasted text into items: one per line, trimmed, blanks dropped. */
export function parseItems(text) {
  return text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/**
 * The items still in play. With "remove picked" on, each picked name removes
 * one matching entry (so a name listed twice needs picking twice).
 */
export function remainingItems(list) {
  if (!list.removePicked || !list.picked.length) return list.items.slice();
  const counts = new Map();
  for (const p of list.picked) counts.set(p, (counts.get(p) || 0) + 1);
  return list.items.filter((item) => {
    const c = counts.get(item);
    if (c) {
      counts.set(item, c - 1);
      return false;
    }
    return true;
  });
}
