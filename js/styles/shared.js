/*
 * Helpers shared by the picker styles: colours, fonts and text fitting.
 *
 * Colours: neighbouring bands alternate LIGHT (dark text) and DARK (white
 * text), so neighbours always differ strongly in brightness, not just hue.
 * That keeps them distinguishable for colour-blind users.
 */

export const TAU = Math.PI * 2;

/*
 * Looks ("skins"). The app calls setSkin() and then re-renders the pickers.
 * Each skin keeps the light/dark alternation, so neighbours always differ
 * strongly in brightness whatever the colours.
 */
const FONT = '"Fraunces Soft", Georgia, "Times New Roman", serif';
const SKINS = {
  // Every look has the same font and shapes; only these colours differ.
  sporty: {
    font: FONT, weight: '800',
    light: ['#FACC15', '#F8FAFC', '#FB923C', '#A3E635', '#7DD3FC'],
    dark: ['#1E3A8A', '#0F172A', '#6D28D9', '#14532D', '#7F1D1D'],
    lightText: '#0F172A', darkText: '#FFFFFF', mid: '#64748B', midText: '#FFFFFF',
    rim: ['#020617', '#0F172A', '#24304A', '#0F172A', '#020617'], empty: '#FFFFFF', edge: 'rgba(15,23,42,0.6)',
    roller: { housing: '#1E293B', housingDark: '#0F172A', empty: '#FFFFFF', divider: '#0F172A', frame: '#FACC15', frameEdge: '#0F172A', arrow: '#FACC15', shade: '15,23,42' },
    confetti: ['#FACC15', '#1E3A8A', '#F97316', '#F8FAFC', '#22D3EE', '#A3E635']
  },
  blush: {
    font: FONT, weight: '800',
    light: ['#FFF2DB'],
    dark: ['#41152D'],
    lightText: '#321128', darkText: '#FFF2DB', mid: '#8F7788', midText: '#121212',
    rim: ['#C9AD8E', '#EBD9BC', '#FFF8EA', '#FFF0D5', '#D8C1A2'], empty: '#FFF2DB', edge: 'rgba(65,21,45,0.5)',
    roller: { housing: '#4E1838', housingDark: '#2F0D21', empty: '#FFF2DB', divider: '#2F0D21', frame: '#FFF0D5', frameEdge: '#C9AD8E', arrow: '#D64737', shade: '47,13,33' },
    confetti: ['#D64737', '#491533', '#FFF2DB', '#BD362B', '#F5E7EF']
  },
  graphite: {
    font: FONT, weight: '800',
    light: ['#FFF2D9'],
    dark: ['#292929'],
    lightText: '#292929', darkText: '#FFF2D9', mid: '#858585', midText: '#121212',
    rim: ['#C8AB7C', '#E9D4AE', '#FFF8EA', '#FFF0D3', '#D3B786'], empty: '#FFF2D9', edge: 'rgba(41,41,41,0.45)',
    roller: { housing: '#3A3A3A', housingDark: '#1F1F1F', empty: '#FFF2D9', divider: '#1F1F1F', frame: '#FFDC00', frameEdge: '#292929', arrow: '#FFDC00', shade: '41,41,41' },
    confetti: ['#FFDC00', '#292929', '#FFF2D9', '#C8AB7C', '#7A7A7A']
  },
  signature: {
    font: FONT, weight: '800',
    light: ['#FFF2D9'],
    dark: ['#350E32'],
    lightText: '#350C32', darkText: '#FFF2D9', mid: '#8B7783', midText: '#121212',
    rim: ['#C8AB7C', '#E9D4AE', '#FFF8EA', '#FFF0D3', '#D3B786'], empty: '#FFF2D9', edge: 'rgba(53,12,50,0.45)',
    roller: { housing: '#4A1847', housingDark: '#2B0B2B', empty: '#FFF2D9', divider: '#2B0B2B', frame: '#FFDC00', frameEdge: '#2B0B2B', arrow: '#FFDC00', shade: '43,11,43' },
    confetti: ['#FFDC00', '#350E32', '#FFF2D9', '#C8AB7C', '#8B7783']
  },
  clay: {
    font: FONT, weight: '800',
    light: ['#F7D27A', '#FFF6EA', '#F9C49A', '#F7CFC8', '#DCE8B4'],
    dark: ['#B9432D', '#5B2C57', '#2C6266', '#6E3A2A', '#8E3B5C'],
    lightText: '#3B2420', darkText: '#FFFFFF', mid: '#9C6B5A', midText: '#FFFFFF',
    rim: ['#D9926F', '#EDB596', '#FBE0CE', '#F6CDB4', '#E9A988'], empty: '#FFF6EA', edge: 'rgba(110,58,42,0.5)',
    roller: { housing: '#C9573F', housingDark: '#8E3A27', empty: '#FFF6EA', divider: '#8E3A27', frame: '#F7C948', frameEdge: '#B97A1C', arrow: '#F7C948', shade: '217,101,74' },
    confetti: ['#B9432D', '#F7D27A', '#FFF6EA', '#2C6266', '#5B2C57']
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
  if (n > 1 && n % 2 === 1 && i === n - 1) return { bg: skin.mid, fg: skin.midText, striped: false };   // plain, so its name stays easy to read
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
  let f = size;
  g.font = `${weight} ${f}px ${skin.font}`;
  let w = g.measureText(text).width;
  if (w > maxWidth) {
    // small margin: text width isn't perfectly proportional to font size
    f = Math.max(Math.min(minSize, size), f * (maxWidth / w) * 0.96);
    g.font = `${weight} ${f}px ${skin.font}`;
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
