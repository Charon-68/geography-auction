import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { firebaseOptions } from './firebaseConfig';

// Load this file with import(), and only when `isFirebaseConfigured`.
export const app = initializeApp(firebaseOptions);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const watchUser = (...listeners: [Parameters<typeof onAuthStateChanged>[1], () => void]) =>
  onAuthStateChanged(auth, ...listeners);
export const signInWithGoogle = () => signInWithPopup(auth, googleProvider);
export const signInWithEmail = (email: string, password: string) => signInWithEmailAndPassword(auth, email, password);
export const signOutUser = () => signOut(auth);

/** The link in the email leads back to the game. */
const mailSettings = () => ({ url: window.location.origin });
export const sendConfirmation = (user: User) => sendEmailVerification(user, mailSettings());

export async function createAccount(name: string, email: string, password: string) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(user, { displayName: name.trim().slice(0, 40) });
  await sendConfirmation(user);
}

export async function sendPasswordReset(email: string) {
  try {
    await sendPasswordResetEmail(auth, email, mailSettings());
  } catch (err) {
    if ((err as { code?: string }).code !== 'auth/user-not-found') throw err; // do not tell strangers who has an account
  }
}
