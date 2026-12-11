/*
 * Cards picker style: face-down cards shuffle around, then one card moves
 * to the middle, grows and flips over to show the result.
 *
 * Follows the shared picker style interface (see wheel.js):
 *   render(items), spin(index, durationMs) → Promise<item>, hint, destroy()
 *
 * The cards are a "lucky draw": up to 9 are shown whatever the list length,
 * and the flipped card always shows items[index], which the app chose
 * fairly before the shuffle started. Which card flips is just for show.
 */

const MAX_CARDS = 9;

/** Grid shape for a number of cards: [columns, rows] */
function gridFor(count) {
  if (count <= 3) return [count, 1];
  if (count === 4) return [2, 2];
  if (count <= 6) return [3, 2];
  return [3, 3];
}

/** Size class for the text on the face, so long names still fit */
function lengthClass(text) {
  if (text.length <= 6) return 'len-s';
  if (text.length <= 12) return 'len-m';
  if (text.length <= 24) return 'len-l';
  return 'len-xl';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createCards(host, { onTick } = {}) {
  const root = document.createElement('div');
  root.className = 'cards';
  root.setAttribute('role', 'img');
  host.appendChild(root);

  let items = [];
  let cards = [];        // { el, face }
  let slots = [];        // slot position (index) for each card
  let runId = 0;         // cancels an old spin if a new one starts

  function cardMarkup() {
    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = `
      <div class="card-inner">
        <div class="card-back" aria-hidden="true"><span>?</span></div>
        <div class="card-face"><span class="card-text"></span></div>
      </div>`;
    return { el, face: el.querySelector('.card-text') };
  }

  /** Puts every card face-down in its grid slot. */
  function layout(animate) {
    const [cols, rows] = gridFor(cards.length);
    // The container is square, so % of width and % of height are the same length.
    const cellW = 100 / cols;
    const cellH = 100 / rows;
    const cardW = Math.min(cellW * 0.84, cellH * 0.86 * 0.7);
    const cardH = cardW / 0.7;
    root.classList.toggle('no-anim', !animate);
    cards.forEach((c, i) => {
      const s = slots[i];
      const cx = (s % cols + 0.5) * cellW;
      const cy = (Math.floor(s / cols) + 0.5) * cellH;
      Object.assign(c.el.style, {
        left: `${cx - cardW / 2}%`,
        top: `${cy - cardH / 2}%`,
        width: `${cardW}%`,
        height: `${cardH}%`
      });
    });
  }

  function reset() {
    root.classList.remove('is-revealing');
    for (const c of cards) c.el.classList.remove('is-chosen', 'is-flipped');
    slots = cards.map((_, i) => i);
    layout(false);
    void root.offsetWidth;   // apply the instant reset before any animation
  }

  function render(next) {
    runId++;
    items = next.slice();
    const count = Math.max(1, Math.min(MAX_CARDS, items.length));
    if (count !== cards.length) {
      root.replaceChildren();
      cards = Array.from({ length: count }, cardMarkup);
      for (const c of cards) root.appendChild(c.el);
    }
    root.setAttribute('aria-label', items.length
      ? `${count} face-down card${count === 1 ? '' : 's'} for ${items.length} item${items.length === 1 ? '' : 's'}`
      : 'No cards');
    reset();
  }

  async function spin(index, durationMs) {
    const id = ++runId;
    if (!items.length) return null;
    reset();

    // Timings: shuffle first, then lift and flip one card.
    const reveal = Math.min(1500, durationMs * 0.45);
    const flipAt = reveal * 0.45;
    const shuffleEnd = durationMs - reveal;
    const t0 = performance.now();

    // Shuffle: swap card positions, quickly at first and slowing down.
    let gap = 150;
    while (performance.now() - t0 + gap < shuffleEnd) {
      root.style.setProperty('--move', `${Math.min(gap * 0.9, 320)}ms`);
      if (cards.length > 1) {
        // Random order just for show (the result is already decided)
        for (let i = slots.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [slots[i], slots[j]] = [slots[j], slots[i]];
        }
        layout(true);
      }
      if (onTick) onTick(null);
      await sleep(gap);
      if (id !== runId) return null;
      gap = Math.min(380, gap * 1.12);
    }
    const left = shuffleEnd - (performance.now() - t0);
    if (left > 0) await sleep(left);
    if (id !== runId) return null;

    // Reveal: one card comes to the middle, grows, then flips.
    const chosen = cards[Math.floor(Math.random() * cards.length)];
    const text = items[index];
    chosen.face.textContent = text;
    chosen.face.className = `card-text ${lengthClass(text)}`;
    root.style.setProperty('--move', `${Math.round(flipAt)}ms`);
    root.style.setProperty('--flip', `${Math.round(reveal - flipAt)}ms`);
    root.classList.add('is-revealing');
    chosen.el.classList.add('is-chosen');
    Object.assign(chosen.el.style, { left: '17%', top: '3%', width: '66%', height: '94%' });
    await sleep(flipAt);
    if (id !== runId) return null;
    chosen.el.classList.add('is-flipped');
    if (onTick) onTick(null);
    await sleep(reveal - flipAt);
    if (id !== runId) return null;
    return text;
  }

  function destroy() {
    runId++;
    root.remove();
  }

  return { hint: null, render, spin, destroy };
}
