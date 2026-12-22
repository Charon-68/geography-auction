import { useEffect, useRef } from 'react';
import { createPages, type BackAnswer } from '../utils/pages';

const pages = createPages(window.history);
window.history.scrollRestoration = 'manual'; // every page starts at its top
let leaveTimer = 0;

/** Stay on the site after "Leave Meridian?". */
export const stayOnSite = () => pages.stay();

/** Goes back to the page before this site. `onStuck` runs if there is none. */
export function leaveSite(onStuck: () => void) {
  pages.leave();
  leaveTimer = window.setTimeout(onStuck, 1500);
}

/** `trail` lists the addresses from the start screen to the current one. */
export function usePages(trail: string[], onBack: () => BackAnswer, onForward: (path: string) => boolean) {
  const handlers = useRef({ onBack, onForward });
  handlers.current = { onBack, onForward };

  const key = trail.join(' ');
  const shown = useRef(key);
  useEffect(() => {
    pages.show(key.split(' '));
    if (shown.current !== key) window.scrollTo({ top: 0 });
    shown.current = key;
  }, [key]);

  useEffect(() => {
    const onPop = () => pages.onPop(handlers.current.onBack, () => handlers.current.onForward(window.location.pathname));
    const onPageHide = () => window.clearTimeout(leaveTimer);
    window.addEventListener('popstate', onPop);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('click', pages.touch, true);
    window.addEventListener('keydown', pages.touch, true);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('click', pages.touch, true);
      window.removeEventListener('keydown', pages.touch, true);
    };
  }, []);
}
