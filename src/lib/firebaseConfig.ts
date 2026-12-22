/*
 * What the app needs to know about Firebase before loading it. The SDK is larger than the game, so `firebase.ts` (sign-in)
 * and `firestore.ts` (saved matches) are only ever reached with import(), after the first screen.
 */
const env = import.meta.env;
const apiKey = (env.VITE_FIREBASE_API_KEY || '').trim();
const authDomain = (env.VITE_FIREBASE_AUTH_DOMAIN || '').trim();
const projectId = (env.VITE_FIREBASE_PROJECT_ID || '').trim();
const storageBucket = (env.VITE_FIREBASE_STORAGE_BUCKET || '').trim();
const messagingSenderId = (env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim();
const appId = (env.VITE_FIREBASE_APP_ID || '').trim();
const rawDatabaseId = (env.VITE_FIREBASE_DATABASE_ID || '').trim();
export const databaseId = rawDatabaseId && rawDatabaseId !== '(default)' ? rawDatabaseId : '';

export const isFirebaseConfigured = Boolean(apiKey && authDomain && projectId && appId);

export const firebaseOptions = {
  apiKey,
  authDomain,
  projectId,
  ...(storageBucket ? { storageBucket } : {}),
  ...(messagingSenderId ? { messagingSenderId } : {}),
  appId,
};

export function isQuotaExceededError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  const lower = msg.toLowerCase();
  return (
    lower.includes('quota exceeded') ||
    lower.includes('resource-exhausted') ||
    lower.includes('free daily')
  );
}

export function isOfflineError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  const lower = msg.toLowerCase();
  return (
    lower.includes('client is offline') ||
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('unavailable')
  );
}

export const FIREBASE_USAGE_URL = projectId
  ? `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/firestore/usage`
  : 'https://console.firebase.google.com/';
