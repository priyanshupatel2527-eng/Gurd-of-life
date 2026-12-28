import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileCheck,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { formatINR, groupLabel, statusColorClass, statusLabel } from '../lib/format.ts';
import { authFetch, sendVerificationEmail } from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import type {
  BookingItem,
  ParentGroup,
  PlatformConfig,
  ProviderDocument,
  ServiceCategory,
  ServiceCity,
  WalletTransaction,
} from '../lib/types.ts';

interface ProviderAppProps {
  categories: ServiceCategory[];
  cities: ServiceCity[];
  config?: PlatformConfig;
  onOpenChat: (title: string, channel: 'booking' | 'support', bookingId?: number | null) => void;
  onOpenSos: (bookingId?: number | null, cityLabel?: string) => void;
  realtimeTick: number;
}

export function ProviderApp({
  categories,
  cities,
  config,
  onOpenChat,
  onOpenSos,
  realtimeTick,
}: ProviderAppProps) {
  const { firebaseUser, profile, signIn, refreshProfile, reloadVerificationStatus } = useAuth();
  const [provider, setProvider] = useState<Record<string, unknown> | null>(null);
  const [documents, setDocuments] = useState<ProviderDocument[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [wallet, setWallet] = useState<{
    totalEarned: number;
    availableBalance: number;
    pendingPayouts: number;
    withdrawn: number;
  }>({ totalEarned: 0, availableBalance: 0, pendingPayouts: 0, withdrawn: 0 });
  const [txns, setTxns] = useState<WalletTransaction[]>([]);
  const [subTab, setSubTab] = useState<'requests' | 'earnings' | 'documents' | 'settings'>('requests');
  const [otpInputs, setOtpInputs] = useState<Record<number, string>>({});
  const [withdrawAmount, setWithdrawAmount] = useState('1000');
  const [newDocType, setNewDocType] = useState('training_cert');
  const [newDocName, setNewDocName] = useState('');
  const [newDocRef, setNewDocRef] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    dob: '1992-05-15',
    gender: 'male',
    mobile: '',
    currentAddress: '',
    permanentAddress: '',
    city: 'Mumbai',
    state: 'Maharashtra',
    pinCode: '400001',
    parentGroup: 'security' as ParentGroup,
    serviceSlugs: ['personal-bodyguard'] as string[],
    aadhaarRef: '',
    panRef: '',
    bankAccountRef: '',
    bankIfsc: '',
    psaraLicenseRef: '',
    skills: '',
    experienceYears: 3,
    education: '',
    languages: 'English, Hindi',
    bio: '',
    workingHours: '08:00 - 20:00',
    workingAreas: '',
    availabilityDays: 'Mon-Sun',
    hourlyRate: 1200,
    dailyRate: 7500,
    weeklyRate: 42000,
    monthlyRate: 145000,
    emergencyContactName: '',
    emergencyContactPhone: '',
    femaleSelfConsent: false,
    guardianName: '',
    guardianContact: '',
    trustedFamilyContact: '',
    liveLocationConsent: true,
  });

  const loadProviderWorkspace = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const [pRes, bRes, wRes] = await Promise.all([
        authFetch('/api/provider/profile'),
        authFetch('/api/bookings?mode=provider'),
        authFetch('/api/wallet'),
      ]);
      if (pRes.ok) {
        const d = await pRes.json();
        setProvider(d.provider);
        setDocuments(d.documents ?? []);
      }
      if (bRes.ok) {
        const d = await bRes.json();
        setBookings(d.bookings ?? []);
      }
      if (wRes.ok) {
        const d = await wRes.json();
        setWallet(d.summary ?? wallet);
        setTxns(d.transactions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadProviderWorkspace();
  }, [loadProviderWorkspace, realtimeTick]);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const res = await authFetch('/api/provider/register', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || 'Could not submit application.');
    } else {
      setMessage(
        'Application submitted for Admin review! You will become publicly bookable only after identity, police, and category-specific PSARA verification.',
      );
      await refreshProfile();
      await loadProviderWorkspace();
    }
  };

  const toggleOnline = async () => {
    if (!provider) return;
    const nextOnline = !Boolean(provider.isOnline);
    const res = await authFetch('/api/provider/toggle-online', {
      method: 'POST',
      body: JSON.stringify({ isOnline: nextOnline }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || 'Unable to toggle online status.');
    } else {
      setProvider(data.provider);
      setMessage(nextOnline ? 'You are now Online and discoverable.' : 'You are now Offline.');
    }
  };

  const respondBooking = async (bookingId: number, decision: 'accept' | 'reject', reason = '') => {
    const res = await authFetch(`/api/bookings/${bookingId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ decision, reason }),
    });
    if (res.ok) {
      setMessage(
        decision === 'accept'
          ? 'Booking accepted! Wait for customer confirmation.'
          : 'Booking declined with zero penalty.',
      );
      loadProviderWorkspace();
    }
  };

  const verifyOtpStart = async (bookingId: number) => {
    const otp = (otpInputs[bookingId] ?? '').trim();
    const res = await authFetch(`/api/bookings/${bookingId}/verify-otp`, {
      method: 'POST',
      body: JSON.stringify({ otp }),
    });
    const data = await res.json();
    setMessage(res.ok ? 'Start OTP verified. Duty is now In Progress.' : data.error || 'Wrong OTP.');
    loadProviderWorkspace();
  };

  const markComplete = async (bookingId: number) => {
    const res = await authFetch(`/api/bookings/${bookingId}/complete`, { method: 'POST' });
    setMessage(res.ok ? 'Booking marked completed and earnings queued.' : 'Could not complete booking.');
    loadProviderWorkspace();
  };

  const submitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/wallet/withdraw', {
      method: 'POST',
      body: JSON.stringify({ amount: Number(withdrawAmount) }),
    });
    const data = await res.json();
    setMessage(res.ok ? 'Withdrawal request sent to Admin payouts queue.' : data.error);
    loadProviderWorkspace();
  };

  const submitDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocName.trim()) return;
    const res = await authFetch('/api/provider/documents', {
      method: 'POST',
      body: JSON.stringify({
        docType: newDocType,
        fileName: newDocName.trim(),
        referenceNumber: newDocRef.trim(),
      }),
    });
    if (res.ok) {
      setNewDocName('');
      setNewDocRef('');
      setMessage('Document metadata recorded for Admin review.');
      loadProviderWorkspace();
    }
  };

  if (!profile) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldCheck className="w-12 h-12 text-[#C9A227] mx-auto" />
        <h1 className="font-display font-bold text-2xl text-[#0B1426]">
          Service Provider Portal
        </h1>
        <p className="text-sm text-slate-600">
          Register as a PSARA-licensed bodyguard, personal assistant, or professional companion.
          Set your own hours, rates, and working areas across India.
        </p>
        <button
          type="button"
          onClick={signIn}
          className="px-6 py-3 rounded-xl bg-[#0B1426] text-[#DFBC4F] border border-[#C9A227] font-semibold text-sm cursor-pointer"
        >
          Sign In to Provider Portal
        </button>
      </div>
    );
  }

  // Registration Form when no provider profile exists yet
  if (!provider && !loading) {
    const groupCats = categories.filter((c) => c.parentGroup === form.parentGroup);
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="bg-[#0B1426] text-white rounded-2xl p-6 space-y-2">
          <h1 className="font-display font-bold text-2xl">Provider Registration & KYC</h1>
          <p className="text-xs sm:text-sm text-slate-300">
            All providers must be 18+. Sensitive fields (Aadhaar, PAN, Bank Account) are masked on
            the server and never shown publicly. Security/Bodyguard listings go live only after
            PSARA verification.
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-semibold text-[#0B1426]">
              Email Verification ({profile.email})
            </p>
            <p
              className={
                firebaseUser?.emailVerified || profile.emailVerified
                  ? 'text-emerald-700 font-medium mt-0.5'
                  : 'text-amber-700 font-medium mt-0.5'
              }
            >
              {firebaseUser?.emailVerified || profile.emailVerified
                ? 'Verified via email link / Google Sign-In.'
                : 'Pending — open your email inbox and click the verification link.'}
            </p>
          </div>
          {!(firebaseUser?.emailVerified || profile.emailVerified) && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await sendVerificationEmail();
                    setMessage('Verification link resent to your email inbox.');
                  } catch {
                    setMessage('Please wait a moment before requesting another link.');
                  }
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#0B1426] text-white text-[11px] font-semibold cursor-pointer"
              >
                Resend Email
              </button>
              <button
                type="button"
                onClick={async () => {
                  await reloadVerificationStatus();
                  setMessage('Email verification status refreshed.');
                }}
                className="min-h-[34px] px-3 rounded-lg border border-slate-300 text-[#0B1426] text-[11px] font-semibold cursor-pointer"
              >
                Refresh
              </button>
            </div>
          )}
        </div>

        {message && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 font-medium">
            {message}
          </div>
        )}

        <form
          onSubmit={handleRegisterSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1">Full Name *</label>
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                Date of Birth (18+) *
              </label>
              <input
                type="date"
                required
                value={form.dob}
                onChange={(e) => setForm({ ...form, dob: e.target.value })}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1">Gender *</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1">Mobile *</label>
              <input
                required
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1">Service Category *</label>
              <select
                value={form.parentGroup}
                onChange={(e) => {
                  const g = e.target.value as ParentGroup;
                  const first = categories.find((c) => c.parentGroup === g);
                  setForm({ ...form, parentGroup: g, serviceSlugs: first ? [first.slug] : [] });
                }}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="security">Personal Security (PSARA Required)</option>
                <option value="male_assistant">Male Personal Assistant</option>
                <option value="female_assistant">Female Personal Assistant</option>
                <option value="companion">Companion Services (Professional)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1">City *</label>
              <select
                value={form.city}
                onChange={(e) => {
                  const cObj = cities.find((c) => c.name === e.target.value);
                  setForm({ ...form, city: e.target.value, state: cObj?.state || form.state });
                }}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {cities.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#0B1426]">Offered Services</p>
            <div className="flex flex-wrap gap-2">
              {groupCats.map((sc) => {
                const checked = form.serviceSlugs.includes(sc.slug);
                return (
                  <button
                    key={sc.slug}
                    type="button"
                    onClick={() => {
                      setForm({
                        ...form,
                        serviceSlugs: checked
                          ? form.serviceSlugs.filter((x) => x !== sc.slug)
                          : [...form.serviceSlugs, sc.slug],
                      });
                    }}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                      checked
                        ? 'bg-[#0B1426] text-white border-[#0B1426]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {sc.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              required
              placeholder="Current Address *"
              value={form.currentAddress}
              onChange={(e) => setForm({ ...form, currentAddress: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Permanent Address *"
              value={form.permanentAddress}
              onChange={(e) => setForm({ ...form, permanentAddress: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="PIN Code (6 digits) *"
              value={form.pinCode}
              onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
            <input
              required
              placeholder="Working Areas (e.g. Bandra, BKC, Juhu) *"
              value={form.workingAreas}
              onChange={(e) => setForm({ ...form, workingAreas: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-200 pt-4">
            <input
              required
              placeholder="Aadhaar / ID Ref (masked) *"
              value={form.aadhaarRef}
              onChange={(e) => setForm({ ...form, aadhaarRef: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
            <input
              placeholder="PAN (if applicable)"
              value={form.panRef}
              onChange={(e) => setForm({ ...form, panRef: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
            <input
              required
              placeholder="Bank Account (masked) *"
              value={form.bankAccountRef}
              onChange={(e) => setForm({ ...form, bankAccountRef: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
            <input
              required
              placeholder="IFSC Code *"
              value={form.bankIfsc}
              onChange={(e) => setForm({ ...form, bankIfsc: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono uppercase"
            />
          </div>

          {form.parentGroup === 'security' && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
              <p className="text-xs font-semibold text-amber-950">
                PSARA Licensing Required for Security / Bodyguard Profiles
              </p>
              <input
                placeholder="PSARA License / Agency Reference Number"
                value={form.psaraLicenseRef}
                onChange={(e) => setForm({ ...form, psaraLicenseRef: e.target.value })}
                className="w-full min-h-[42px] px-3 rounded-lg border border-amber-300 bg-white text-sm font-mono"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input
              required
              placeholder="Skills (e.g. Escort, CPR) *"
              value={form.skills}
              onChange={(e) => setForm({ ...form, skills: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Education *"
              value={form.education}
              onChange={(e) => setForm({ ...form, education: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Languages *"
              value={form.languages}
              onChange={(e) => setForm({ ...form, languages: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Hourly (₹)</label>
              <input
                type="number"
                required
                value={form.hourlyRate}
                onChange={(e) => setForm({ ...form, hourlyRate: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Daily (₹)</label>
              <input
                type="number"
                required
                value={form.dailyRate}
                onChange={(e) => setForm({ ...form, dailyRate: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Weekly (₹)</label>
              <input
                type="number"
                required
                value={form.weeklyRate}
                onChange={(e) => setForm({ ...form, weeklyRate: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Monthly (₹)</label>
              <input
                type="number"
                required
                value={form.monthlyRate}
                onChange={(e) => setForm({ ...form, monthlyRate: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              required
              placeholder="Emergency Contact Name *"
              value={form.emergencyContactName}
              onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Emergency Contact Phone *"
              value={form.emergencyContactPhone}
              onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>

          {/* Dedicated Female Provider Protection Section */}
          {form.gender === 'female' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-[#C9A227]/60 space-y-3">
              <h3 className="font-display font-bold text-sm text-[#0B1426] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#9E7C16]" />
                Female Provider Enhanced Protection & Consent
              </h3>
              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={form.femaleSelfConsent}
                  onChange={(e) => setForm({ ...form, femaleSelfConsent: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-[#0B1426]"
                />
                <span>
                  I provide my own informed consent to join GUARD OF LIFE. I understand I may
                  reject or cancel any unsafe booking without penalty, and my private phone number
                  will never be shared without my consent.
                </span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  placeholder="Optional Guardian Name"
                  value={form.guardianName}
                  onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                  className="min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <input
                  placeholder="Optional Guardian Contact"
                  value={form.guardianContact}
                  onChange={(e) => setForm({ ...form, guardianContact: e.target.value })}
                  className="min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
                <input
                  placeholder="Optional Trusted Family Phone"
                  value={form.trustedFamilyContact}
                  onChange={(e) => setForm({ ...form, trustedFamilyContact: e.target.value })}
                  className="min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-[#0B1426] text-[#DFBC4F] border border-[#C9A227] font-semibold text-sm cursor-pointer hover:bg-[#13223D]"
          >
            Submit Provider Application for Admin Verification
          </button>
        </form>
      </div>
    );
  }

  if (!provider) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading provider portal...</div>;
  }

  const vStatus = String(provider.verificationStatus ?? 'pending');
  const isOnline = Boolean(provider.isOnline);
  const psaraStatus = String(provider.psaraLicenseStatus ?? 'not_required');

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-24 space-y-6">
      {/* Provider Header Card */}
      <div className="bg-[#0B1426] text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#DFBC4F] font-medium">
            {groupLabel(String(provider.parentGroup))} · Verification: {statusLabel(vStatus)}
          </p>
          <h1 className="font-display font-bold text-2xl mt-1">
            {String(provider.displayName)}
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            {String(provider.city)} · {String(provider.workingHours)} · Police check:{' '}
            {statusLabel(String(provider.policeVerificationStatus))}
            {provider.parentGroup === 'security' ? ` · PSARA: ${statusLabel(psaraStatus)}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleOnline}
            className={`min-h-[44px] px-5 rounded-xl font-semibold text-xs cursor-pointer transition-colors ${
              isOnline
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            {isOnline ? 'Online · Accepting' : 'Go Online'}
          </button>
          <button
            type="button"
            onClick={() => onOpenSos(null, String(provider.city))}
            className="min-h-[44px] px-4 rounded-xl bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4" /> SOS
          </button>
        </div>
      </div>

      {message && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 font-medium flex justify-between gap-3">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage(null)} className="cursor-pointer font-semibold">
            OK
          </button>
        </div>
      )}

      {/* Segmented Navigation */}
      <div className="flex overflow-x-auto gap-1 p-1 bg-slate-200/70 rounded-xl w-fit max-w-full no-scrollbar">
        {(
          [
            ['requests', 'Booking Requests'],
            ['earnings', 'Earnings & Wallet'],
            ['documents', 'Documents & Safety'],
            ['settings', 'Rates & Hours'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
              subTab === id ? 'bg-white text-[#0B1426] shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'requests' && (
        <div className="space-y-4">
          {bookings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-600">
              No booking requests assigned yet. Ensure your profile is verified and toggled Online.
            </div>
          ) : (
            bookings.map((b) => (
              <div key={b.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono text-slate-500">
                      {b.bookingCode} · {b.scheduledStart.replace('T', ' ')} · {b.city}
                    </p>
                    <h3 className="font-display font-bold text-lg text-[#0B1426]">
                      {b.serviceCategory?.name || 'Service Duty'}
                    </h3>
                    <p className="text-xs text-slate-600">
                      Location: {b.addressLabel} · Customer:{' '}
                      {b.customer?.fullName || 'Verified Customer'}
                    </p>
                    {b.notes && <p className="text-xs text-slate-500 mt-1">Notes: {b.notes}</p>}
                  </div>
                  <div className="text-right">
                    <p className={`text-xs font-semibold ${statusColorClass(b.status)}`}>
                      {statusLabel(b.status)}
                    </p>
                    <p className="font-mono font-bold text-lg text-emerald-700 tabular-nums mt-0.5">
                      {formatINR(b.providerEarnings)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Your net earning (after {b.commissionPct}% fee)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                  {b.status === 'requested' && (
                    <>
                      <button
                        type="button"
                        onClick={() => respondBooking(b.id, 'accept')}
                        className="min-h-[40px] px-4 rounded-lg bg-[#0B1426] text-white text-xs font-semibold cursor-pointer"
                      >
                        Accept Booking
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          respondBooking(b.id, 'reject', 'Declined by provider (no penalty)')
                        }
                        className="min-h-[40px] px-4 rounded-lg border border-slate-300 text-xs font-medium text-red-700 cursor-pointer"
                      >
                        Decline Safely
                      </button>
                    </>
                  )}
                  {b.status === 'confirmed' && (
                    <div className="flex items-center gap-2">
                      <input
                        placeholder="6-digit OTP"
                        maxLength={6}
                        value={otpInputs[b.id] ?? ''}
                        onChange={(e) => setOtpInputs({ ...otpInputs, [b.id]: e.target.value })}
                        className="w-32 min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => verifyOtpStart(b.id)}
                        className="min-h-[40px] px-4 rounded-lg bg-[#C9A227] text-[#0B1426] text-xs font-semibold cursor-pointer"
                      >
                        Verify OTP & Start
                      </button>
                    </div>
                  )}
                  {b.status === 'in_progress' && (
                    <button
                      type="button"
                      onClick={() => markComplete(b.id)}
                      className="min-h-[40px] px-4 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Mark Duty Completed
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenChat(b.bookingCode, 'booking', b.id)}
                    className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Chat
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'earnings' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['Total Earned', wallet.totalEarned],
              ['Available Balance', wallet.availableBalance],
              ['Pending Payouts', wallet.pendingPayouts],
              ['Withdrawn', wallet.withdrawn],
            ].map(([label, val]) => (
              <div key={String(label)} className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="font-mono font-bold text-xl text-[#0B1426] tabular-nums mt-1">
                  {formatINR(Number(val))}
                </p>
              </div>
            ))}
          </div>

          <form
            onSubmit={submitWithdrawal}
            className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-end gap-3"
          >
            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                Request Bank Withdrawal (₹500 min)
              </label>
              <input
                type="number"
                min={500}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                className="w-44 min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-[#0B1426] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Wallet className="w-4 h-4 text-[#DFBC4F]" /> Submit Request
            </button>
            <span className="text-xs text-slate-500 ml-auto">
              Bank: {String(provider.bankAccountMasked)} · IFSC {String(provider.bankIfsc)}
            </span>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-2.5">Ref</th>
                    <th className="text-left px-4 py-2.5">Description</th>
                    <th className="text-left px-4 py-2.5">Status</th>
                    <th className="text-right px-4 py-2.5">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {txns.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-2.5 font-mono">{t.referenceCode}</td>
                      <td className="px-4 py-2.5">{t.description}</td>
                      <td className={`px-4 py-2.5 font-medium ${statusColorClass(t.status)}`}>
                        {statusLabel(t.status)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {formatINR(t.amount)}
                      </td>
                    </tr>
                  ))}
                  {txns.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                        No transactions recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'documents' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="font-display font-bold text-base text-[#0B1426] flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-[#9E7C16]" /> Verification Document Status
            </h3>
            <div className="divide-y divide-slate-100">
              {documents.map((doc) => (
                <div key={doc.id} className="py-3 flex items-center justify-between text-xs gap-3">
                  <div>
                    <p className="font-semibold text-[#0B1426] uppercase">
                      {doc.docType.replace(/_/g, ' ')}
                    </p>
                    <p className="text-slate-500">
                      {doc.fileName} · Ref: <span className="font-mono">{doc.maskedReference}</span>
                    </p>
                  </div>
                  <span className={`font-semibold ${statusColorClass(doc.status)}`}>
                    {statusLabel(doc.status)}
                  </span>
                </div>
              ))}
            </div>
            <form onSubmit={submitDocument} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-100">
              <select
                value={newDocType}
                onChange={(e) => setNewDocType(e.target.value)}
                className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="training_cert">Training Certificate</option>
                <option value="experience_cert">Experience Certificate</option>
                <option value="psara_license">PSARA License</option>
                <option value="police_verification">Police Verification</option>
                <option value="address_proof">Address Verification</option>
              </select>
              <input
                required
                placeholder="Document title / filename"
                value={newDocName}
                onChange={(e) => setNewDocName(e.target.value)}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs"
              />
              <input
                placeholder="Certificate / Ref number"
                value={newDocRef}
                onChange={(e) => setNewDocRef(e.target.value)}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-mono"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-lg bg-[#0B1426] text-white text-xs font-semibold cursor-pointer"
              >
                Add Metadata
              </button>
            </form>
          </div>
          {provider.gender === 'female' && (
            <div className="bg-slate-50 border border-[#C9A227]/60 rounded-2xl p-5 text-xs text-slate-700 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-[#0B1426]">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Female Provider Safety Status Active
              </div>
              <p>
                Self-consent: {provider.femaleSelfConsent ? 'Confirmed' : 'Pending'} · Guardian
                workflow: {statusLabel(String(provider.guardianApprovalStatus))} · Live location
                sharing consent: {provider.liveLocationConsent ? 'Enabled' : 'Disabled'}
              </p>
            </div>
          )}
        </div>
      )}

      {subTab === 'settings' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-700 space-y-2">
            <h3 className="font-display font-bold text-base text-[#0B1426]">Published Rates & Hours</h3>
            <p className="font-mono tabular-nums text-xs">
              Hourly {formatINR(Number(provider.hourlyRate))} · Daily{' '}
              {formatINR(Number(provider.dailyRate))} · Weekly{' '}
              {formatINR(Number(provider.weeklyRate))} · Monthly{' '}
              {formatINR(Number(provider.monthlyRate))}
            </p>
            <p className="text-xs text-slate-500">
              Working Areas: {String(provider.workingAreas)} · Days: {String(provider.availabilityDays)} ·
              Hours: {String(provider.workingHours)}
            </p>
          </div>

          <div className="bg-[#0B1426] text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[#C9A227]/35">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#C9A227]/15 border border-[#C9A227]/40 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5 text-[#DFBC4F]" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-white">
                  Android App & APK Download
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {config?.apkDownloadUrl
                    ? 'Direct Android .APK download is configured and ready to install.'
                    : 'Install GUARD OF LIFE to your home screen for quick booking alerts and SOS access.'}
                </p>
              </div>
            </div>
            <PWAInstallButton
              variant="settings"
              apkUrl={config?.apkDownloadUrl}
              showWhenInstalled
              label="Download App"
            />
          </div>
        </div>
      )}
    </div>
  );
}
