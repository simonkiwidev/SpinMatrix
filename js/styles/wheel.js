/*
 * Wheel picker style: a classic spinning wheel with a pointer at the top.
 *
 * ─── Picker style interface (every style follows this) ───────────────────
 *   const style = createX(host, { onTick })
 *     host            an empty element the style draws into
 *     onTick(item)    call whenever a different item passes the "pointer",
 *                     so the app can show it live and play a tick sound
 *   style.render(items)              draw these items now, without animating
 *   style.spin(index, durationMs)    animate for durationMs and land exactly on
 *                                    items[index]; returns a Promise that
 *                                    resolves with that item
 *   style.hint                       optional advice text (or null)
 *   style.destroy()                  remove everything the style added
 *
 * The app chooses `index` fairly (crypto.getRandomValues) before calling
 * spin(), so every style is equally fair and only has to animate to a known
 * answer.
 * ──────────────────────────────────────────────────────────────────────────
 *
 * Accessibility: neighbouring segments alternate light and dark, and every
 * segment has a text label, so nothing depends on telling colours apart.
 * With an odd number of items the last segment would sit between two light
 * ones, so it gets a mid tone with dark edges.
 */
import { randomFloat } from '../random.js';
import {
  TAU, mod, easeOut, bandColours, fitCanvasText, currentSkin
} from './shared.js';

const LONG_LIST = 40;

export function createWheel(host, { onTick } = {}) {
  const root = document.createElement('div');
  root.className = 'wheel';
  root.innerHTML = `
    <div class="wheel-disc"><canvas class="wheel-canvas" role="img"></canvas></div>
    <div class="wheel-hub" aria-hidden="true">SPIN</div>
    <svg class="wheel-pointer" viewBox="0 0 60 76" aria-hidden="true">
      <path d="M8 4 H52 Q58 4 56 10 L33.5 70 Q30 76 26.5 70 L4 10 Q2 4 8 4 Z" />
      <circle cx="30" cy="21" r="8" />
    </svg>`;
  host.appendChild(root);

  const canvas = root.querySelector('canvas');
  const g = canvas.getContext('2d');
  let items = [];
  let rot = 0;          // current rotation in radians, clockwise
  let dpr = 1;
  let raf = 0;

  const api = { hint: null, render, spin, destroy };

  // Keep the canvas sharp at any size (projector, iPad, phone).
  const ro = new ResizeObserver(resize);
  ro.observe(root);

  function resize() {
    const css = root.clientWidth;
    if (!css) return;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    const px = Math.round(css * dpr);
    if (canvas.width !== px) {
      canvas.width = canvas.height = px;
      draw();
    }
  }

  function render(next) {
    items = next.slice();
    api.hint = items.length > LONG_LIST
      ? 'Long list: names are small here. Try the Roller style.'
      : null;
    canvas.setAttribute('aria-label', items.length
      ? `Wheel with ${items.length} item${items.length === 1 ? '' : 's'}`
      : 'Empty wheel');
    resize();
    draw();
  }

  function draw() {
    const size = canvas.width;
    if (!size) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size, size);
    const c = size / 2;
    const R = c * 0.985;
    // One shape for every look: an enamel rim; the look only sets its colours.
    const look = currentSkin();
    const rr = R - size * 0.046;   // radius inside the rim
    g.translate(c, c);

    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    const grad = g.createRadialGradient(0, 0, rr, 0, 0, R);
    [0, 0.12, 0.42, 0.7, 1].forEach((stop, k) => grad.addColorStop(stop, look.rim[k]));
    g.fillStyle = grad;
    g.fill();

    const n = items.length;
    if (!n) {
      g.beginPath();
      g.arc(0, 0, rr, 0, TAU);
      g.fillStyle = look.empty;
      g.fill();
      return;
    }

    // Segments: segment i runs clockwise from the top, starting at i * seg.
    const seg = TAU / n;
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 + i * seg;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, rr, a0, a0 + seg);
      g.closePath();
      g.fillStyle = bandColours(i, n).bg;
      g.fill();
    }

    // A thin dark line where the face sinks into the rim.
    g.strokeStyle = look.edge;
    g.lineWidth = Math.max(1, size * 0.004);
    g.beginPath();
    g.arc(0, 0, rr, 0, TAU);
    g.stroke();
    if (n > 1 && n % 2 === 1) {
      // Odd count: thin dark edges round the plain bridge wedge, so it reads
      // as its own wedge without relying on colour.
      g.strokeStyle = 'rgba(18,18,18,0.6)';
      g.lineWidth = Math.max(1, size * 0.003);
      g.beginPath();
      for (const k of [n - 1, n]) {
        const a1 = -Math.PI / 2 + k * seg;
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a1) * rr, Math.sin(a1) * rr);
      }
      g.stroke();
    }

    drawLabels(size, rr, n, seg);
  }

  function drawLabels(size, rr, n, seg) {
    const inner = rr * 0.27;     // just outside the SPIN hub
    const outer = rr * 0.92;
    let maxLen = outer - inner;
    let font;
    if (n === 1) {
      font = size * 0.075;
      maxLen = rr * 1.5;
    } else {
      // Text height is limited by the segment's width part-way out.
      const midR = inner + (outer - inner) * 0.45;
      const chord = 2 * midR * Math.sin(Math.min(seg, Math.PI) / 2);
      font = Math.min(size * 0.06, chord * 0.62);
    }
    if (font < 6 * dpr) return;   // hundreds of items: too thin to label

    g.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      const label = items[i];
      const col = bandColours(i, n);
      g.save();
      const text = fitCanvasText(g, label, maxLen, font, 11 * dpr);   // shrink, then truncate
      g.fillStyle = col.fg;
      if (n === 1) {
        g.textAlign = 'center';
        g.fillText(text, 0, -rr * 0.55);
      } else {
        g.rotate(-Math.PI / 2 + (i + 0.5) * seg);
        g.textAlign = 'right';
        g.fillText(text, outer, 0);
      }
      g.restore();
    }
  }

  function apply() {
    canvas.style.transform = `rotate(${rot}rad)`;
  }

  /** The item under the pointer for a given rotation. */
  function indexAt(r) {
    const n = items.length;
    return Math.floor(mod(-r, TAU) / (TAU / n)) % n;
  }

  function spin(index, durationMs) {
    cancelAnimationFrame(raf);
    return new Promise((resolve) => {
      const n = items.length;
      if (!n) return resolve(null);
      const seg = TAU / n;
      // Land somewhere inside the chosen segment (not always dead centre),
      // keeping clear of the dividers so the result is never ambiguous.
      const offset = n === 1 ? randomFloat() : 0.12 + randomFloat() * 0.76;
      const target = (index + offset) * seg;         // wheel angle that must end under the pointer
      const start = rot;
      const delta = mod(-target - start, TAU);
      // under a second there's only room for one turn
      const turns = durationMs < 1000 ? 1 : Math.max(2, Math.round(1.5 + (durationMs / 1000) * 1.4));
      const end = start + turns * TAU + delta;
      const t0 = performance.now();
      let last = indexAt(start);
      root.classList.add('is-spinning');

      const frame = (now) => {
        const t = Math.min(1, (now - t0) / durationMs);
        rot = start + (end - start) * easeOut(t);
        apply();
        const idx = indexAt(rot);
        if (idx !== last) {
          last = idx;
          if (onTick) onTick(items[idx]);
        }
        if (t < 1) {
          raf = requestAnimationFrame(frame);
        } else {
          rot = mod(end, TAU);
          apply();
          root.classList.remove('is-spinning');
          resolve(items[index]);
        }
      };
      raf = requestAnimationFrame(frame);
    });
  }

  function destroy() {
    cancelAnimationFrame(raf);
    ro.disconnect();
    root.remove();
  }

  return api;
}
