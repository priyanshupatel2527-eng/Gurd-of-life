import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  authFetch,
  clearOtpSessionToken,
  getOtpSessionToken,
  logOut,
} from '../lib/firebase.ts';
import type { UserProfile } from '../lib/types.ts';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  providerProfile: Record<string, unknown> | null;
  unreadNotifications: number;
  loading: boolean;
  authError: string | null;
  authModalOpen: boolean;
  signIn: () => Promise<void>;
  closeAuthModal: () => void;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  reloadVerificationStatus: () => Promise<void>;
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
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const refreshProfile = useCallback(async () => {
    const current = auth.currentUser;
    const otpToken = getOtpSessionToken();
    if (!current && !otpToken) {
      setProfile(null);
      setProviderProfile(null);
      setUnreadNotifications(0);
      return;
    }
    try {
      const res = await authFetch('/api/me');
      if (!res.ok) {
        if (res.status === 401 && !current && otpToken) {
          clearOtpSessionToken();
          setProfile(null);
          setProviderProfile(null);
          setUnreadNotifications(0);
          return;
        }
        const errData = await res.json().catch(() => ({}));
        setAuthError(
          typeof errData?.error === 'string'
            ? errData.error
            : `Unable to load your account (HTTP ${res.status}).`,
        );
        return;
      }
      const data = await res.json();
      setAuthError(null);
      setProfile(data.user ?? null);
      setProviderProfile(data.providerProfile ?? null);
      setUnreadNotifications(Number(data.unreadNotifications ?? 0));
    } catch (err) {
      console.error('Failed to sync profile:', err);
      setAuthError('Network error while loading your account. Please retry.');
    }
  }, []);

  const reloadVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setFirebaseUser(auth.currentUser);
    await refreshProfile();
  }, [refreshProfile]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user || getOtpSessionToken()) {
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
    setAuthModalOpen(true);
  }, []);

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
        authModalOpen,
        signIn,
        closeAuthModal: () => setAuthModalOpen(false),
        signOutUser,
        refreshProfile,
        reloadVerificationStatus,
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
