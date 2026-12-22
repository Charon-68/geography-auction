import crypto from 'node:crypto';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, GoogleAuthProvider, inMemoryPersistence, initializeAuth, signInWithCredential } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';

export const PROJECT_ID = 'demo-meridian'; // "demo-" projects can never reach real Firebase resources

function emulatorHost(name: 'FIREBASE_AUTH_EMULATOR_HOST' | 'FIRESTORE_EMULATOR_HOST'): string {
  const host = process.env[name];
  if (!host) throw new Error(`${name} is not set. Run the tests with "npm test".`);
  return host;
}

function clientApp() {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT_ID }, crypto.randomUUID());
  const db = getFirestore(app);
  const [host, port] = emulatorHost('FIRESTORE_EMULATOR_HOST').split(':');
  connectFirestoreEmulator(db, host, Number(port));
  return { app, db };
}

export function anonymousDb(): Firestore {
  return clientApp().db;
}

/** Signs in a new Google user in the Auth emulator, with their own Firestore client. */
export async function signInTestUser(name: string): Promise<{ uid: string; idToken: string; db: Firestore }> {
  const { app, db } = clientApp();
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, `http://${emulatorHost('FIREBASE_AUTH_EMULATOR_HOST')}`, { disableWarnings: true });
  const sub = `${name}-${crypto.randomUUID()}`;
  const { user } = await signInWithCredential(
    auth,
    GoogleAuthProvider.credential(JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true, name }))
  );
  return { uid: user.uid, idToken: await user.getIdToken(), db };
}
