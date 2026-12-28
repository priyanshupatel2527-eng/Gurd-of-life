import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  clearOtpSessionToken,
  createAccountWithEmail,
  sendPasswordReset,
  sendVerificationEmail,
  setOtpSessionToken,
  signInWithEmail,
  signInWithGoogle,
} from '../lib/firebase.ts';
import { GuardLogo } from './Logo.tsx';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: () => Promise<void>;
  onOpenLegal?: (tab: string) => void;
}

type AuthTab = 'otp' | 'signin' | 'signup' | 'reset';

function friendlyAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err && 'code' in err ? String((err as { code?: unknown }).code) : '';
  if (code === 'auth/email-already-in-use') {
    return 'This email is already registered. Switch to Sign In instead.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password. Please check and try again.';
  }
  if (code === 'auth/weak-password') {
    return 'Please choose a password with at least 6 characters.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not yet enabled in Firebase Console. Please use Google Sign-In or enable Email/Password under Authentication → Sign-in method.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup blocked by browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  return err instanceof Error ? err.message : 'Unable to complete authentication. Please retry.';
}

export function AuthModal({ open, onClose, onAuthenticated, onOpenLegal }: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('otp');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pendingVerify, setPendingVerify] = useState(false);

  if (!open) return null;

  const resetMessages = () => {
    setError(null);
    setInfo(null);
  };

  const handleGoogle = async () => {
    resetMessages();
    setBusy(true);
    try {
      clearOtpSessionToken();
      await signInWithGoogle();
      await onAuthenticated();
      onClose();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const res = await fetch('/api/auth/email-otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Unable to send OTP email.');
        return;
      }
      setOtpSent(true);
      setOtpCode('');
      setInfo('6-digit OTP sent to your email inbox. Check Spam/Junk if not visible (valid 10 min).');
    } catch {
      setError('Network error while sending OTP email.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const res = await fetch('/api/auth/email-otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          otp: otpCode.trim(),
          fullName: fullName.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.sessionToken) {
        setError(data.error || 'Unable to verify OTP.');
        return;
      }
      setOtpSessionToken(String(data.sessionToken));
      await onAuthenticated();
      setOtpSent(false);
      setOtpCode('');
      onClose();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const cleanEmail = email.trim();
      if (tab === 'reset') {
        await sendPasswordReset(cleanEmail);
        setInfo('Password reset link sent to your email inbox. Check Spam/Junk if not visible.');
        return;
      }

      if (tab === 'signup') {
        clearOtpSessionToken();
        const cred = await createAccountWithEmail(cleanEmail, password, fullName);
        await onAuthenticated();
        setPendingVerify(!cred.user.emailVerified);
        setInfo(
          'Account created! A verification link has been sent to your email inbox. Click the link to verify your email.',
        );
        return;
      }

      clearOtpSessionToken();
      await signInWithEmail(cleanEmail, password);
      await onAuthenticated();
      onClose();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    resetMessages();
    setBusy(true);
    try {
      await sendVerificationEmail();
      setInfo('Verification email sent again. Please check your inbox and Spam folder.');
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070E1C]/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white text-[#0B1426] rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 bg-[#0B1426] text-white flex items-center justify-between gap-3">
          <GuardLogo variant="light" compact />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display font-bold text-xl text-[#0B1426]">
              {tab === 'otp'
                ? 'Sign In with Email OTP'
                : tab === 'signup'
                  ? 'Create Account'
                  : tab === 'reset'
                    ? 'Reset Password'
                    : 'Sign In to GUARD OF LIFE'}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              One secure login for Customers, Service Providers / Job Seekers, and Admin.
            </p>
          </div>

          {pendingVerify ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1.5">
                <p className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Verification email sent</span>
                </p>
                <p className="leading-relaxed">
                  Open <strong>{email}</strong> and click the Firebase verification link to confirm
                  your account. (Note: free email verification uses a link — no SMS charge.)
                </p>
              </div>
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {error}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResend}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-xs font-semibold text-[#0B1426] cursor-pointer disabled:opacity-60"
                >
                  Resend Link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingVerify(false);
                    onClose();
                  }}
                  className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#0B1426] text-white text-xs font-semibold cursor-pointer"
                >
                  Continue to App
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Google Sign-In */}
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="w-full min-h-[46px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-[#0B1426] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.6-4.8 9.6-7.3 0-.5-.1-.9-.1-1.3H12z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <div className="h-px bg-slate-200 flex-1" />
                <span>OR USE EMAIL</span>
                <div className="h-px bg-slate-200 flex-1" />
              </div>

              {/* Tab Switcher */}
              {tab !== 'reset' && (
                <div className="grid grid-cols-3 p-1 rounded-xl bg-slate-100 text-xs font-semibold gap-1">
                  {(
                    [
                      ['otp', 'Email OTP'],
                      ['signin', 'Password'],
                      ['signup', 'Sign Up'],
                    ] as const
                  ).map(([id, text]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setTab(id);
                        setOtpSent(false);
                        resetMessages();
                      }}
                      className={`min-h-[36px] rounded-lg cursor-pointer transition-colors ${
                        tab === id ? 'bg-white text-[#0B1426] shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              )}

              {tab === 'otp' ? (
                <form
                  onSubmit={otpSent ? handleVerifyOtp : handleSendOtp}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        type="email"
                        disabled={otpSent}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full min-h-[44px] pl-9 pr-3 rounded-lg border border-slate-300 text-sm disabled:bg-slate-50"
                      />
                    </div>
                  </div>

                  {!otpSent && (
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                        Full Name (optional for new users)
                      </label>
                      <input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  )}

                  {otpSent && (
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                        6-Digit OTP from Email
                      </label>
                      <input
                        required
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="w-full min-h-[48px] px-3 rounded-lg border border-slate-300 text-center text-lg font-mono tracking-[0.4em]"
                      />
                    </div>
                  )}

                  {error && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
                      {error}
                    </div>
                  )}
                  {info && (
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed">
                      {info}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[46px] rounded-xl bg-[#0B1426] hover:bg-[#13223D] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{otpSent ? 'Verify OTP & Sign In' : 'Send 6-Digit Email OTP'}</span>
                  </button>

                  {otpSent && (
                    <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setOtpSent(false);
                          setOtpCode('');
                          resetMessages();
                        }}
                        className="hover:underline cursor-pointer"
                      >
                        Change Email
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(e) => {
                          void handleSendOtp(e as unknown as React.FormEvent);
                        }}
                        className="font-semibold text-[#9E7C16] hover:underline cursor-pointer"
                      >
                        Resend OTP
                      </button>
                    </div>
                  )}
                </form>
              ) : (
                <form onSubmit={handleEmailSubmit} className="space-y-3">
                  {tab === 'signup' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                        Full Name
                      </label>
                      <input
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full min-h-[44px] pl-9 pr-3 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  </div>

                  {tab !== 'reset' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          required
                          minLength={6}
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={tab === 'signup' ? 'Min 6 characters' : 'Enter your password'}
                          className="w-full min-h-[44px] pl-3 pr-10 rounded-lg border border-slate-300 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  )}

                  {tab === 'signup' && (
                    <p className="text-[11px] text-slate-600 leading-relaxed flex items-start gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#9E7C16] shrink-0 mt-0.5" />
                      <span>
                        Free email verification link will be sent directly to your inbox (no SMS
                        charge).
                      </span>
                    </p>
                  )}

                  {error && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
                      {error}
                    </div>
                  )}
                  {info && (
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed">
                      {info}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[46px] rounded-xl bg-[#0B1426] hover:bg-[#13223D] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {tab === 'signup'
                        ? 'Create Account & Send Verification'
                        : tab === 'reset'
                          ? 'Send Password Reset Link'
                          : 'Sign In with Email'}
                    </span>
                  </button>
                </form>
              )}

              <div className="flex items-center justify-between text-xs text-slate-600">
                {tab === 'reset' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTab('signin');
                      resetMessages();
                    }}
                    className="font-semibold text-[#9E7C16] hover:underline cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setTab('reset');
                      resetMessages();
                    }}
                    className="hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
                {onOpenLegal && (
                  <button
                    type="button"
                    onClick={() => onOpenLegal('terms')}
                    className="hover:underline cursor-pointer"
                  >
                    Terms & Privacy
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
