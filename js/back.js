/*
 * The phone's Back button (or back swipe) goes back one screen instead of
 * leaving the app: it closes a result, a pop-up box or the list editor, or
 * returns from teacher to lesson view. Back only leaves from the first screen.
 *
 * Each open screen gets one history entry. Screens are read off the page
 * itself, so closing one with its own button stays in step too.
 */
export function initBack(screens) {
  let stack = [];      // open screens, oldest first
  let depth = 0;       // history entries we have added
  let waiting = false; // for our own history.go to arrive

  function sync() {
    const open = screens.filter((s) => s.isOpen());
    stack = stack.filter((s) => open.includes(s));
    for (const s of open) if (!stack.includes(s)) stack.push(s);
    if (waiting) return;
    while (depth < stack.length) history.pushState({ spinDepth: ++depth }, '');
    if (depth > stack.length) {
      waiting = true;
      const extra = depth - stack.length;
      depth = stack.length;
      history.go(-extra);
    }
  }

  window.addEventListener('popstate', (e) => {
    if (waiting) {
      waiting = false;
    } else {
      depth = (e.state && e.state.spinDepth) || 0;
      // Close the newest screen(s). A spin can't be closed, so it stays.
      for (const s of stack.slice(depth).reverse()) s.close();
    }
    sync();
  });

  // Entries left over from before a reload don't belong to any screen now.
  const left = (history.state && history.state.spinDepth) || 0;
  if (left) {
    waiting = true;
    history.go(-left);
  }

  new MutationObserver(sync).observe(document.documentElement, {
    subtree: true, attributes: true, attributeFilter: ['open', 'hidden', 'data-view', 'class']
  });
  sync();
}
