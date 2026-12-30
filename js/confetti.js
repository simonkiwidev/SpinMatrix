/*
 * A short confetti burst for the result. Skipped when the device asks for
 * reduced motion. Uses mixed shapes, so it doesn't rely on colour.
 */

const COLOURS = ['#FACC15', '#1E3A8A', '#F97316', '#F8FAFC', '#22D3EE', '#A3E635'];
// Blush: coral, wine and cream (small and restrained)
const BLUSH = ['#D64737', '#491533', '#FFF2DB', '#BD362B', '#F5E7EF'];
// Graphite: yellow, graphite, ivory and warm rim tones (no blue)
const GRAPHITE = ['#FFDC00', '#292929', '#FFF2D9', '#C8AB7C', '#FFFDF8', '#7A7A7A'];

export function confettiBurst() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = (canvas.width = window.innerWidth * dpr);
  const H = (canvas.height = window.innerHeight * dpr);
  const g = canvas.getContext('2d');
  const r = Math.random;
  const skin = document.documentElement.dataset.skin;
  const colours = skin === 'graphite' ? GRAPHITE : skin === 'blush' ? BLUSH : COLOURS;

  const parts = Array.from({ length: skin === 'blush' ? 70 : 160 }, () => ({
    x: W / 2 + (r() - 0.5) * W * 0.3,
    y: H * 0.45,
    vx: (r() - 0.5) * W * 0.03,
    vy: -(r() * H * 0.028 + H * 0.008),
    a: r() * Math.PI * 2,
    va: (r() - 0.5) * 0.35,
    s: (6 + r() * 8) * dpr,
    shape: Math.floor(r() * 3),
    c: colours[Math.floor(r() * colours.length)]
  }));

  const DURATION = 1900;
  const start = performance.now();

  function frame(now) {
    const t = (now - start) / DURATION;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = t > 0.7 ? Math.max(0, (1 - t) / 0.3) : 1;
    for (const p of parts) {
      p.vy += H * 0.0011;           // gravity
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.a += p.va;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.a);
      g.fillStyle = p.c;
      if (p.shape === 0) g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      else if (p.shape === 1) { g.beginPath(); g.arc(0, 0, p.s / 3, 0, Math.PI * 2); g.fill(); }
      else { g.beginPath(); g.moveTo(0, -p.s / 2); g.lineTo(p.s / 2, p.s / 2); g.lineTo(-p.s / 2, p.s / 2); g.fill(); }
      g.restore();
    }
    if (t < 1) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}
