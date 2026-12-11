/*
 * Spin Matrix: main app controller.
 *
 * Wires the page together: picker panels, lists editor, settings, spinning,
 * results and history. The picker styles (wheel, and later roller, cards,
 * lucky dip) live in js/styles/ and all share one interface (see wheel.js).
 */
import * as store from './store.js';
import { STYLES, getStyle } from './styles/index.js';
import { randomInt, randomFloat } from './random.js';
import * as sound from './sound.js';
import { confettiBurst } from './confetti.js';

const $ = (sel, root = document) => root.querySelector(sel);

const state = store.load();
let history = store.loadHistory();
let busy = false;            // true while a spin is running (one spin action at a time)

const save = () => store.save(state);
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
    syncPicker(p);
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
    else openEditor(p);
  });

  // Quick editor
  p.editBtn.addEventListener('click', () => (p.editing ? closeEditor(p) : openEditor(p)));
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
  p.editBtn.focus();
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
  p.empty.hidden = !showEmpty || p.editing;
  p.stage.hidden = showEmpty || p.editing;
  if (noItems) {
    p.emptyMsg.textContent = 'This list is empty. Add some names, teams or tasks to start spinning.';
    p.emptyBtn.textContent = 'Add items';
  } else if (allPicked) {
    p.emptyMsg.textContent = 'Everyone has had a turn!';
    p.emptyBtn.textContent = 'Reset list';
  }

  p.count.textContent = list.removePicked
    ? `${items.length} of ${list.items.length} left`
    : plural(list.items.length, 'item');
  p.resetBtn.hidden = !(list.removePicked && list.picked.length) || allPicked;
  p.hint.textContent = (!showEmpty && p.instance.hint) || '';
  p.hint.hidden = !p.hint.textContent || p.editing;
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
  for (const b of document.querySelectorAll('[data-count]')) {
    b.setAttribute('aria-pressed', String(Number(b.dataset.count) === state.pickerCount));
  }
  pickers.forEach(syncPicker);
  updatePair();
  renderHistory();
  for (const b of document.querySelectorAll('.topbar button, .picker select, .edit-btn')) b.disabled = busy;
  $('#spin-both').disabled = busy;
}

function updatePair() {
  $('#pair-a').textContent = pickers[0].lastResult ? pickers[0].lastResult.item : '–';
  $('#pair-b').textContent = pickers[1].lastResult ? pickers[1].lastResult.item : '–';
}

function resetList(list) {
  list.picked = [];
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
async function spin(indices) {
  if (busy || resultOpen()) return;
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
  const taken = new Map();
  const plans = ready.map((p) => {
    const list = listFor(p.index);
    let choices = p.rendered.map((_, i) => i);
    const used = taken.get(list.id);
    if (list.removePicked && used) {
      const rest = choices.filter((i) => !used.has(i));
      if (rest.length) choices = rest;
    }
    const idx = choices[randomInt(choices.length)];
    if (list.removePicked) taken.set(list.id, (used || new Set()).add(idx));
    return { p, list, idx, item: p.rendered[idx] };
  });

  // 2. Animate. Spinning together uses one shared duration so they stop together.
  busy = true;
  document.body.classList.add('is-spinning');
  syncAll();
  for (const { p } of plans) {
    p.result.setAttribute('aria-live', 'off');   // don't read out every passing name
    p.result.classList.add('is-ticking');
  }

  const duration = pickDuration();
  await Promise.all(plans.map(({ p, idx }) => p.instance.spin(idx, duration)));

  // 3. Record the results
  for (const { p, list, item } of plans) {
    p.lastResult = { list: list.name, item };
    p.result.classList.remove('is-ticking');
    p.result.setAttribute('aria-live', 'polite');
    p.value.textContent = item;
    if (list.removePicked) {
      list.picked.push(item);
      p.holdRender = true;    // removed from the wheel when the result is closed
    }
  }
  save();
  addHistory(plans.map(({ list, item }) => ({ list: list.name, item })));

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

const overlay = $('#result-overlay');
const resultOpen = () => !overlay.hidden;
let focusBeforeResult = null;

function showResult(plans) {
  const body = $('#result-body');
  body.replaceChildren();
  body.classList.toggle('is-pair', plans.length > 1);
  plans.forEach(({ list, item }, k) => {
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
    if (item.length > 40) value.classList.add('is-very-long');
    else if (item.length > 16) value.classList.add('is-long');
    value.textContent = item;
    box.append(from, value);
    body.appendChild(box);
  });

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
  for (const b of document.querySelectorAll('[data-theme]')) {
    b.setAttribute('aria-pressed', String(b.dataset.theme === state.theme));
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

$('#open-settings').addEventListener('click', () => {
  fillSettings();
  settingsDialog.showModal();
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
$('#opt-sound').addEventListener('change', (e) => {
  state.sound = e.target.checked;
  sound.setEnabled(state.sound);
  sound.unlock();
  sound.ding();   // play a sample so you know it works
  save();
});
for (const b of document.querySelectorAll('[data-theme]')) {
  b.addEventListener('click', () => {
    state.theme = b.dataset.theme;
    save();
    applyTheme();
    fillSettings();
  });
}

function applyTheme() {
  const root = document.documentElement;
  if (state.theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = state.theme;
  const dark = state.theme === 'dark'
    || (state.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name="theme-color"]').content = dark ? '#0B1120' : '#EEF2F7';
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// Close buttons inside dialogs, and closing by tapping the dark backdrop.
for (const dlg of [listsDialog, settingsDialog]) {
  $('[data-close]', dlg).addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
}

/* ════════════════════════════════════════════════════════════════════
 * Keyboard: space spins (or closes the result), Escape closes the result
 * ════════════════════════════════════════════════════════════════════ */

document.addEventListener('keydown', (e) => {
  if (listsDialog.open || settingsDialog.open) return;
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === ' ' || e.code === 'Space') {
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
applyTheme();
syncAll();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
