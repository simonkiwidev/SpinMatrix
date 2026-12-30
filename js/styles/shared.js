/*
 * Helpers shared by the picker styles: colours, fonts and text fitting.
 *
 * Colours: neighbouring bands alternate LIGHT (dark text) and DARK (white
 * text), so neighbours always differ strongly in brightness, not just hue.
 * That keeps them distinguishable for colour-blind users.
 */

export const TAU = Math.PI * 2;
export const INK = '#0F172A';

/*
 * Looks ("skins"). The app calls setSkin() and then re-renders the pickers.
 * Each skin keeps the light/dark alternation, so neighbours always differ
 * strongly in brightness whatever the colours.
 */
const SKINS = {
  sporty: {
    font: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    weight: 700,
    light: ['#FACC15', '#F1F5F9', '#FDBA74', '#7DD3FC', '#BEF264'],
    dark: ['#1E3A8A', '#334155', '#6D28D9', '#065F46', '#9A3412'],
    lightText: INK,
    darkText: '#FFFFFF',
    mid: '#64748B'
  },
  // Signature (plum): exactly two wedge colours, very light and very dark
  // (15:1 apart), plus a mid "bridge" wedge with black text when the count is odd.
  signature: {
    font: '"Archivo", "Arial Narrow", Arial, Helvetica, sans-serif',
    weight: 'italic 800',
    light: ['#FFF2D9'],
    dark: ['#350E32'],
    lightText: '#350C32',
    darkText: '#FFF2D9',
    mid: '#8B7783',
    midText: '#121212'
  },
  // Blush (default): cream and berry wedges in a chunky soft serif; with an
  // odd count, one mid "bridge" wedge with black text (plain, no stripes).
  blush: {
    font: '"Fraunces Soft", Georgia, "Times New Roman", serif',
    weight: '800',
    light: ['#FFF2DB'],
    dark: ['#41152D'],
    lightText: '#321128',
    darkText: '#FFF2DB',
    mid: '#8F7788',
    midText: '#121212',
    plainMid: true
  },
  // Graphite: the Signature wheel with graphite in place of plum.
  graphite: {
    font: '"Archivo", "Arial Narrow", Arial, Helvetica, sans-serif',
    weight: 'italic 800',
    light: ['#FFF2D9'],
    dark: ['#292929'],
    lightText: '#292929',
    darkText: '#FFF2D9',
    mid: '#858585',
    midText: '#121212'
  },
  clay: {
    font: '"Fredoka", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    weight: 600,
    // butter, cream, apricot, blush, pistachio  /  coral, plum, teal, cocoa, rust
    light: ['#F7D27A', '#FFF6EA', '#F9C49A', '#F7CFC8', '#DCE8B4'],
    dark: ['#B9432D', '#5B2C57', '#2C6266', '#6E3A2A', '#8E3B5C'],
    lightText: '#3B2420',
    darkText: '#FFFFFF',
    mid: '#9C6B5A'
  }
};
let skin = SKINS.blush;
export let skinName = 'blush';
export function setSkin(name) {
  skinName = SKINS[name] ? name : 'blush';
  skin = SKINS[skinName];
}
export const currentSkin = () => skin;

export const mod = (a, n) => ((a % n) + n) % n;
/** Ease-out (quartic): fast start, long gentle slow-down for suspense. */
export const easeOut = (t) => 1 - Math.pow(1 - t, 4);

/**
 * Colours for band i of n when the bands loop round (wheel segments, reel
 * rows). With an odd count the last band would sit between two light ones,
 * so it gets a mid tone plus stripes instead.
 */
export function bandColours(i, n) {
  if (n > 1 && n % 2 === 1 && i === n - 1) return { bg: skin.mid, fg: skin.midText || skin.darkText, striped: !skin.plainMid };
  return i % 2 === 0
    ? { bg: skin.light[(i / 2) % skin.light.length], fg: skin.lightText }
    : { bg: skin.dark[((i - 1) / 2) % skin.dark.length], fg: skin.darkText };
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
export function fitCanvasText(g, text, maxWidth, size, minSize, weight = skin.weight) {
  const FONT = skin.font;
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
