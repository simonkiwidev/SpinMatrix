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
import {
  TAU, INK, mod, easeOut, bandColours, drawStripes, fitCanvasText, skinName
} from './shared.js';

const LONG_LIST = 40;

export function createWheel(host, { onTick } = {}) {
  const root = document.createElement('div');
  root.className = 'wheel';
  root.innerHTML = `
    <div class="wheel-disc"><canvas class="wheel-canvas" role="img"></canvas></div>
    <div class="wheel-hub" aria-hidden="true">SPIN</div>
    <svg class="wheel-pointer" viewBox="0 0 40 46" aria-hidden="true">
      <path class="ptr-tri" d="M5 5 H35 L20 41 Z" />
      <path class="ptr-arrow" d="M13 3 H27 V20 H35 L20 42 L5 20 H13 Z" />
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
    const clay = skinName === 'clay';
    const blush = skinName === 'blush';
    const sig = skinName === 'signature' || skinName === 'graphite' || blush;   // ivory hardware
    // Clay: a thick peach rim with studs. Signature: an ivory cast rim.
    // Sporty: a thin dark rim.
    const rimW = clay ? size * 0.065 : blush ? size * 0.046 : sig ? size * 0.05 : Math.max(2, size * 0.02);
    const rr = R - rimW;   // radius inside the rim
    g.translate(c, c);

    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    if (clay) {
      const grad = g.createRadialGradient(0, 0, rr, 0, 0, R);
      grad.addColorStop(0, '#E9A988');
      grad.addColorStop(0.35, '#F6CDB4');
      grad.addColorStop(1, '#EDB596');
      g.fillStyle = grad;
    } else if (blush) {
      // A rounded enamel tube: a shaded lip where it meets the face, a bright
      // crest, then warm shade on the outside.
      const grad = g.createRadialGradient(0, 0, rr, 0, 0, R);
      grad.addColorStop(0, '#C9AD8E');
      grad.addColorStop(0.12, '#EBD9BC');
      grad.addColorStop(0.42, '#FFF8EA');
      grad.addColorStop(0.7, '#FFF0D5');
      grad.addColorStop(1, '#D8C1A2');
      g.fillStyle = grad;
    } else if (sig) {
      // Rounded ivory rim: shadowed where it meets the face, bright on its
      // crest, warm at the outer edge. Rotation-symmetric, so it looks the
      // same while turning; the fixed light comes from css (.wheel-disc::after).
      const grad = g.createRadialGradient(0, 0, rr, 0, 0, R);
      grad.addColorStop(0, '#B99A6A');
      grad.addColorStop(0.14, '#E9D4AE');
      grad.addColorStop(0.5, '#FFF6E4');
      grad.addColorStop(0.82, '#F6E4C2');
      grad.addColorStop(1, '#D3B786');
      g.fillStyle = grad;
    } else {
      g.fillStyle = INK;
    }
    g.fill();
    if (clay) {
      // Studs round the rim (they turn with the wheel, like a real one)
      const studR = rimW * 0.2;
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * TAU + TAU / 32;
        const x = Math.cos(a) * (rr + rimW / 2);
        const y = Math.sin(a) * (rr + rimW / 2);
        g.beginPath();
        g.arc(x, y, studR, 0, TAU);
        g.fillStyle = '#F9DCC8';
        g.fill();
        g.lineWidth = Math.max(1, size * 0.002);
        g.strokeStyle = '#D9926F';
        g.stroke();
      }
    }

    const n = items.length;
    if (!n) {
      g.beginPath();
      g.arc(0, 0, rr, 0, TAU);
      g.fillStyle = clay ? '#FFF6EA' : blush ? '#FFF2DB' : sig ? '#FFF2D9' : '#E2E8F0';
      g.fill();
      return;
    }

    // Segments: segment i runs clockwise from the top, starting at i * seg.
    const seg = TAU / n;
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 + i * seg;
      const col = bandColours(i, n);
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, rr, a0, a0 + seg);
      g.closePath();
      g.fillStyle = col.bg;
      g.fill();
      if (col.striped) {
        g.save();
        g.clip();
        drawStripes(g, size, rr);
        g.restore();
      }
    }

    if (sig) {
      // No spokes: the light and dark wedges meet directly, as in the design.
      // A thin dark line where the face sinks into the rim.
      g.strokeStyle = skinName === 'graphite' ? 'rgba(41,41,41,0.45)' : blush ? 'rgba(65,21,45,0.5)' : 'rgba(53,12,50,0.45)';
      g.lineWidth = Math.max(1, size * 0.004);
      if (blush && n > 1 && n % 2 === 1) {
        // Odd count: thin dark edges round the plain bridge wedge, so it reads
        // as its own wedge without relying on colour.
        g.save();
        g.strokeStyle = 'rgba(18,18,18,0.6)';
        g.lineWidth = Math.max(1, size * 0.003);
        g.beginPath();
        for (const k of [n - 1, n]) {
          const a = -Math.PI / 2 + k * seg;
          g.moveTo(0, 0);
          g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.stroke();
        g.restore();
      }
      g.beginPath();
      g.arc(0, 0, rr, 0, TAU);
      g.stroke();
      drawLabels(size, rr, n, seg, n > 24 ? '800' : undefined);   // upright text for big lists
      return;
    }

    // Dividers between segments and round the edge (white, or peach clay spokes)
    g.strokeStyle = clay ? '#F6CDB4' : '#FFFFFF';
    g.lineCap = 'round';
    if (n > 1) {
      const w = clay ? (n > 48 ? 0.003 : 0.011) : (n > 48 ? 0.002 : 0.005);
      g.lineWidth = Math.max(1, size * w);
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + i * seg;
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.stroke();
    }
    g.lineWidth = Math.max(1, size * (clay ? 0.008 : 0.005));
    g.beginPath();
    g.arc(0, 0, rr, 0, TAU);
    g.stroke();

    drawLabels(size, rr, n, seg);
  }

  function drawLabels(size, rr, n, seg, weight) {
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
      const text = fitCanvasText(g, label, maxLen, font, 11 * dpr, weight);   // shrink, then truncate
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
