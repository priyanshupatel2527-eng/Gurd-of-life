import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);

export async function createAccountWithEmail(email: string, password: string, fullName: string) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  const trimmedName = fullName.trim();
  if (trimmedName) {
    await updateProfile(cred.user, { displayName: trimmedName });
    await cred.user.getIdToken(true);
  }
  await sendEmailVerification(cred.user);
  return cred;
}

export const signInWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);

export const signInWithEmailOtpToken = (customToken: string) =>
  signInWithCustomToken(auth, customToken);

export async function sendVerificationEmail() {
  if (!auth.currentUser) throw new Error('Please sign in first.');
  await sendEmailVerification(auth.currentUser);
}

export const sendPasswordReset = (email: string) => sendPasswordResetEmail(auth, email);

const OTP_SESSION_STORAGE_KEY = 'gol_email_otp_session';

export function getOtpSessionToken(): string | null {
  try {
    return window.localStorage.getItem(OTP_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setOtpSessionToken(token: string): void {
  try {
    window.localStorage.setItem(OTP_SESSION_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearOtpSessionToken(): void {
  try {
    window.localStorage.removeItem(OTP_SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export const logOut = async () => {
  clearOtpSessionToken();
  await signOut(auth);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const headers = new Headers(init.headers);
  const otpToken = getOtpSessionToken();
  if (otpToken) {
    headers.set('Authorization', `Bearer ${otpToken}`);
  } else {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
