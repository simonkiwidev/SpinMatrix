/*
 * Roller picker style: a slot-machine reel that scrolls and lands on the
 * result in the middle window. Good for long lists, because each name gets
 * a full-width row instead of a thin wheel slice.
 *
 * Follows the shared picker style interface (see wheel.js):
 *   render(items), spin(index, durationMs) → Promise<item>, hint, destroy()
 *
 * Drawing: the reel is an endless loop of the items. `pos` is the reel's
 * position measured in rows; the row whose number rounds to `pos` sits in
 * the centre window. Rows alternate light/dark with divider lines, and the
 * window is marked by a thick frame and arrows, never by colour alone.
 */
import {
  mod, easeOut, bandColours, fitCanvasText, autoSizeCanvas, currentSkin
} from './shared.js';

const VISIBLE_ROWS = 5;   // odd, so one row sits exactly in the middle

export function createRoller(host, { onTick } = {}) {
  const root = document.createElement('div');
  root.className = 'roller';
  root.innerHTML = '<canvas class="roller-canvas" role="img"></canvas>';
  host.appendChild(root);

  const canvas = root.querySelector('canvas');
  const g = canvas.getContext('2d');
  let items = [];
  let pos = 0;
  let dpr = 1;
  let raf = 0;

  const sizer = autoSizeCanvas(root, canvas, (d) => { dpr = d; draw(); });

  function render(next) {
    const n = next.length;
    items = next.slice();
    pos = n ? mod(Math.round(pos), n) : 0;
    canvas.setAttribute('aria-label', n ? `Roller with ${n} item${n === 1 ? '' : 's'}` : 'Empty roller');
    sizer.resize();
    draw();
  }

  function draw() {
    const W = canvas.width;
    const H = canvas.height;
    if (!W || !H) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);

    const look = currentSkin().roller;
    // Reel housing
    const r = W * 0.05;
    const hg = g.createLinearGradient(0, 0, W, 0);
    hg.addColorStop(0, look.housingDark);
    hg.addColorStop(0.5, look.housing);
    hg.addColorStop(1, look.housingDark);
    g.fillStyle = hg;
    g.beginPath();
    if (g.roundRect) g.roundRect(0, 0, W, H, r);
    else g.rect(0, 0, W, H);           // older iPads without roundRect
    g.fill();

    const n = items.length;
    const margin = W * 0.09;            // room for the arrows either side
    const reelX = margin;
    const reelW = W - margin * 2;
    const rowH = H / VISIBLE_ROWS;
    const mid = H / 2;

    g.save();
    g.beginPath();
    g.rect(reelX, 0, reelW, H);
    g.clip();

    if (n) {
      const font = Math.min(rowH * 0.48, W * 0.09);
      const first = Math.floor(pos) - Math.ceil(VISIBLE_ROWS / 2) - 1;
      const last = Math.ceil(pos) + Math.ceil(VISIBLE_ROWS / 2) + 1;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let k = first; k <= last; k++) {
        const idx = mod(k, n);
        // Higher row numbers sit above, so the reel scrolls downwards as pos grows.
        const y = mid - (k - pos) * rowH - rowH / 2;
        const col = bandColours(idx, n);
        g.fillStyle = col.bg;
        g.fillRect(reelX, y, reelW, rowH);
        // Divider line under every row
        g.fillStyle = look.divider;
        g.fillRect(reelX, y + rowH - Math.max(1, dpr), reelW, Math.max(2, 2 * dpr));
        g.fillStyle = col.fg;
        const text = fitCanvasText(g, items[idx], reelW * 0.88, font, 12 * dpr);
        g.fillText(text, reelX + reelW / 2, y + rowH / 2);
      }
    } else {
      g.fillStyle = look.empty;
      g.fillRect(reelX, 0, reelW, H);
    }

    // Shade the top and bottom so the reel looks curved and the middle stands out
    const shade = (y0, y1) => {
      const grad = g.createLinearGradient(0, y0, 0, y1);
      grad.addColorStop(0, `rgba(${look.shade},0.75)`);
      grad.addColorStop(1, `rgba(${look.shade},0)`);
      g.fillStyle = grad;
      g.fillRect(reelX, Math.min(y0, y1), reelW, Math.abs(y1 - y0));
    };
    shade(0, rowH * 1.6);
    shade(H, H - rowH * 1.6);
    g.restore();

    // Centre window
    const lw = Math.max(3, W * 0.014);
    // A chunky frame with a darker edge
    const fx = reelX - lw;
    const fy = mid - rowH / 2 - lw * 0.4;
    const fw = reelW + lw * 2;
    const fh = rowH + lw * 0.8;
    const path = () => {
      g.beginPath();
      if (g.roundRect) g.roundRect(fx, fy, fw, fh, lw * 2.2);
      else g.rect(fx, fy, fw, fh);
    };
    path();
    g.lineWidth = lw * 3.4;
    g.strokeStyle = look.frameEdge;
    g.stroke();
    path();
    g.lineWidth = lw * 2.2;
    g.strokeStyle = look.frame;
    g.stroke();

    // Arrows pointing at the window from both sides
    const a = margin * 0.8;
    const arrow = (x, dir) => {
      g.beginPath();
      g.moveTo(x + dir * a * 0.9, mid);
      g.lineTo(x, mid - a * 0.6);
      g.lineTo(x, mid + a * 0.6);
      g.closePath();
      g.fillStyle = look.arrow;
      g.fill();
      g.lineWidth = Math.max(2, W * 0.006);
      g.strokeStyle = look.frameEdge;
      g.lineJoin = 'round';
      g.stroke();
    };
    arrow(margin * 0.08, 1);
    arrow(W - margin * 0.08, -1);
  }

  function spin(index, durationMs) {
    cancelAnimationFrame(raf);
    return new Promise((resolve) => {
      const n = items.length;
      if (!n) return resolve(null);
      const start = pos;
      // Pass at least this many rows, more for longer spins
      const minRows = 12 + (durationMs / 1000) * 9;
      // Smallest end position past start + minRows that puts items[index] in the window
      const end = index + n * Math.ceil((start + minRows - index) / n);
      const t0 = performance.now();
      let last = mod(Math.round(start), n);

      const frame = (now) => {
        const t = Math.min(1, (now - t0) / durationMs);
        pos = start + (end - start) * easeOut(t);
        draw();
        const idx = mod(Math.round(pos), n);
        if (idx !== last) {
          last = idx;
          if (onTick) onTick(items[idx]);
        }
        if (t < 1) {
          raf = requestAnimationFrame(frame);
        } else {
          pos = mod(end, n);
          draw();
          resolve(items[index]);
        }
      };
      raf = requestAnimationFrame(frame);
    });
  }

  function destroy() {
    cancelAnimationFrame(raf);
    sizer.disconnect();
    root.remove();
  }

  return { hint: null, render, spin, destroy };
}
