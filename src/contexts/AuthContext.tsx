import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured, testConnection } from '../lib/firebase';
import {
  loadMyProfile,
  updateProfileDisplayName,
  type CloudSyncStatus,
  type CloudUserProfile,
} from '../services/cloudSync';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  firebaseAvailable: boolean;
  cloudStatus: CloudSyncStatus;
  profile: CloudUserProfile | null;
  authBusy: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: (force?: boolean) => Promise<void>;
  saveDisplayName: (name: string) => Promise<boolean>;
  setCloudStatus: (status: CloudSyncStatus) => void;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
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
        setUser(nextUser);
        setAuthReady(true);
        if (!nextUser) {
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

  const signInWithGoogle = useCallback(async () => {
    if (!auth) {
      setAuthError('Cloud sign-in is not configured on this deployment yet. Guest play works normally.');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setAuthError('Could not sign in with Google. Guest play still works normally.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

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
        authReady,
        firebaseAvailable,
        cloudStatus,
        profile,
        authBusy,
        authError,
        signInWithGoogle,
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
