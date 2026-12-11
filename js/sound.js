/*
 * Optional sounds (off by default): a short tick as each item passes the
 * pointer and a ding at the end. Made with Web Audio, so there are no sound
 * files to download and it works offline.
 *
 * Browsers only allow audio after a tap or key press, so unlock() is called
 * at the start of every spin (which always comes from a tap or key).
 */

let ctx = null;
let enabled = false;
let lastTick = 0;

export function setEnabled(on) {
  enabled = !!on;
}

export function unlock() {
  if (!enabled) return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(freq, duration, type, volume, delay = 0) {
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

export function tick() {
  if (!enabled || !ctx) return;
  const now = performance.now();
  if (now - lastTick < 45) return;   // limit ticks when the wheel is very fast
  lastTick = now;
  tone(1800, 0.03, 'square', 0.04);
}

export function ding() {
  if (!enabled || !ctx) return;
  tone(880, 0.6, 'sine', 0.25);
  tone(1320, 0.8, 'sine', 0.18, 0.12);
}
