import { useEffect, useRef } from 'react';

/**
 * Keeps one extra history entry on top of the page, so the browser's Back button (or a back swipe) lands here first.
 * Browsers skip entries added before the player touched the page, so the entry is added on the first click or key.
 */
const GUARD = 'meridian-guard';
let address = typeof window === 'undefined' ? '' : window.location.pathname + window.location.search;
let leaveTimer = 0;

const isArmed = () => window.history.state === GUARD;

function arm() {
  if (!isArmed() && !leaveTimer) window.history.pushState(GUARD, '', address);
}

/** Changes the address without losing the guard. */
export function setAddress(path: string) {
  address = path;
  window.history.replaceState(window.history.state, '', path);
}

/** Goes back to the page before this one. `onStuck` runs if there is none. */
export function leaveSite(onStuck: () => void) {
  window.history.go(isArmed() ? -2 : -1);
  leaveTimer = window.setTimeout(() => {
    leaveTimer = 0;
    onStuck();
  }, 1500);
}

/** `onBack` returns true to leave the guard down, so that pressing Back once more really leaves. */
export function useBackGuard(onBack: () => boolean) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  useEffect(() => {
    const onPop = () => {
      if (leaveTimer || isArmed()) return;
      window.history.replaceState(null, '', address); // the entry below may hold an older address
      if (!onBackRef.current()) arm();
    };
    const onPageHide = () => {
      window.clearTimeout(leaveTimer);
      leaveTimer = 0;
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('click', arm, true);
    window.addEventListener('keydown', arm, true);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('click', arm, true);
      window.removeEventListener('keydown', arm, true);
    };
  }, []);
}
