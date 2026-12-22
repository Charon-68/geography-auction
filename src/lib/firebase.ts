import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { firebaseOptions } from './firebaseConfig';

// Load this file with import(), and only when `isFirebaseConfigured`.
export const app = initializeApp(firebaseOptions);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const watchUser = (...listeners: [Parameters<typeof onAuthStateChanged>[1], () => void]) =>
  onAuthStateChanged(auth, ...listeners);
export const signInWithGoogle = () => signInWithPopup(auth, googleProvider);
export const signOutOfGoogle = () => signOut(auth);
