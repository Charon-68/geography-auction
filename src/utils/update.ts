/*
 * A new build, once it is in the browser, replaces the one on screen by itself: on the start screen, where a reload
 * costs nobody anything. The worker (src/sw.js) agrees only if no other tab is open.
 */
let registration: ServiceWorkerRegistration | undefined;
let isCalm = false;

function takeOver(): void {
  // Without a controller this is the first visit, and the page is the newest already.
  if (isCalm && navigator.serviceWorker.controller) registration?.waiting?.postMessage('take-over');
}

export async function watchUpdates(): Promise<void> {
  const before = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (before && isCalm) window.location.reload();
  });
  registration = await navigator.serviceWorker.register('/sw.js');
  takeOver();
  registration.addEventListener('updatefound', () => {
    const next = registration?.installing;
    next?.addEventListener('statechange', () => next.state === 'installed' && takeOver());
  });
}

/** Whether the player is on the start screen, with nothing to lose. */
export function setCalm(calm: boolean): void {
  isCalm = calm;
  if (calm) takeOver();
}
