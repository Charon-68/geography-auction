let reachedByTab = false;

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab') reachedByTab = true; }, true);
  window.addEventListener('pointerdown', () => { reachedByTab = false; }, true);
}

/**
 * Whether a key press is not a game shortcut: a browser shortcut such as Ctrl+P, a key meant for an open dialog, or
 * Enter and Space on a control somebody tabbed to. A button that merely kept focus after a click does not count.
 */
export function isNotShortcut(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return true;
  if (document.querySelector('[aria-modal="true"], dialog[open]')) return true;
  const target = e.target instanceof Element ? e.target : null;
  return reachedByTab && (e.key === 'Enter' || e.key === ' ') && Boolean(target?.closest('button, a[href], [role="button"], summary'));
}
