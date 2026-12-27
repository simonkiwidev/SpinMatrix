/*
 * Lucky dip picker style ("name drop"): names drop into a big box one after
 * another, fast at first and slowing down until the last one stays.
 *
 * Follows the shared picker style interface (see wheel.js):
 *   render(items), spin(index, durationMs) → Promise<item>, hint, destroy()
 *
 * The names shown on the way are just for show; the final one is always
 * items[index], chosen fairly by the app before the spin starts.
 *
 * Looks: Sporty shows a striped frame with the names in a window. Clay shows
 * the 3D mystery box: it wiggles while names pop up above it, then the lid
 * opens for the winner. Both use the same markup; css/clay.css picks.
 */

/** Size class for the text, so long names still fit the box */
function lengthClass(text) {
  if (text.length <= 6) return 'len-s';
  if (text.length <= 12) return 'len-m';
  if (text.length <= 24) return 'len-l';
  return 'len-xl';
}

export function createDip(host, { onTick } = {}) {
  const root = document.createElement('div');
  root.className = 'dip';
  root.innerHTML = `
    <div class="dip-box">
      <div class="dip-label" aria-hidden="true">Lucky dip</div>
      <div class="dip-art" aria-hidden="true">
        <img class="dip-closed" src="img/box-closed.webp" alt="" draggable="false">
        <img class="dip-open" src="img/box-open.webp" alt="" draggable="false">
      </div>
      <div class="dip-window"><span class="dip-text">?</span></div>
      <p class="dip-caption" aria-hidden="true">Tap to draw!</p>
    </div>`;
  host.appendChild(root);

  const text = root.querySelector('.dip-text');
  let items = [];
  let raf = 0;

  function show(value, dropMs, final = false) {
    text.textContent = value;
    text.className = `dip-text ${lengthClass(value)}`;
    root.classList.toggle('is-final', final);
    // Restart the drop-in animation
    text.style.setProperty('--drop', `${dropMs}ms`);
    text.classList.remove('drop');
    void text.offsetWidth;
    text.classList.add('drop');
  }

  function render(next) {
    cancelAnimationFrame(raf);
    items = next.slice();
    text.textContent = '?';
    text.className = 'dip-text len-s';
    root.classList.remove('is-final', 'is-spinning');
    root.classList.add('is-idle');
    root.setAttribute('aria-label', `Lucky dip with ${items.length} item${items.length === 1 ? '' : 's'}`);
  }

  function spin(index, durationMs) {
    cancelAnimationFrame(raf);
    return new Promise((resolve) => {
      const n = items.length;
      if (!n) return resolve(null);

      // Change k (of `steps`) happens at durationMs * (k / steps)^2.2:
      // close together at the start, further apart near the end.
      const steps = Math.max(10, Math.min(80, Math.round((durationMs / 1000) * 11)));
      const at = (k) => durationMs * Math.pow(k / steps, 2.2);
      // A shuffled running order so names don't repeat too often (show only)
      let order = [];
      let lastShown = -1;
      const nextShown = () => {
        if (!order.length) {
          order = items.map((_, i) => i);
          for (let i = order.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [order[i], order[j]] = [order[j], order[i]];
          }
        }
        let i = order.pop();
        if (i === lastShown && order.length) i = order.pop();
        lastShown = i;
        return i;
      };

      root.classList.add('is-spinning');
      root.classList.remove('is-final', 'is-idle');
      const t0 = performance.now();
      let k = 0;

      const frame = (now) => {
        const elapsed = now - t0;
        while (k < steps - 1 && elapsed >= at(k + 1)) {
          k++;
          const gap = at(k + 1) - at(k);
          const shown = items[nextShown()];
          show(shown, Math.min(180, gap * 0.8));
          if (onTick) onTick(shown);
        }
        if (elapsed >= durationMs) {
          root.classList.remove('is-spinning');
          show(items[index], 260, true);
          if (onTick) onTick(items[index]);
          resolve(items[index]);
          return;
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    });
  }

  function destroy() {
    cancelAnimationFrame(raf);
    root.remove();
  }

  return { hint: null, render, spin, destroy };
}
