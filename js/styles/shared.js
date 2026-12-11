/*
 * Helpers shared by the picker styles: colours, fonts and text fitting.
 *
 * Colours: neighbouring bands alternate LIGHT (dark text) and DARK (white
 * text), so neighbours always differ strongly in brightness, not just hue.
 * That keeps them distinguishable for colour-blind users.
 */

export const TAU = Math.PI * 2;
export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const INK = '#0F172A';
export const LIGHT = ['#FACC15', '#F1F5F9', '#FDBA74', '#7DD3FC', '#BEF264'];
export const DARK = ['#1E3A8A', '#334155', '#6D28D9', '#065F46', '#9A3412'];

export const mod = (a, n) => ((a % n) + n) % n;
/** Ease-out (quartic): fast start, long gentle slow-down for suspense. */
export const easeOut = (t) => 1 - Math.pow(1 - t, 4);

/**
 * Colours for band i of n when the bands loop round (wheel segments, reel
 * rows). With an odd count the last band would sit between two light ones,
 * so it gets a mid tone plus stripes instead.
 */
export function bandColours(i, n) {
  if (n > 1 && n % 2 === 1 && i === n - 1) return { bg: '#64748B', fg: '#FFFFFF', striped: true };
  return i % 2 === 0
    ? { bg: LIGHT[(i / 2) % LIGHT.length], fg: INK }
    : { bg: DARK[((i - 1) / 2) % DARK.length], fg: '#FFFFFF' };
}

/** Diagonal stripes over the current clip area (used for the odd band). */
export function drawStripes(g, size, extent) {
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = size * 0.012;
  g.beginPath();
  const step = size * 0.04;
  for (let k = -2 * extent; k < 2 * extent; k += step) {
    g.moveTo(k - extent, -extent);
    g.lineTo(k + extent, extent);
  }
  g.stroke();
}

/** Shortens text with an ellipsis so it fits in maxWidth. */
export function truncate(g, text, maxWidth) {
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (g.measureText(text.slice(0, mid).trimEnd() + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + '…';
}

/**
 * Sets g.font so `text` fits in maxWidth: tries `size`, shrinks down to
 * `minSize`, then truncates. Returns the text to draw.
 */
export function fitCanvasText(g, text, maxWidth, size, minSize, weight = 700) {
  let f = size;
  g.font = `${weight} ${f}px ${FONT}`;
  let w = g.measureText(text).width;
  if (w > maxWidth) {
    // small margin: text width isn't perfectly proportional to font size
    f = Math.max(Math.min(minSize, size), f * (maxWidth / w) * 0.96);
    g.font = `${weight} ${f}px ${FONT}`;
    w = g.measureText(text).width;
  }
  return w > maxWidth ? truncate(g, text, maxWidth) : text;
}

/**
 * Shrinks an HTML element's font until its text fits inside the element
 * (used for card faces and the lucky dip box). Long names wrap first.
 */
export function fitElementText(el, maxPx, minPx = 14) {
  let size = maxPx;
  el.style.fontSize = `${size}px`;
  while (size > minPx && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
    size = Math.max(minPx, size * 0.9);
    el.style.fontSize = `${size}px`;
  }
}

/**
 * Keeps a canvas sharp at any size: sets its pixel size from its CSS size
 * and calls onResize(dpr) when that changes. Returns a disconnect function.
 */
export function autoSizeCanvas(box, canvas, onResize) {
  const resize = () => {
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
      onResize(dpr);
    }
  };
  const ro = new ResizeObserver(resize);
  ro.observe(box);
  resize();
  return { resize, disconnect: () => ro.disconnect() };
}
