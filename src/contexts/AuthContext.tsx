import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured, testConnection } from '../lib/firebase';
import {
  loadMyProfile,
  updateProfileDisplayName,
  type CloudSyncStatus,
  type CloudUserProfile,
} from '../services/cloudSync';

interface AuthContextValue {
  /** Signed in with a confirmed email. Everyone else plays as a guest, because only confirmed accounts can save. */
  user: User | null;
  /** Signed in, but the email address is not confirmed yet. */
  unconfirmed: User | null;
  authReady: boolean;
  firebaseAvailable: boolean;
  cloudStatus: CloudSyncStatus;
  profile: CloudUserProfile | null;
  authBusy: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  createAccount: (name: string, email: string, password: string) => Promise<boolean>;
  sendConfirmation: () => Promise<boolean>;
  /** True once the address is confirmed. */
  checkConfirmation: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signOutUser: () => Promise<void>;
  refreshProfile: (force?: boolean) => Promise<void>;
  saveDisplayName: (name: string) => Promise<boolean>;
  setCloudStatus: (status: CloudSyncStatus) => void;
  clearAuthError: () => void;
}

const MESSAGES: Record<string, string> = {
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.',
  'auth/network-request-failed': 'No connection to the sign-in service. Check your internet and try again.',
  'auth/unauthorized-domain': 'Sign-in is not allowed from this web address.',
  'auth/operation-not-allowed': 'Email sign-in is not switched on yet. Please use Google for now.',
  'auth/invalid-credential': 'Wrong email or password. If you joined with Google, use the Google button.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/email-already-in-use': 'This email already has an account. Sign in instead, or use the Google button.',
  'auth/weak-password': 'Please choose a longer password.',
  'auth/password-does-not-meet-requirements': 'Please choose a longer password.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes, then try again.',
  'auth/user-disabled': 'This account has been disabled.',
};
MESSAGES['auth/wrong-password'] = MESSAGES['auth/user-not-found'] = MESSAGES['auth/invalid-credential'];

const NOT_AN_ERROR = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'];

/** The link in the email leads back to the game. */
const mailSettings = () => ({ url: window.location.origin });

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseAvailable, setFirebaseAvailable] = useState(true);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('guest');
  const [profile, setProfile] = useState<CloudUserProfile | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      setFirebaseAvailable(false);
      setCloudStatus('guest');
      return;
    }

    let active = true;
    testConnection().then((ok) => {
      if (active) setFirebaseAvailable(ok);
    });

    const unsub = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!active) return;
        const isConfirmed = nextUser?.emailVerified ?? false;
        setUser(isConfirmed ? nextUser : null);
        setUnconfirmed(isConfirmed ? null : nextUser);
        setAuthReady(true);
        if (!isConfirmed) {
          setProfile(null);
          setCloudStatus('guest');
        }
      },
      () => {
        if (!active) return;
        setAuthReady(true);
        setFirebaseAvailable(false);
        setCloudStatus('offline');
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const refreshProfile = useCallback(
    async (force = false) => {
      if (!user) {
        setProfile(null);
        setCloudStatus('guest');
        return;
      }
      const res = await loadMyProfile(user, force);
      setProfile(res.profile);
      setCloudStatus(res.status);
    },
    [user]
  );

  useEffect(() => {
    if (!authReady || !user) return;
    void refreshProfile(false);
  }, [authReady, user, refreshProfile]);

  /** Runs one account action, and says what went wrong in plain words. */
  const attempt = useCallback(async (action: (auth: Auth) => Promise<unknown>): Promise<boolean> => {
    if (!auth) {
      setAuthError('Cloud sign-in is not configured on this deployment yet. Guest play works normally.');
      return false;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await action(auth);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? 'unknown';
      if (!NOT_AN_ERROR.includes(code)) {
        setAuthError(MESSAGES[code] ?? `That did not work (${code.replace('auth/', '')}). Guest play still works normally.`);
      }
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signInWithGoogle = useCallback(() => attempt((a) => signInWithPopup(a, googleProvider)), [attempt]);

  const signInWithEmail = useCallback(
    (email: string, password: string) => attempt((a) => signInWithEmailAndPassword(a, email, password)),
    [attempt]
  );

  const createAccount = useCallback(
    (name: string, email: string, password: string) =>
      attempt(async (a) => {
        const { user: created } = await createUserWithEmailAndPassword(a, email, password);
        await updateProfile(created, { displayName: name.trim().slice(0, 40) });
        await sendEmailVerification(created, mailSettings());
      }),
    [attempt]
  );

  const sendConfirmation = useCallback(
    () => attempt(async () => unconfirmed && sendEmailVerification(unconfirmed, mailSettings())),
    [attempt, unconfirmed]
  );

  const sendPasswordReset = useCallback(
    (email: string) =>
      attempt((a) =>
        sendPasswordResetEmail(a, email, mailSettings()).catch((err: { code?: string }) => {
          if (err.code !== 'auth/user-not-found') throw err; // do not tell strangers who has an account
        })
      ),
    [attempt]
  );

  const checkConfirmation = useCallback(async () => {
    if (!unconfirmed) return false;
    try {
      await unconfirmed.reload();
      if (!unconfirmed.emailVerified) return false;
      await unconfirmed.getIdToken(true); // the old token still says "not confirmed"
    } catch {
      return false; // asked again when the player returns to this tab
    }
    if (auth?.currentUser !== unconfirmed) return false;
    setUnconfirmed(null);
    setUser(unconfirmed);
    return true;
  }, [unconfirmed]);

  // The link opens in another tab, so look again whenever the player comes back to this one.
  useEffect(() => {
    if (!unconfirmed) return;
    const check = () => void checkConfirmation();
    check();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [unconfirmed, checkConfirmation]);

  const signOutUser = useCallback(async () => {
    if (!auth) {
      setProfile(null);
      setCloudStatus('guest');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setProfile(null);
      setCloudStatus('guest');
    } catch {
      setAuthError('Could not sign out right now.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const saveDisplayName = useCallback(
    async (name: string) => {
      if (!user) return false;
      const res = await updateProfileDisplayName(user, name);
      setCloudStatus(res.status);
      if (res.status === 'synced') {
        await refreshProfile(true);
        return true;
      }
      setAuthError(res.message ?? 'Could not update handle.');
      return false;
    },
    [user, refreshProfile]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        unconfirmed,
        authReady,
        firebaseAvailable,
        cloudStatus,
        profile,
        authBusy,
        authError,
        signInWithGoogle,
        signInWithEmail,
        createAccount,
        sendConfirmation,
        checkConfirmation,
        sendPasswordReset,
        signOutUser,
        refreshProfile,
        saveDisplayName,
        setCloudStatus,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
