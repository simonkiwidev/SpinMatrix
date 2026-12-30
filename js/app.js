/*
 * Spin Matrix: main app controller.
 *
 * Wires the page together: picker panels, lists editor, settings, spinning,
 * results and history. The picker styles (wheel, and later roller, cards,
 * lucky dip) live in js/styles/ and all share one interface (see wheel.js).
 */
import * as store from './store.js';
import { STYLES, getStyle } from './styles/index.js';
import { setSkin } from './styles/shared.js';
import { randomInt, randomFloat } from './random.js';
import * as sound from './sound.js';
import { initAccount } from './account.js';
import { initBack } from './back.js';
import { confettiBurst } from './confetti.js';
import * as rules from './rules.js';

/** Shown at the bottom of the page. Bump with CACHE_VERSION in sw.js on every release. */
export const APP_VERSION = '16';

const $ = (sel, root = document) => root.querySelector(sel);

const state = store.load();
store.save(state);   // keep any one-off tidy from load (e.g. after a redesign)
let history = store.loadHistory();
let busy = false;            // true while a spin is running (one spin action at a time)

let account = null;   // optional sign-in and sync (set up near the end)
const save = () => { store.save(state); if (account) account.changed(); };
const getList = (id) => state.lists.find((l) => l.id === id);
const listFor = (index) => {
  const cfg = state.pickers[index];
  let list = getList(cfg.listId);
  if (!list) {
    list = state.lists[0];
    cfg.listId = list.id;
  }
  return list;
};
/** Wide teacher view: controls in a console on the left, the picker on the right. */
const wideQuery = window.matchMedia('(min-width: 900px)');
const consoleLayout = () => state.view === 'teacher' && state.pickerCount === 1 && wideQuery.matches;
const sameItems = (a, b) => !!b && a.length === b.length && a.every((v, i) => v === b[i]);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/* ════════════════════════════════════════════════════════════════════
 * Picker panels
 * ════════════════════════════════════════════════════════════════════ */

const pickers = [0, 1].map(createPickerPanel);

function createPickerPanel(index) {
  const el = $('#picker-tpl').content.firstElementChild.cloneNode(true);
  $('#pickers').appendChild(el);
  el.setAttribute('aria-label', `Picker ${index + 1}`);
  $('.picker-num', el).textContent = index + 1;

  const p = {
    index,
    el,
    stage: $('.stage', el),
    listSelect: $('.list-select', el),
    styleSelect: $('.style-select', el),
    empty: $('.empty', el),
    emptyMsg: $('.empty-msg', el),
    emptyBtn: $('.empty-btn', el),
    count: $('.count', el),
    resetBtn: $('.reset-btn', el),
    hint: $('.picker-hint', el),
    result: $('.picker-result', el),
    value: $('.result-value', el),
    spinBtn: $('.spin-btn', el),
    editBtn: $('.edit-btn', el),
    summaryName: $('.summary-name', el),
    summaryCount: $('.summary-count', el),
    summaryItems: $('.summary-items', el),
    summaryEdit: $('.summary-edit', el),
    editor: $('.editor', el),
    editorName: $('.editor-name', el),
    editorItems: $('.editor-items', el),
    editorInfo: $('.editor-info', el),
    editing: false,     // true while the quick editor is open
    editTimer: 0,
    instance: null,     // the active style object
    styleId: null,
    rendered: null,     // the items the style is currently showing
    holdRender: false,  // keep showing the landed item until the result is closed
    lastResult: null
  };

  for (const s of STYLES) {
    const opt = new Option(s.label, s.id);
    opt.disabled = !s.create;
    p.styleSelect.add(opt);
  }

  p.listSelect.addEventListener('change', () => {
    if (p.editing) commitEditor(p);
    state.pickers[index].listId = p.listSelect.value;
    p.holdRender = false;
    save();
    if (p.editing) fillEditorFor(p);
    syncAll();   // also updates the rules note for the new pair of lists
  });
  p.styleSelect.addEventListener('change', () => {
    state.pickers[index].style = p.styleSelect.value;
    save();
    syncPicker(p);
  });
  p.stage.addEventListener('click', () => spin([index]));
  p.spinBtn.addEventListener('click', () => spin([index]));
  p.resetBtn.addEventListener('click', () => resetList(listFor(index)));
  p.emptyBtn.addEventListener('click', () => {
    const list = listFor(index);
    if (list.items.length) resetList(list);
    else {
      if (state.view !== 'teacher') setView('teacher');   // the editor lives in the teacher view
      openEditor(p);
    }
  });

  // Quick editor
  p.editBtn.addEventListener('click', () => (p.editing ? closeEditor(p) : openEditor(p)));
  p.summaryEdit.addEventListener('click', () => (p.editing ? closeEditor(p) : openEditor(p)));
  p.editorItems.addEventListener('input', () => {
    clearTimeout(p.editTimer);
    p.editTimer = setTimeout(() => commitEditor(p), 300);
  });
  p.editorItems.addEventListener('blur', () => commitEditor(p));
  p.editorName.addEventListener('input', () => {
    listFor(index).name = p.editorName.value.trim() || 'Untitled list';
    save();
    syncAll();
  });
  p.el.querySelector('.editor-done').addEventListener('click', () => closeEditor(p));
  p.el.querySelector('.editor-new').addEventListener('click', () => {
    commitEditor(p);
    const list = store.makeList(`List ${state.lists.length + 1}`);
    state.lists.push(list);
    state.pickers[index].listId = list.id;
    save();
    fillEditorFor(p);
    syncAll();
    p.editorName.select();
    p.editorName.focus();
  });
  return p;
}

/* ── Quick editor: edit what a picker says, right in its panel ── */

function openEditor(p) {
  if (busy) return;
  p.editing = true;
  fillEditorFor(p);
  syncPicker(p);
  p.editorItems.focus();
}

function closeEditor(p) {
  if (!p.editing) return;
  commitEditor(p);
  p.editing = false;
  syncAll();
  // Back to whichever Edit control is on screen (Blush uses the summary's link)
  (p.editBtn.offsetParent ? p.editBtn : p.summaryEdit).focus();
}

function fillEditorFor(p) {
  const list = listFor(p.index);
  p.editorName.value = list.name;
  p.editorItems.value = list.items.join('\n');
  updateEditorInfoFor(p);
}

function updateEditorInfoFor(p) {
  const list = listFor(p.index);
  const other = pickers.find((q) => q !== p && !q.el.hidden && listFor(q.index) === list);
  p.editorInfo.textContent = plural(list.items.length, 'item')
    + (other ? `. Picker ${other.index + 1} uses this list too, so it changes as well.` : '');
}

/** Saves the editor's text into the list (one item per line). */
function commitEditor(p) {
  clearTimeout(p.editTimer);
  if (!p.editing) return;
  const list = listFor(p.index);
  const items = store.parseItems(p.editorItems.value);
  if (!sameItems(items, list.items)) {
    list.items = items;
    list.picked = list.picked.filter((x) => items.includes(x));
    save();
    syncAll();
  }
  updateEditorInfoFor(p);
}

/** Brings one picker panel up to date with the saved state. */
function syncPicker(p) {
  const cfg = state.pickers[p.index];
  const list = listFor(p.index);

  fillListSelect(p.listSelect, list.id);
  const def = getStyle(cfg.style);
  p.styleSelect.value = def.id;

  // Create (or swap) the picker style
  if (p.styleId !== def.id) {
    if (p.instance) p.instance.destroy();
    p.stage.replaceChildren();
    p.instance = def.create(p.stage, { onTick: (item) => onTick(p, item) });
    p.styleId = def.id;
    p.rendered = null;
  }

  const items = store.remainingItems(list);
  if (!p.holdRender && !sameItems(items, p.rendered)) {
    p.instance.render(items);
    p.rendered = items;
  }

  // Friendly messages for an empty list, or when everyone has had a turn
  const noItems = list.items.length === 0;
  const allPicked = !noItems && items.length === 0;
  const showEmpty = (noItems || allPicked) && !p.holdRender;
  // While editing, the editor takes the picker's place
  p.editor.hidden = !p.editing;
  p.editBtn.setAttribute('aria-pressed', String(p.editing));
  p.editBtn.textContent = p.editing ? '✓ Done' : '✎ Edit';
  p.el.classList.toggle('is-editing', p.editing);
  // In the wide teacher view the editor sits in the console, so the picker
  // stays in view and changes as you type.
  const editorCovers = p.editing && !consoleLayout();
  p.empty.hidden = !showEmpty || editorCovers;
  p.stage.hidden = showEmpty || editorCovers;
  if (noItems) {
    p.emptyMsg.textContent = 'This list is empty. Add some names, teams or tasks to start spinning.';
    p.emptyBtn.textContent = 'Add items';
  } else if (allPicked) {
    p.emptyMsg.textContent = 'Everyone has had a turn!';
    p.emptyBtn.textContent = 'Reset list';
  }

  const takenOut = !!(list.out && list.out.length);
  p.el.classList.toggle('has-out', takenOut);
  p.count.textContent = list.removePicked || takenOut
    ? `${items.length} of ${list.items.length} left`
    : plural(list.items.length, 'item');
  p.resetBtn.hidden = !((list.removePicked && list.picked.length) || takenOut) || allPicked;
  p.hint.textContent = (!showEmpty && p.instance.hint) || '';
  p.hint.hidden = !p.hint.textContent || p.editing;
  // Blush teacher view: list name, count and the names, with an Edit link
  p.summaryName.textContent = list.name;
  p.summaryCount.textContent = list.removePicked || takenOut
    ? `(${items.length} of ${list.items.length} left)`
    : `(${list.items.length})`;
  p.summaryItems.textContent = list.items.length ? list.items.join(', ') : 'No items yet.';
  p.summaryEdit.textContent = p.editing ? 'Done' : 'Edit';
  p.summaryEdit.setAttribute('aria-label', p.editing ? `Done editing ${list.name}` : `Edit ${list.name}`);
  p.spinBtn.textContent = def.verb;   // Spin / Roll / Pick / Draw
  p.spinBtn.disabled = busy || showEmpty;
}

function fillListSelect(select, selectedId) {
  select.replaceChildren(...state.lists.map((l) => new Option(l.name, l.id)));
  select.value = selectedId;
}

/** Updates everything on screen. */
function syncAll() {
  const two = state.pickerCount === 2;
  document.body.classList.toggle('two-pickers', two);
  pickers[1].el.hidden = !two;
  $('#both-bar').hidden = !two;
  $('#open-rules').hidden = !two;
  updateRulesNote();
  for (const b of document.querySelectorAll('[data-count]')) {
    b.setAttribute('aria-pressed', String(Number(b.dataset.count) === state.pickerCount));
  }
  pickers.forEach(syncPicker);
  const first = listFor(0);
  $('#present-info').textContent = two ? '' : `${first.name} · ${$('.count', pickers[0].el).textContent}`;
  updatePair();
  renderHistory();
  for (const b of document.querySelectorAll('.topbar button, .picker select, .edit-btn')) b.disabled = busy;
  $('#spin-both').disabled = busy;
  $('#fullscreen-btn').disabled = false;   // fine to change mid-spin
  $('#rules-note').disabled = busy;
}

const BLANK = '—';   // shown when a rule leaves picker 2 blank
const resultText = (r) => (!r ? '–' : r.blank ? BLANK : r.item);

function updatePair() {
  $('#pair-a').textContent = resultText(pickers[0].lastResult);
  $('#pair-b').textContent = resultText(pickers[1].lastResult);
}

/** The rules for the two lists currently on screen. */
function activeRules() {
  return rules.rulesForPair(state.rules, listFor(0).id, listFor(1).id);
}

/** "2 rules on" under Spin both, so it's clear when rules are shaping picks. */
function updateRulesNote() {
  const n = state.pickerCount === 2 ? activeRules().length : 0;
  const note = $('#rules-note');
  note.hidden = n === 0;
  note.textContent = `⚙ ${plural(n, 'rule')} on`;
}

function resetList(list) {
  list.picked = [];
  list.out = [];
  save();
  pickers.forEach((p) => { p.holdRender = false; });
  syncAll();
}

/* ════════════════════════════════════════════════════════════════════
 * Spinning
 * ════════════════════════════════════════════════════════════════════ */

function pickDuration() {
  const s = state.spin;
  if (!s.random) return s.seconds * 1000;
  const lo = Math.min(s.min, s.max);
  const hi = Math.max(s.min, s.max);
  return (lo + randomFloat() * (hi - lo)) * 1000;
}

/** Called by a style as each item passes the pointer (null = no name yet, e.g. cards shuffling). */
function onTick(p, item) {
  if (!busy) return;
  p.value.textContent = item == null ? '…' : item;
  sound.tick();
}

/**
 * Spins the given pickers (by index) together and shows the combined result.
 * spin([0]) spins picker 1, spin([0, 1]) is "Spin both".
 */
let lastSpin = [0];
async function spin(indices) {
  if (busy || resultOpen()) return;
  lastSpin = indices;
  sound.unlock();   // must happen during the tap / key press

  const active = indices.map((i) => pickers[i]).filter((p) => !p.el.hidden);
  // Spinning closes any open editor (its changes are saved first)
  active.forEach((p) => {
    if (p.editing) {
      commitEditor(p);
      p.editing = false;
    }
    p.holdRender = false;
    syncPicker(p);
  });
  const ready = active.filter((p) => p.rendered && p.rendered.length);
  if (!ready.length) return;

  // 1. Decide every result fairly BEFORE anything moves.
  //    If both pickers share a list that removes picked items, they get
  //    two different items.
  //    Picker 1 is decided first; then any rule for picker 1's result
  //    limits what picker 2 can be (or leaves it blank).
  const taken = new Map();
  const plans = [];
  for (const p of ready) {
    const list = listFor(p.index);
    let choices = p.rendered.map((_, i) => i);

    let rule = null;
    if (p.index === 1 && state.pickerCount === 2) {
      // Picker 1's result: from this spin, or its last result if spinning picker 2 alone
      const first = plans.find((pl) => pl.p.index === 0);
      const last = pickers[0].lastResult;
      const fromItem = first ? first.item
        : (last && !last.blank && last.listId === listFor(0).id ? last.item : null);
      if (fromItem != null) rule = rules.findRule(state.rules, listFor(0).id, list.id, fromItem);
      const allowed = rules.allowedIndices(rule, p.rendered);
      if (allowed) choices = allowed;
    }
    if (!choices.length) {
      plans.push({ p, list, idx: null, item: null, blank: true, rule });
      continue;
    }

    const used = taken.get(list.id);
    if (list.removePicked && used) {
      const rest = choices.filter((i) => !used.has(i));
      if (rest.length) choices = rest;
    }
    const idx = choices[randomInt(choices.length)];
    if (list.removePicked) taken.set(list.id, (used || new Set()).add(idx));
    plans.push({ p, list, idx, item: p.rendered[idx], blank: false, rule });
  }
  const moving = plans.filter((pl) => !pl.blank);   // a blank picker doesn't spin

  // 2. Animate. Spinning together uses one shared duration so they stop together.
  busy = true;
  document.body.classList.add('is-spinning');
  syncAll();
  for (const { p } of moving) {
    p.result.setAttribute('aria-live', 'off');   // don't read out every passing name
    p.result.classList.add('is-ticking');
  }

  // Reduced motion (a device setting): a short spin, straight to the result.
  const duration = reduceMotion.matches ? Math.min(600, pickDuration()) : pickDuration();
  if (moving.length) await Promise.all(moving.map(({ p, idx }) => p.instance.spin(idx, duration)));

  // 3. Record the results
  for (const { p, list, item, blank } of plans) {
    p.lastResult = { list: list.name, listId: list.id, item, blank };
    p.result.classList.remove('is-ticking');
    p.result.setAttribute('aria-live', 'polite');
    p.value.textContent = blank ? `${BLANK} (no pick)` : item;
    if (list.removePicked && !blank) {
      list.picked.push(item);
      p.holdRender = true;    // removed from the wheel when the result is closed
    }
  }
  save();
  addHistory(plans.map(({ list, item, blank }) => ({ list: list.name, item: blank ? BLANK : item })));

  busy = false;
  document.body.classList.remove('is-spinning');
  syncAll();
  sound.ding();
  showResult(plans);
}

/** Space bar spins everything on screen (both pickers in 2-picker mode). */
function spinAll() {
  spin(state.pickerCount === 2 ? [0, 1] : [0]);
}

/* ════════════════════════════════════════════════════════════════════
 * Result display
 * ════════════════════════════════════════════════════════════════════ */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const overlay = $('#result-overlay');
const resultOpen = () => !overlay.hidden;
let focusBeforeResult = null;

let removable = [];
function showResult(plans) {
  const body = $('#result-body');
  body.replaceChildren();
  body.classList.toggle('is-pair', plans.length > 1);
  plans.forEach(({ list, item, blank }, k) => {
    if (k > 0) {
      const arrow = document.createElement('div');
      arrow.className = 'result-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      body.appendChild(arrow);
    }
    const box = document.createElement('div');
    box.className = 'result-item';
    const from = document.createElement('span');
    from.className = 'result-list';
    from.textContent = list.name;
    const value = document.createElement('span');
    value.className = 'result-big';
    if (blank) {
      value.textContent = BLANK;
      const why = document.createElement('span');
      why.className = 'result-why';
      why.textContent = 'No pick (set by a rule)';
      box.append(from, value, why);
    } else {
      if (item.length > 40) value.classList.add('is-very-long');
      else if (item.length > 16) value.classList.add('is-long');
      value.textContent = item;
      box.append(from, value);
    }
    body.appendChild(box);
  });

  // "Remove & spin again": only when it would change something and leaves
  // at least one item. Lists that already remove picked names don't need it.
  removable = plans.filter(({ list, blank }) => !blank && !list.removePicked && store.remainingItems(list).length > 1);
  $('#result-remove').hidden = !removable.length;

  focusBeforeResult = document.activeElement;
  overlay.hidden = false;
  const card = $('.result-card', overlay);
  card.classList.remove('pop');
  void card.offsetWidth;            // restart the animation
  card.classList.add('pop');
  if (state.celebrate) confettiBurst();
  $('#result-close').focus();
}

function closeResult() {
  if (!resultOpen()) return;
  overlay.hidden = true;
  pickers.forEach((p) => { p.holdRender = false; });
  syncAll();
  if (focusBeforeResult && document.contains(focusBeforeResult)) focusBeforeResult.focus();
}

$('#result-close').addEventListener('click', closeResult);
$('#result-again').addEventListener('click', () => { closeResult(); spin(lastSpin); });
$('#result-remove').addEventListener('click', () => {
  for (const { list, item } of removable) list.out = [...(list.out || []), item];
  save();
  closeResult();
  spin(lastSpin);
});
overlay.addEventListener('click', (e) => { if (e.target === overlay) closeResult(); });

/* ════════════════════════════════════════════════════════════════════
 * History (this session only)
 * ════════════════════════════════════════════════════════════════════ */

function addHistory(parts) {
  history.unshift({ t: Date.now(), parts });
  history = history.slice(0, store.MAX_HISTORY);
  store.saveHistory(history);
}

function renderHistory() {
  $('#last-pick').textContent = history.length ? history[0].parts.map((x) => x.item).join(' → ') : '–';
  const ol = $('#history-list');
  ol.replaceChildren(...history.map((h) => {
    const li = document.createElement('li');
    const time = document.createElement('time');
    const d = new Date(h.t);
    time.dateTime = d.toISOString();
    time.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const text = document.createElement('span');
    text.textContent = h.parts.map((x) => x.item).join('  →  ');
    text.title = h.parts.map((x) => `${x.list}: ${x.item}`).join('\n');
    li.append(time, text);
    return li;
  }));
  $('#history-empty').hidden = history.length > 0;
  $('#clear-history').hidden = history.length === 0;
}

$('#clear-history').addEventListener('click', () => {
  history = [];
  store.saveHistory(history);
  renderHistory();
});

/* ════════════════════════════════════════════════════════════════════
 * Top bar
 * ════════════════════════════════════════════════════════════════════ */

for (const b of document.querySelectorAll('[data-count]')) {
  b.addEventListener('click', () => {
    state.pickerCount = Number(b.dataset.count);
    save();
    syncAll();
  });
}
$('#spin-both').addEventListener('click', () => spin([0, 1]));

/* ════════════════════════════════════════════════════════════════════
 * Lists editor
 * ════════════════════════════════════════════════════════════════════ */

const listsDialog = $('#lists-dialog');
const editSelect = $('#edit-list-select');
const nameInput = $('#list-name');
const itemsInput = $('#list-items');
let editingId = null;
let itemsTimer = 0;

const editing = () => getList(editingId) || state.lists[0];

function openLists(listId) {
  editingId = listId || listFor(0).id;
  fillEditor();
  listsDialog.showModal();
}

function fillEditor() {
  const list = editing();
  editingId = list.id;
  fillListSelect(editSelect, list.id);
  nameInput.value = list.name;
  itemsInput.value = list.items.join('\n');
  $('#list-remove').checked = list.removePicked;
  $('#list-delete').disabled = state.lists.length <= 1;
  updateEditorInfo();
}

function updateEditorInfo() {
  const list = editing();
  $('#list-count').textContent = plural(list.items.length, 'item');
  const picked = list.removePicked ? list.items.length - store.remainingItems(list).length : 0;
  $('#list-picked-info').textContent = list.removePicked
    ? `${picked} picked so far, ${list.items.length - picked} left`
    : '';
  $('#list-reset-row').hidden = !list.removePicked;
}

function commitItems() {
  clearTimeout(itemsTimer);
  const list = editing();
  const items = store.parseItems(itemsInput.value);
  if (sameItems(items, list.items)) return;
  list.items = items;
  list.picked = list.picked.filter((x) => items.includes(x));
  save();
  updateEditorInfo();
  syncAll();
}

$('#open-lists').addEventListener('click', () => openLists());
editSelect.addEventListener('change', () => {
  commitItems();
  editingId = editSelect.value;
  fillEditor();
});
nameInput.addEventListener('input', () => {
  editing().name = nameInput.value.trim() || 'Untitled list';
  save();
  fillListSelect(editSelect, editingId);
  syncAll();
});
itemsInput.addEventListener('input', () => {
  clearTimeout(itemsTimer);
  itemsTimer = setTimeout(commitItems, 400);
});
itemsInput.addEventListener('blur', commitItems);

$('#list-new').addEventListener('click', () => {
  commitItems();
  const list = store.makeList('New list');
  state.lists.push(list);
  editingId = list.id;
  save();
  fillEditor();
  syncAll();
  nameInput.select();
  nameInput.focus();
});
$('#list-dup').addEventListener('click', () => {
  commitItems();
  const src = editing();
  const copy = store.makeList(`${src.name} (copy)`, src.items.slice());
  copy.removePicked = src.removePicked;
  state.lists.push(copy);
  editingId = copy.id;
  save();
  fillEditor();
  syncAll();
});
$('#list-delete').addEventListener('click', () => {
  const list = editing();
  if (state.lists.length <= 1) return;
  if (!confirm(`Delete the list "${list.name}"? This can't be undone.`)) return;
  state.lists = state.lists.filter((l) => l !== list);
  state.rules = state.rules.filter((r) => r.fromList !== list.id && r.toList !== list.id);
  for (const cfg of state.pickers) if (cfg.listId === list.id) cfg.listId = state.lists[0].id;
  editingId = state.lists[0].id;
  save();
  fillEditor();
  syncAll();
});
$('#list-remove').addEventListener('change', (e) => {
  const list = editing();
  list.removePicked = e.target.checked;
  list.picked = [];
  save();
  updateEditorInfo();
  syncAll();
});
$('#list-reset').addEventListener('click', () => {
  resetList(editing());
  updateEditorInfo();
});
listsDialog.addEventListener('close', () => {
  commitItems();
  for (const p of pickers) if (p.editing) fillEditorFor(p);   // the list may have changed
  syncAll();
});

/* ════════════════════════════════════════════════════════════════════
 * Rules: when picker 1 lands on X, picker 2 must be / can't be / is blank
 * ════════════════════════════════════════════════════════════════════ */

const rulesDialog = $('#rules-dialog');
const ruleForm = $('#rule-form');
let editingRuleWhen = null;   // the item being edited, or null for a new rule

const unique = (arr) => [...new Set(arr)];
const ruleMode = () => (ruleForm.querySelector('input[name="rule-mode"]:checked') || {}).value;

function openRules() {
  closeRuleForm();
  renderRules();
  rulesDialog.showModal();
}

function renderRules() {
  const a = listFor(0);
  const b = listFor(1);
  $('#rules-intro').textContent =
    `Picker 1 (${a.name}) decides what picker 2 (${b.name}) can land on. `
    + 'These rules belong to this pair of lists.';
  const list = $('#rule-list');
  const mine = activeRules();
  list.replaceChildren(...mine.map((r) => {
    const li = document.createElement('li');
    li.className = 'rule';
    const text = document.createElement('p');
    text.className = 'rule-text';
    const when = document.createElement('strong');
    when.textContent = r.when;
    text.append('If picker 1 is ', when, `, picker 2 ${rules.describeOutcome(r)}`);
    li.appendChild(text);
    // Flag rules that point at items no longer in the lists
    const missing = [];
    if (!a.items.includes(r.when)) missing.push(`"${r.when}" isn't in ${a.name}`);
    for (const it of r.items) if (!b.items.includes(it)) missing.push(`"${it}" isn't in ${b.name}`);
    if (missing.length) {
      const warn = document.createElement('p');
      warn.className = 'rule-warn';
      warn.textContent = `⚠ ${missing.join('; ')}.`;
      li.appendChild(warn);
    }
    const row = document.createElement('div');
    row.className = 'row';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn btn-small';
    edit.textContent = 'Edit';
    edit.addEventListener('click', () => openRuleForm(r.when));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn btn-small btn-danger';
    del.textContent = 'Delete';
    del.addEventListener('click', () => {
      state.rules = state.rules.filter((x) => x !== r);
      save();
      renderRules();
      syncAll();
    });
    row.append(edit, del);
    li.appendChild(row);
    return li;
  }));
  $('#rules-empty').hidden = mine.length > 0;
  $('#rule-add').hidden = !ruleForm.hidden;
}

function openRuleForm(when) {
  const a = listFor(0);
  const b = listFor(1);
  if (!a.items.length || !b.items.length) {
    alert('Both pickers need some items before you can add a rule.');
    return;
  }
  editingRuleWhen = when || null;

  // "When picker 1 lands on": every item, plus a stale one being edited
  const options = unique(when && !a.items.includes(when) ? [when, ...a.items] : a.items);
  const sel = $('#rule-when');
  sel.replaceChildren(...options.map((it) => {
    const has = rules.findRule(state.rules, a.id, b.id, it);
    return new Option(has && it !== when ? `${it} (has a rule)` : it, it);
  }));
  // A new rule starts on the first item that doesn't have a rule yet
  sel.value = when || options.find((it) => !rules.findRule(state.rules, a.id, b.id, it)) || options[0];
  loadRuleIntoForm(sel.value);

  ruleForm.hidden = false;
  $('#rule-add').hidden = true;
  $('#rule-error').hidden = true;
  sel.focus();
}

/** Fills the form from the rule for this item (or defaults for a new one). */
function loadRuleIntoForm(when) {
  const a = listFor(0);
  const b = listFor(1);
  const r = rules.findRule(state.rules, a.id, b.id, when);
  // Picking an item that already has a rule edits that rule
  $('#rule-form-title').textContent = r ? 'Edit rule' : 'New rule';
  const mode = r ? r.mode : 'only';
  for (const radio of ruleForm.querySelectorAll('input[name="rule-mode"]')) radio.checked = radio.value === mode;
  const ticked = new Set(r ? r.items : []);
  const box = $('#rule-items');
  box.replaceChildren(...unique([...b.items, ...ticked]).map((it) => {
    const label = document.createElement('label');
    label.className = 'check';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = it;
    cb.checked = ticked.has(it);
    const span = document.createElement('span');
    span.textContent = it;
    label.append(cb, span);
    return label;
  }));
  updateRuleItemsBox();
}

function updateRuleItemsBox() {
  $('#rule-items-box').hidden = ruleMode() === 'blank';
}

function closeRuleForm() {
  ruleForm.hidden = true;
  editingRuleWhen = null;
  $('#rule-add').hidden = false;
}

$('#open-rules').addEventListener('click', openRules);
$('#rules-note').addEventListener('click', openRules);
$('#rule-add').addEventListener('click', () => openRuleForm(null));
$('#rule-cancel').addEventListener('click', () => { closeRuleForm(); renderRules(); });
$('#rule-when').addEventListener('change', (e) => loadRuleIntoForm(e.target.value));
for (const radio of ruleForm.querySelectorAll('input[name="rule-mode"]')) {
  radio.addEventListener('change', updateRuleItemsBox);
}
ruleForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const a = listFor(0);
  const b = listFor(1);
  const when = $('#rule-when').value;
  const mode = ruleMode();
  const items = [...$('#rule-items').querySelectorAll('input:checked')].map((cb) => cb.value);
  if (mode !== 'blank' && !items.length) {
    const err = $('#rule-error');
    err.textContent = 'Tick at least one picker 2 item, or choose "is blank".';
    err.hidden = false;
    return;
  }
  // One rule per item: replace the old one (and the one being edited, if renamed)
  state.rules = state.rules.filter((r) => !(r.fromList === a.id && r.toList === b.id
    && (r.when === when || r.when === editingRuleWhen)));
  state.rules.push({
    id: store.uid(), fromList: a.id, toList: b.id, when, mode,
    items: mode === 'blank' ? [] : items
  });
  save();
  closeRuleForm();
  renderRules();
  syncAll();
});

/* ════════════════════════════════════════════════════════════════════
 * Settings
 * ════════════════════════════════════════════════════════════════════ */

const settingsDialog = $('#settings-dialog');

/** Rounds to a tenth of a second and keeps it within 1 to 10 s. */
const tidySeconds = (v) =>
  Math.min(store.MAX_SECONDS, Math.max(store.MIN_SECONDS, Math.round(v * 10) / 10));
const showSeconds = (v) => String(Math.round(v * 10) / 10);

// Each spin time has a slider (the main control, in half-second steps) and a
// number box for an exact time to a tenth of a second.
const TIME_KEYS = ['seconds', 'min', 'max'];

function fillSettings() {
  const s = state.spin;
  for (const key of TIME_KEYS) {
    $(`#spin-${key}`).value = s[key];   // the slider shows the nearest half second
    const num = $(`#spin-${key}-num`);
    if (document.activeElement !== num) num.value = showSeconds(s[key]);   // don't fight typing
  }
  $('#spin-random').checked = s.random;
  $('#random-range').hidden = !s.random;
  $('#spin-seconds').disabled = s.random;
  $('#spin-seconds-num').disabled = s.random;
  for (const b of document.querySelectorAll('[data-seconds]')) {
    b.disabled = s.random;
    b.setAttribute('aria-pressed', String(Number(b.dataset.seconds) === s.seconds));
  }
  $('#opt-celebrate').checked = state.celebrate;
  $('#opt-sound').checked = state.sound;
  for (const b of document.querySelectorAll('button[data-theme]')) {
    b.setAttribute('aria-pressed', String(b.dataset.theme === state.theme));
  }
  for (const b of document.querySelectorAll('button[data-skin]')) {
    b.setAttribute('aria-pressed', String(b.dataset.skin === state.skin));
  }
}

/** Sets one spin time, keeping shortest <= longest by nudging the other one. */
function setTime(key, value) {
  const v = tidySeconds(value);
  const s = state.spin;
  s[key] = v;
  if (key === 'min' && s.max < v) s.max = v;
  if (key === 'max' && s.min > v) s.min = v;
  save();
  fillSettings();
}

function openSettings() {
  fillSettings();
  account.open();
  settingsDialog.showModal();
}
$('#open-settings').addEventListener('click', openSettings);
$('#open-account').addEventListener('click', () => {
  openSettings();
  $('#account-box').scrollIntoView({ block: 'nearest' });
});
for (const key of TIME_KEYS) {
  const slider = $(`#spin-${key}`);
  const num = $(`#spin-${key}-num`);
  slider.addEventListener('input', () => setTime(key, Number(slider.value)));
  // While typing: use the number as soon as it's a valid time.
  num.addEventListener('input', () => {
    const v = parseFloat(num.value.replace(',', '.'));
    if (Number.isFinite(v) && v >= store.MIN_SECONDS && v <= store.MAX_SECONDS) setTime(key, v);
  });
  // When done (Enter, tap away): tidy it up, or put back the last good value.
  num.addEventListener('change', () => {
    const v = parseFloat(num.value.replace(',', '.'));
    if (Number.isFinite(v)) setTime(key, v);
    num.value = showSeconds(state.spin[key]);
  });
  num.addEventListener('blur', () => { num.value = showSeconds(state.spin[key]); });
  num.addEventListener('keydown', (e) => { if (e.key === 'Enter') num.blur(); });
}
for (const b of document.querySelectorAll('[data-seconds]')) {
  b.addEventListener('click', () => setTime('seconds', Number(b.dataset.seconds)));
}
$('#spin-random').addEventListener('change', (e) => {
  state.spin.random = e.target.checked;
  save();
  fillSettings();
});
$('#opt-celebrate').addEventListener('change', (e) => {
  state.celebrate = e.target.checked;
  save();
});
/* Blush footer: a sound switch (same setting as in Settings) */
const soundSwitch = $('#sound-switch');
function syncSoundSwitch() {
  soundSwitch.setAttribute('aria-checked', String(state.sound));
  $('.switch-state', soundSwitch).textContent = state.sound ? 'On' : 'Off';
}
soundSwitch.addEventListener('click', () => {
  state.sound = !state.sound;
  save();
  sound.setEnabled(state.sound);
  sound.unlock();
  if (state.sound) sound.ding();
  $('#opt-sound').checked = state.sound;
  syncSoundSwitch();
});
syncSoundSwitch();

$('#opt-sound').addEventListener('change', (e) => {
  state.sound = e.target.checked;
  sound.setEnabled(state.sound);
  sound.unlock();
  sound.ding();   // play a sample so you know it works
  save();
  syncSoundSwitch();
});
for (const b of document.querySelectorAll('button[data-theme]')) {
  b.addEventListener('click', () => {
    state.theme = b.dataset.theme;
    save();
    applyTheme();
    fillSettings();
  });
}

for (const b of document.querySelectorAll('button[data-skin]')) {
  b.addEventListener('click', () => {
    state.skin = b.dataset.skin;
    state.skinChosen = true;
    save();
    applyTheme();
    loadSkinFont();
    fillSettings();
  });
}

/** Swaps in lists and rules from a backup file or the account. */
function replaceData(data) {
  pickers.forEach(closeEditorQuietly);
  Object.assign(state, data);
  pickers.forEach((p) => { p.lastResult = null; p.holdRender = false; });
  save();
  syncAll();
}

/* ── Backup and restore (Settings) ── */
const backupStatus = $('#backup-status');
$('#backup-save').addEventListener('click', () => {
  const data = JSON.stringify(store.makeBackup(state), null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `spin-matrix-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  backupStatus.textContent = `Saved ${plural(state.lists.length, 'list')} to a backup file (check your Downloads or Files).`;
});
$('#backup-load').addEventListener('click', () => $('#backup-file').click());
$('#backup-file').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';   // so the same file can be picked again
  if (!file) return;
  let backup = null;
  try { backup = store.readBackup(JSON.parse(await file.text())); } catch (err) { backup = null; }
  if (!backup) {
    backupStatus.textContent = "That file isn't a Spin Matrix backup. Nothing was changed.";
    return;
  }
  const ok = window.confirm(`Restore ${plural(backup.lists.length, 'list')} and ${plural(backup.rules.length, 'rule')} from this backup?\n\nThis replaces the lists and rules on this device.`);
  if (!ok) {
    backupStatus.textContent = 'Restore cancelled. Nothing was changed.';
    return;
  }
  replaceData(backup);
  backupStatus.textContent = `Restored ${plural(backup.lists.length, 'list')} and ${plural(backup.rules.length, 'rule')}.`;
});

/** The wheel and roller draw text themselves, so redraw once the look's font has loaded. */
function loadSkinFont() {
  if (document.fonts && document.fonts.load) {
    document.fonts.load('800 24px "Fraunces Soft"').then(redrawPickers).catch(() => {});
  }
}

/** Re-draws every picker (after the look changes or the font loads). */
function redrawPickers() {
  for (const p of pickers) p.rendered = null;
  syncAll();
}

function applyTheme() {
  const root = document.documentElement;
  const skinChanged = root.dataset.skin !== state.skin;
  root.dataset.skin = state.skin;
  setSkin(state.skin);
  if (skinChanged && pickers[0].instance) redrawPickers();
  if (state.theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = state.theme;
  const dark = state.theme === 'dark'
    || (state.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const bar = { blush: ['#1E0815', '#EFD9E9'], graphite: ['#171717', '#F7F3EB'], signature: ['#1C081B', '#F0DDBB'], clay: ['#2A1D1A', '#FBEFE3'], sporty: ['#0B1120', '#EEF2F7'] }[state.skin];
  $('meta[name="theme-color"]').content = dark ? bar[0] : bar[1];
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// Close buttons inside dialogs, and closing by tapping the dark backdrop.
for (const dlg of [listsDialog, settingsDialog, rulesDialog]) {
  $('[data-close]', dlg).addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
}

/* ════════════════════════════════════════════════════════════════════
 * Lesson view and teacher view
 *   Lesson view: just the picker and its button, for the class to see.
 *   Teacher view: every control. Switching keeps lists, results and history.
 * ════════════════════════════════════════════════════════════════════ */

const viewBtn = $('#view-toggle');
function setView(view) {
  state.view = view;
  save();
  applyView();
}
function applyView() {
  const teacher = state.view === 'teacher';
  if (!teacher) pickers.forEach(closeEditorQuietly);
  document.documentElement.dataset.view = state.view;
  // The second word hides on small phones (css .vb-more); the full name stays for screen readers
  viewBtn.innerHTML = teacher ? 'Lesson <span class="vb-more">view</span>' : 'Teacher <span class="vb-more">controls</span>';
  viewBtn.setAttribute('aria-label', teacher ? 'Lesson view' : 'Teacher controls');
  viewBtn.setAttribute('aria-pressed', String(teacher));
  syncAll();
}
function closeEditorQuietly(p) {
  if (!p.editing) return;
  commitEditor(p);
  p.editing = false;
}
viewBtn.addEventListener('click', () => setView(state.view === 'teacher' ? 'present' : 'teacher'));
wideQuery.addEventListener('change', () => syncAll());

// Full screen where the browser allows it (not on iPhone; the lesson view
// works without it).
const fsBtn = $('#fullscreen-btn');
const docEl = document.documentElement;
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
if (docEl.requestFullscreen || docEl.webkitRequestFullscreen) {
  fsBtn.hidden = false;
  fsBtn.addEventListener('click', () => {
    if (fsElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else {
      const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
      Promise.resolve(req.call(docEl)).catch(() => {});
    }
  });
  const updateFs = () => {
    const on = !!fsElement();
    fsBtn.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
    fsBtn.title = on ? 'Leave full screen' : 'Full screen';
    fsBtn.setAttribute('aria-pressed', String(on));
  };
  document.addEventListener('fullscreenchange', updateFs);
  document.addEventListener('webkitfullscreenchange', updateFs);
}

/* ════════════════════════════════════════════════════════════════════
 * Keyboard: space spins (or closes the result), Escape closes the result
 * ════════════════════════════════════════════════════════════════════ */

// Is the teacher moving around with the keyboard (Tab / arrows) or tapping?
let navByKeys = false;
document.addEventListener('pointerdown', () => { navByKeys = false; }, true);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Tab' || e.key.startsWith('Arrow')) navByKeys = true;
}, true);

document.addEventListener('keydown', (e) => {
  if (listsDialog.open || settingsDialog.open || rulesDialog.open) return;
  const t = e.target;
  const tag = t.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return;
  if (e.key === ' ' || e.code === 'Space') {
    // A button reached with the keyboard (Tab) keeps its own space bar action.
    // After a tap or click, space still spins.
    const ownButton = tag === 'BUTTON' && navByKeys && !t.matches('.spin-btn, #spin-both, #result-close, #result-again, #result-remove');
    if (ownButton && !resultOpen()) return;
    e.preventDefault();
    if (e.repeat) return;
    if (resultOpen()) closeResult();
    else spinAll();
  } else if (e.key === 'Escape' && resultOpen()) {
    closeResult();
  }
});

/* ════════════════════════════════════════════════════════════════════
 * Start up
 * ════════════════════════════════════════════════════════════════════ */

sound.setEnabled(state.sound);
$('#app-version').textContent = `Spin Matrix version ${APP_VERSION}`;
applyTheme();
applyView();
loadSkinFont();

account = initAccount({
  getData: () => store.syncData(state),
  applyData: (data) => replaceData(store.fromAccount(state, data)),
  isBusy: () => busy || resultOpen() || pickers.some((p) => p.editing) || listsDialog.open || rulesDialog.open,
  isStarter: () => store.isStarter(state),
  onUser: (signedIn, needsChoice) => {
    $('#open-account').textContent = needsChoice ? 'Choose lists' : signedIn ? 'Account' : 'Sign in';
    $('#open-account').classList.toggle('is-cta', !signedIn || !!needsChoice);
  }
});

// The phone's Back button: one step back through whatever is open.
const startView = state.view;
initBack([
  { isOpen: () => state.view !== startView, close: () => $('#view-toggle').click() },
  ...pickers.map((p) => ({ isOpen: () => p.editing, close: () => closeEditor(p) })),
  ...[...document.querySelectorAll('dialog')].map((d) => ({ isOpen: () => d.open, close: () => d.close() })),
  { isOpen: () => busy || resultOpen(), close: () => { if (resultOpen()) closeResult(); } }
]);

/*
 * Offline support and updates. The service worker (sw.js) loads fresh files
 * when online. When a new version is deployed, the new worker takes over
 * and the page reloads once to use it, but never in the middle of a spin
 * or while a result or editor is open.
 */
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloadPending = false;
  const reloadWhenIdle = () => {
    const editing = pickers.some((p) => p.editing)
      || listsDialog.open || settingsDialog.open || rulesDialog.open;
    if (busy || resultOpen() || editing) {
      setTimeout(reloadWhenIdle, 2000);
      return;
    }
    location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloadPending) return;   // first install: nothing to refresh
    reloadPending = true;
    reloadWhenIdle();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    // Home-screen apps can stay open for days: check for updates when reopened.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
}
