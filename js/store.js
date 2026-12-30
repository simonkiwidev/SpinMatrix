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
 *   spin: { seconds, random, min, max },     // seconds, 0.1 to 10
 *   celebrate: bool, sound: bool, theme: 'auto' | 'light' | 'dark',
 *   skin: 'blush' | 'graphite' | 'signature' | 'clay' | 'sporty'   (the look), skinChosen: bool,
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
export const MIN_SECONDS = 0.1;
export const MAX_SECONDS = 10;

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function makeList(name, items = []) {
  return { id: uid(), name, items, removePicked: false, picked: [], out: [] };
}

// The starter names (new installs). OLD_DEFAULT_NAMES were the first ones:
// a list still holding exactly those is updated to the new ones once.
const DEFAULT_NAMES = ['Alex', 'Sam', 'Riley', 'Mia', 'Charlie', 'Noah', 'Harper', 'Jamie', 'Ava', 'Leo'];
const OLD_DEFAULT_NAMES = ['Ava', 'Ben', 'Chloe', 'Dev', 'Ella', 'Finn', 'Grace', 'Harry', 'Isla', 'Jack', 'Kai', 'Lily'];
// Bumped when a redesign needs a one-off tidy of saved settings (see sanitize)
const DESIGN = 2;
const SKIN_NAMES = ['blush', 'graphite', 'signature', 'clay', 'sporty'];

function defaults() {
  const names = makeList('My class', DEFAULT_NAMES.slice());
  const warmups = makeList('Warm-up exercises', [
    'Star jumps', 'Burpees', 'Squats', 'Lunges',
    'Mountain climbers', 'High knees', 'Plank (20 s)', 'Sprint to the cone'
  ]);
  return {
    version: 1,
    design: DESIGN,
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
    skin: 'blush',
    skinChosen: false,
    view: 'teacher',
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
      picked: Array.isArray(l.picked) ? l.picked.filter((s) => typeof s === 'string') : [],
      out: Array.isArray(l.out) ? l.out.filter((s) => typeof s === 'string') : []   // taken out until Reset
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

  // One-off tidy for saves from before the Blush redesign: the pickers go
  // back to the Wheel, and an untouched starter list gets the new names.
  const before = raw.design !== DESIGN;
  if (before) {
    for (const p of pickers) p.style = 'wheel';
    for (const l of lists) {
      if (l.items.length === OLD_DEFAULT_NAMES.length && l.items.every((v, i) => v === OLD_DEFAULT_NAMES[i])) {
        l.items = DEFAULT_NAMES.slice();
        l.picked = [];
      }
    }
  }

  const s = raw.spin || {};
  return {
    version: 1,
    design: DESIGN,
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
    // Blush is the default look. Sporty was always picked on purpose, so it
    // stays; the other looks (earlier defaults) stay only if picked in Settings.
    skin: raw.skin === 'sporty' || (SKIN_NAMES.includes(raw.skin) && raw.skinChosen) ? raw.skin : 'blush',
    skinChosen: !!raw.skinChosen,
    view: 'teacher',   // the app always opens on the teacher view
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
  const clean = sanitize({ ...raw, design: DESIGN });   // a restore isn't a redesign: no tidy
  return { lists: clean.lists, rules: clean.rules, pickers: clean.pickers, pickerCount: clean.pickerCount };
}

/** What is kept in a signed-in account: the lists and the rules. */
export function syncData(state) {
  return { lists: state.lists, rules: state.rules };
}

/** Lists and rules from the account, checked, keeping this device's picker choices. */
export function fromAccount(state, data) {
  const clean = sanitize({ ...state, lists: data.lists, rules: data.rules, design: DESIGN });
  return { lists: clean.lists, rules: clean.rules, pickers: clean.pickers };
}

/** True while the lists are still the starter ones, so nothing of the teacher's would be lost. */
export function isStarter(state) {
  const sig = (s) => JSON.stringify([s.lists.map((l) => [l.name, l.items]), s.rules]);
  return sig(state) === sig(defaults());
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
  // "picked" counts only when the list removes picked names; "out" (Remove &
  // spin again) always counts. Both come back with Reset list.
  const gone = [...(list.removePicked ? list.picked : []), ...(list.out || [])];
  if (!gone.length) return list.items.slice();
  const counts = new Map();
  for (const p of gone) counts.set(p, (counts.get(p) || 0) + 1);
  return list.items.filter((item) => {
    const c = counts.get(item);
    if (c) {
      counts.set(item, c - 1);
      return false;
    }
    return true;
  });
}
