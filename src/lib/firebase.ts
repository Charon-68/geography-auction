import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import { envValue } from './envValue';

const env = import.meta.env;
const apiKey = envValue(env.VITE_FIREBASE_API_KEY);
const authDomain = envValue(env.VITE_FIREBASE_AUTH_DOMAIN);
const projectId = envValue(env.VITE_FIREBASE_PROJECT_ID);
const storageBucket = envValue(env.VITE_FIREBASE_STORAGE_BUCKET);
const messagingSenderId = envValue(env.VITE_FIREBASE_MESSAGING_SENDER_ID);
const appId = envValue(env.VITE_FIREBASE_APP_ID);
const rawDatabaseId = envValue(env.VITE_FIREBASE_DATABASE_ID);
const databaseId = rawDatabaseId && rawDatabaseId !== '(default)' ? rawDatabaseId : '';

export const isFirebaseConfigured = Boolean(apiKey && authDomain && projectId && appId);

let app: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;

if (isFirebaseConfigured) {
  app = initializeApp({
    apiKey,
    authDomain,
    projectId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
    appId,
  });
  firestoreInstance = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  authInstance = getAuth(app);
}

export const db: Firestore | null = firestoreInstance;
export const auth: Auth | null = authInstance;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const FIREBASE_PROJECT_ID = projectId;
export const FIREBASE_DATABASE_ID = databaseId || '(default)';
export const FIREBASE_USAGE_URL = projectId
  ? `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/firestore/usage`
  : 'https://console.firebase.google.com/';

let connectionCheckPromise: Promise<boolean> | null = null;

/**
 * Startup connectivity check against Firestore. Never throws or blocks guest play.
 */
export function testConnection(): Promise<boolean> {
  if (!isFirebaseConfigured || !db) return Promise.resolve(false);
  if (connectionCheckPromise) return connectionCheckPromise;
  const targetDb = db;
  connectionCheckPromise = (async () => {
    try {
      await getDocFromServer(doc(targetDb, 'test', 'connection'));
      return true;
    } catch (error) {
      if (isOfflineError(error)) {
        console.warn('Firebase appears offline; falling back to local mode.');
        return false;
      }
      // Permission-denied on the dummy sentinel doc proves the server is reachable.
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('permission') || msg.includes('insufficient')) {
        return true;
      }
      return true;
    }
  })();
  return connectionCheckPromise;
}
