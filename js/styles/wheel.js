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
 * Accessibility: neighbouring segments alternate light and dark, with white
 * divider lines, and every segment has a text label, so nothing depends on
 * telling colours apart. With an odd number of items the last segment would
 * sit between two light ones, so it gets a mid tone plus stripes.
 */
import { randomFloat } from '../random.js';

const TAU = Math.PI * 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const LIGHT = ['#FACC15', '#F1F5F9', '#FDBA74', '#7DD3FC', '#BEF264'];
const DARK = ['#1E3A8A', '#334155', '#6D28D9', '#065F46', '#9A3412'];
const INK = '#0F172A';
const LONG_LIST = 40;

const mod = (a, n) => ((a % n) + n) % n;
// Ease-out (quartic): fast start, long gentle slow-down for suspense.
const ease = (t) => 1 - Math.pow(1 - t, 4);

function segmentColours(i, n) {
  if (n > 1 && n % 2 === 1 && i === n - 1) return { bg: '#64748B', fg: '#FFFFFF', striped: true };
  return i % 2 === 0
    ? { bg: LIGHT[(i / 2) % LIGHT.length], fg: INK }
    : { bg: DARK[((i - 1) / 2) % DARK.length], fg: '#FFFFFF' };
}

/** Shortens text with an ellipsis so it fits in maxWidth. */
function truncate(g, text, maxWidth) {
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (g.measureText(text.slice(0, mid).trimEnd() + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + '…';
}

export function createWheel(host, { onTick } = {}) {
  const root = document.createElement('div');
  root.className = 'wheel';
  root.innerHTML = `
    <div class="wheel-disc"><canvas class="wheel-canvas" role="img"></canvas></div>
    <div class="wheel-hub" aria-hidden="true">SPIN</div>
    <svg class="wheel-pointer" viewBox="0 0 40 46" aria-hidden="true">
      <path d="M5 5 H35 L20 41 Z" />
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
      ? 'Long list: names are small. The Roller (coming soon) suits long lists.'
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
    const rr = R - Math.max(2, size * 0.02);   // radius inside the dark rim
    g.translate(c, c);

    // Dark outer rim
    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    g.fillStyle = INK;
    g.fill();

    const n = items.length;
    if (!n) {
      g.beginPath();
      g.arc(0, 0, rr, 0, TAU);
      g.fillStyle = '#E2E8F0';
      g.fill();
      return;
    }

    // Segments: segment i runs clockwise from the top, starting at i * seg.
    const seg = TAU / n;
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 + i * seg;
      const col = segmentColours(i, n);
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, rr, a0, a0 + seg);
      g.closePath();
      g.fillStyle = col.bg;
      g.fill();
      if (col.striped) {
        g.save();
        g.clip();
        g.strokeStyle = 'rgba(255,255,255,0.28)';
        g.lineWidth = size * 0.012;
        g.beginPath();
        const step = size * 0.04;
        for (let k = -2 * rr; k < 2 * rr; k += step) {
          g.moveTo(k - rr, -rr);
          g.lineTo(k + rr, rr);
        }
        g.stroke();
        g.restore();
      }
    }

    // White dividers between segments and round the edge
    g.strokeStyle = '#FFFFFF';
    if (n > 1) {
      g.lineWidth = Math.max(1, size * (n > 48 ? 0.002 : 0.005));
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + i * seg;
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.stroke();
    }
    g.lineWidth = Math.max(1, size * 0.005);
    g.beginPath();
    g.arc(0, 0, rr, 0, TAU);
    g.stroke();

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
    const minFont = Math.min(font, 11 * dpr);

    g.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      const label = items[i];
      const col = segmentColours(i, n);
      g.save();
      let f = font;
      g.font = `700 ${f}px ${FONT}`;
      let w = g.measureText(label).width;
      if (w > maxLen) {                       // shrink long names to fit...
        f = Math.max(minFont, f * (maxLen / w) * 0.96);   // small margin: text width isn't perfectly linear
        g.font = `700 ${f}px ${FONT}`;
        w = g.measureText(label).width;
      }
      const text = w > maxLen ? truncate(g, label, maxLen) : label;   // ...then truncate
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
      const turns = Math.max(2, Math.round(1.5 + (durationMs / 1000) * 1.4));
      const end = start + turns * TAU + delta;
      const t0 = performance.now();
      let last = indexAt(start);
      root.classList.add('is-spinning');

      const frame = (now) => {
        const t = Math.min(1, (now - t0) / durationMs);
        rot = start + (end - start) * ease(t);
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
