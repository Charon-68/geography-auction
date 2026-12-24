import { useSyncExternalStore } from 'react';

/** Chrome's own event; TypeScript does not know it. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
const DECLINED_KEY = 'meridian_install_declined';
const listeners = new Set<() => void>();
let offer: InstallPromptEvent | null = null;

const setOffer = (next: InstallPromptEvent | null) => {
  offer = next;
  listeners.forEach((tell) => tell());
};

/** Call before the first render: the browser makes its offer early, and only once. */
export function watchInstall(): void {
  if (!/Android/i.test(navigator.userAgent)) return; // only there can an installed site appear in other apps' Share menu
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    if (localStorage.getItem(DECLINED_KEY) === null) setOffer(event as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => setOffer(null));
}

export async function answerInstall(isWanted: boolean): Promise<void> {
  const event = offer;
  setOffer(null); // an offer works once
  if (isWanted) await event?.prompt().catch(() => {});
  else localStorage.setItem(DECLINED_KEY, 'yes');
}

/** True while Meridian can be installed and the player has not said no. */
export const useInstallOffer = () =>
  useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => offer !== null
  );
