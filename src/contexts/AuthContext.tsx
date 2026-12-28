import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase.ts';
import type { UserProfile } from '../lib/types.ts';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  providerProfile: Record<string, unknown> | null;
  unreadNotifications: number;
  loading: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [providerProfile, setProviderProfile] = useState<Record<string, unknown> | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshProfile = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      setProfile(null);
      setProviderProfile(null);
      setUnreadNotifications(0);
      return;
    }
    try {
      const res = await authFetch('/api/me');
      if (!res.ok) return;
      const data = await res.json();
      setProfile(data.user ?? null);
      setProviderProfile(data.providerProfile ?? null);
      setUnreadNotifications(Number(data.unreadNotifications ?? 0));
    } catch (err) {
      console.error('Failed to sync profile:', err);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await refreshProfile();
      } else {
        setProfile(null);
        setProviderProfile(null);
        setUnreadNotifications(0);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshProfile]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
      await refreshProfile();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete sign-in. Please allow popups and retry.';
      setAuthError(message);
    }
  }, [refreshProfile]);

  const signOutUser = useCallback(async () => {
    await logOut();
    setProfile(null);
    setProviderProfile(null);
    setUnreadNotifications(0);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        providerProfile,
        unreadNotifications,
        loading,
        authError,
        signIn,
        signOutUser,
        refreshProfile,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
