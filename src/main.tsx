import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { CrashScreen } from './components/CrashScreen.tsx';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { adoptSeat } from './utils/hangoutSave.ts';
import { watchInstall } from './utils/install.ts';
import { countPlay, reportCrash } from './utils/notes.ts';
import { watchUpdates } from './utils/update.ts';
import './index.css';

watchInstall();
adoptSeat(); // before the address is tidied
countPlay('visit');
window.addEventListener('error', (event) => reportCrash(event.error ?? event.message));
window.addEventListener('unhandledrejection', (event) => reportCrash(event.reason));

// A deploy deletes the old build's files. A tab from before it reloads once when it needs one of them.
const RELOADED_KEY = 'meridian_reloaded_at';
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_KEY));
    if (!navigator.onLine || Date.now() - last < 60_000) return;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return; // without storage this could loop
  }
  event.preventDefault();
  window.location.reload();
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void watchUpdates().catch(() => {}); // the game works without it
  });
}

createRoot(document.getElementById('root')!).render(
  <CrashScreen>
    <AuthProvider>
      <App />
    </AuthProvider>
  </CrashScreen>
);
