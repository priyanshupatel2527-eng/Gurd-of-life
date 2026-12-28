import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Download,
  FileText,
  Mail,
  MapPin,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { formatINR, groupLabel, statusColorClass, statusLabel } from '../lib/format.ts';
import { authFetch, sendVerificationEmail } from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { AdminGmailPanel } from './AdminGmailPanel.tsx';
import type { EmergencyIncident, IntegrationStatus, PlatformConfig } from '../lib/types.ts';

interface AdminDashboardProps {
  integrations: IntegrationStatus;
  onConfigUpdated: () => void;
  realtimeTick: number;
}

type AdminSection =
  | 'overview'
  | 'providers'
  | 'customers'
  | 'bookings'
  | 'emergencies'
  | 'payouts'
  | 'complaints'
  | 'config'
  | 'gmail'
  | 'audit';

function formatDateTime(value: unknown): string {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  })} IST`;
}

export function AdminDashboard({
  integrations,
  onConfigUpdated,
  realtimeTick,
}: AdminDashboardProps) {
  const { firebaseUser, profile, signIn, signOutUser, reloadVerificationStatus } = useAuth();
  const [verifyStatus, setVerifyStatus] = useState<string | null>(null);
  const [section, setSection] = useState<AdminSection>('overview');
  const [kpis, setKpis] = useState<Record<string, number>>({});
  const [config, setConfig] = useState<PlatformConfig>({
    commissionPct: 18,
    gstPct: 18,
    cancellationFeePct: 10,
    psaraRequiredForSecurity: true,
    emergencyHotline: '112',
    apkDownloadUrl: '',
  });
  const [providers, setProviders] = useState<Array<Record<string, unknown>>>([]);
  const [usersList, setUsersList] = useState<Array<Record<string, unknown>>>([]);
  const [bookingsList, setBookingsList] = useState<Array<Record<string, unknown>>>([]);
  const [incidents, setIncidents] = useState<EmergencyIncident[]>([]);
  const [payouts, setPayouts] = useState<Array<Record<string, unknown>>>([]);
  const [complaintsList, setComplaintsList] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [newCity, setNewCity] = useState({ name: '', state: '', lat: '26.8467', lng: '80.9462' });
  const [broadcast, setBroadcast] = useState({ title: '', body: '' });
  const [docNotes, setDocNotes] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const loadSection = useCallback(async () => {
    if (!profile || profile.role !== 'admin') return;
    try {
      const ov = await authFetch('/api/admin/overview');
      if (ov.ok) {
        const d = await ov.json();
        setKpis(d.kpis ?? {});
        if (d.config) setConfig(d.config);
      }
      if (section === 'providers') {
        const r = await authFetch('/api/admin/providers');
        if (r.ok) setProviders((await r.json()).providers ?? []);
      } else if (section === 'customers') {
        const r = await authFetch('/api/admin/users');
        if (r.ok) setUsersList((await r.json()).users ?? []);
      } else if (section === 'bookings') {
        const r = await authFetch('/api/admin/bookings');
        if (r.ok) setBookingsList((await r.json()).bookings ?? []);
      } else if (section === 'emergencies') {
        const r = await authFetch('/api/admin/emergencies');
        if (r.ok) setIncidents((await r.json()).incidents ?? []);
      } else if (section === 'payouts') {
        const r = await authFetch('/api/admin/payouts');
        if (r.ok) setPayouts((await r.json()).payouts ?? []);
      } else if (section === 'complaints') {
        const r = await authFetch('/api/admin/complaints');
        if (r.ok) setComplaintsList((await r.json()).complaints ?? []);
      } else if (section === 'audit') {
        const r = await authFetch('/api/admin/audit-logs');
        if (r.ok) setAuditLogs((await r.json()).logs ?? []);
      }
    } catch (err) {
      console.error('Admin load error:', err);
    }
  }, [profile, section]);

  useEffect(() => {
    loadSection();
  }, [loadSection, realtimeTick]);

  if (!profile) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldCheck className="w-12 h-12 text-[#C9A227] mx-auto" />
        <h1 className="font-display font-bold text-2xl text-[#0B1426]">Admin Operations Console</h1>
        <p className="text-sm text-slate-600">
          Sign in with an authorized administrator account to review KYC documents, approve PSARA
          security providers, monitor SOS incidents, and manage payouts.
        </p>
        <button
          type="button"
          onClick={signIn}
          className="px-6 py-3 rounded-xl bg-[#0B1426] text-white text-sm font-semibold cursor-pointer"
        >
          Sign In as Administrator
        </button>
      </div>
    );
  }

  if (profile.role !== 'admin') {
    const emailUnverified = Boolean(
      firebaseUser && !firebaseUser.emailVerified && !profile.emailVerified,
    );
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldCheck className="w-12 h-12 text-[#C9A227] mx-auto" />
        <h1 className="font-display font-bold text-xl text-[#0B1426]">
          {emailUnverified ? 'Verify Your Email First' : 'Administrator Access Required'}
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          {emailUnverified ? (
            <>
              You are signed in as <strong>{profile.email}</strong>, but your email is not verified
              yet. For security, administrator access only unlocks after you verify your email via
              the inbox link, 6-digit Email OTP, or <strong>Continue with Google</strong>.
            </>
          ) : (
            <>
              You are currently signed in as <strong>{profile.email}</strong> (role:{' '}
              <strong className="uppercase">{profile.role}</strong>), which does not have
              administrator access. Sign in with the authorized owner account to continue.
            </>
          )}
        </p>
        {verifyStatus && (
          <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 inline-block">
            {verifyStatus}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {emailUnverified && (
            <>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await sendVerificationEmail();
                    setVerifyStatus('Verification link sent to your email inbox.');
                  } catch {
                    setVerifyStatus('Please wait a moment before requesting another link.');
                  }
                }}
                className="min-h-[44px] px-5 rounded-xl bg-[#C9A227] text-[#0B1426] text-sm font-semibold cursor-pointer hover:bg-[#DFBC4F]"
              >
                Send Verification Link
              </button>
              <button
                type="button"
                onClick={async () => {
                  await reloadVerificationStatus();
                  setVerifyStatus('Verification status refreshed.');
                }}
                className="min-h-[44px] px-5 rounded-xl border border-[#0B1426] text-[#0B1426] text-sm font-semibold cursor-pointer hover:bg-slate-50"
              >
                I Verified — Refresh
              </button>
            </>
          )}
          <button
            type="button"
            onClick={async () => {
              await signOutUser();
              await signIn();
            }}
            className="min-h-[44px] px-6 rounded-xl bg-[#0B1426] text-white text-sm font-semibold cursor-pointer hover:bg-[#13223D]"
          >
            {emailUnverified ? 'Sign In with Google / OTP' : 'Switch Account'}
          </button>
          <button
            type="button"
            onClick={signOutUser}
            className="min-h-[44px] px-5 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium cursor-pointer hover:bg-slate-50"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const verifyProvider = async (
    id: number,
    payload: {
      verificationStatus: string;
      psaraLicenseStatus?: string;
      policeVerificationStatus?: string;
      aadhaarStatus?: string;
      guardianApprovalStatus?: string;
    },
  ) => {
    try {
      const res = await authFetch(`/api/admin/providers/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      setNotice(res.ok ? 'Provider verification updated and logged.' : data.error || 'Update failed.');
      loadSection();
    } catch {
      setNotice('Network error while updating provider verification.');
    }
  };

  const reviewDocument = async (docId: number, status: 'verified' | 'rejected') => {
    try {
      const res = await authFetch(`/api/admin/documents/${docId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          reviewNotes: (docNotes[docId] ?? '').trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      setNotice(
        res.ok
          ? `Document marked ${status} and synced with provider profile.`
          : data.error || 'Unable to review document.',
      );
      if (res.ok) {
        setDocNotes((prev) => ({ ...prev, [docId]: '' }));
        loadSection();
      }
    } catch {
      setNotice('Network error while reviewing document.');
    }
  };

  const toggleCustomerVerify = async (id: number, idVerified: boolean) => {
    try {
      const res = await authFetch(`/api/admin/users/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ idVerified }),
      });
      const data = await res.json().catch(() => ({}));
      setNotice(
        res.ok
          ? `Customer marked ${idVerified ? 'ID Verified' : 'Unverified'}.`
          : data.error || 'Update failed.',
      );
      if (res.ok) loadSection();
    } catch {
      setNotice('Network error while updating customer verification.');
    }
  };

  const toggleUserSuspend = async (id: number, isSuspended: boolean) => {
    try {
      const res = await authFetch(`/api/admin/users/${id}/suspend`, {
        method: 'PATCH',
        body: JSON.stringify({ isSuspended }),
      });
      const data = await res.json().catch(() => ({}));
      setNotice(
        res.ok ? `Account ${isSuspended ? 'suspended' : 'restored'}.` : data.error || 'Update failed.',
      );
      if (res.ok) loadSection();
    } catch {
      setNotice('Network error while updating account status.');
    }
  };

  const updateIncident = async (id: number, status: 'acknowledged' | 'resolved') => {
    try {
      const res = await authFetch(`/api/admin/emergencies/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      setNotice(res.ok ? `Emergency incident marked ${status}.` : data.error || 'Update failed.');
      if (res.ok) loadSection();
    } catch {
      setNotice('Network error while updating emergency incident.');
    }
  };

  const updatePayout = async (id: number, status: 'completed' | 'failed') => {
    try {
      const res = await authFetch(`/api/admin/payouts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      setNotice(res.ok ? `Payout marked ${status}.` : data.error || 'Update failed.');
      if (res.ok) loadSection();
    } catch {
      setNotice('Network error while updating payout.');
    }
  };

  const updateComplaint = async (id: number, status: 'investigating' | 'resolved' | 'dismissed') => {
    try {
      const res = await authFetch(`/api/admin/complaints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      setNotice(res.ok ? `Complaint marked ${status}.` : data.error || 'Update failed.');
      if (res.ok) loadSection();
    } catch {
      setNotice('Network error while updating complaint.');
    }
  };

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/config', {
        method: 'PATCH',
        body: JSON.stringify(config),
      });
      const data = await res.json().catch(() => ({}));
      setNotice(
        res.ok
          ? 'Platform settings and APK download URL updated.'
          : data.error || 'Unable to save configuration.',
      );
      if (res.ok) onConfigUpdated();
    } catch {
      setNotice('Network error while saving configuration.');
    }
  };

  const addCity = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/cities', {
        method: 'POST',
        body: JSON.stringify({
          name: newCity.name,
          state: newCity.state,
          lat: Number(newCity.lat),
          lng: Number(newCity.lng),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setNewCity({ name: '', state: '', lat: '26.8467', lng: '80.9462' });
        setNotice('New service city added.');
        onConfigUpdated();
      } else {
        setNotice(data.error || 'Unable to add city.');
      }
    } catch {
      setNotice('Network error while adding city.');
    }
  };

  const sendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/admin/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify(broadcast),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setBroadcast({ title: '', body: '' });
        setNotice(`Broadcast notification sent to ${data.sentCount} users.`);
      } else {
        setNotice(data.error || 'Unable to send broadcast.');
      }
    } catch {
      setNotice('Network error while sending notification.');
    }
  };

  const navItems: { id: AdminSection; label: string; icon: typeof Activity }[] = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'providers', label: 'Providers & PSARA', icon: ShieldCheck },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'bookings', label: 'Bookings & Refunds', icon: FileText },
    { id: 'emergencies', label: `SOS Console${kpis.openSosCount ? ` (${kpis.openSosCount})` : ''}`, icon: AlertTriangle },
    { id: 'payouts', label: 'Payouts', icon: Wallet },
    { id: 'complaints', label: 'Complaints', icon: Bell },
    { id: 'config', label: 'Config & Cities', icon: Settings },
    { id: 'gmail', label: 'Gmail Console', icon: Mail },
    { id: 'audit', label: 'Audit Logs', icon: MapPin },
  ];

  return (
    <div className="min-h-[calc(100vh-64px)] flex flex-col lg:flex-row bg-[#F6F8FB]">
      {/* Sidebar */}
      <aside className="lg:w-64 bg-[#0B1426] text-white shrink-0 p-4 flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
        <p className="hidden lg:block text-[11px] uppercase tracking-wider text-slate-400 px-3 pb-2">
          Operations
        </p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`min-h-[42px] px-3 rounded-lg flex items-center gap-2.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-[#C9A227] text-[#0B1426] font-semibold'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 sm:p-8 space-y-6 overflow-x-hidden">
        {notice && (
          <div className="px-4 py-3 rounded-xl bg-white border border-[#C9A227] text-xs font-medium text-[#0B1426] flex justify-between gap-4">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer font-semibold">
              Dismiss
            </button>
          </div>
        )}

        {section === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display font-bold text-2xl text-[#0B1426]">Platform Overview</h1>
              <p className="text-xs text-slate-600 mt-1">
                Live PostgreSQL metrics · Commission {config.commissionPct}% · GST {config.gstPct}%
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                ['Total GMV', formatINR(kpis.gmv ?? 0)],
                ['Commission Revenue', formatINR(kpis.commissionRevenue ?? 0)],
                ['Approved Providers', String(kpis.approvedProviders ?? 0)],
                ['Pending Verification', String(kpis.pendingProviders ?? 0)],
                ['PSARA Guards', String(kpis.psaraVerifiedGuards ?? 0)],
                ['Active Bookings', String(kpis.activeBookings ?? 0)],
                ['Open SOS Incidents', String(kpis.openSosCount ?? 0)],
                ['Pending Payouts', formatINR(kpis.pendingPayoutAmount ?? 0)],
              ].map(([label, val]) => (
                <div key={label} className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">{label}</p>
                  <p className="font-mono font-bold text-xl text-[#0B1426] tabular-nums mt-1">
                    {val}
                  </p>
                </div>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="font-display font-bold text-base text-[#0B1426]">
                Production Integration & Legal Readiness
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {[
                  ['PostgreSQL Database', integrations.database],
                  ['Firebase Authentication', integrations.auth],
                  ['Google Maps API', integrations.googleMaps],
                  ['Razorpay Payment Gateway', integrations.razorpay],
                  ['Cashfree Payment Gateway', integrations.cashfree],
                  ['Email OTP (Resend)', Boolean(integrations.emailOtp)],
                  ['SMS OTP Gateway', integrations.smsOtp],
                  ['Firebase Cloud Messaging', integrations.fcmPush],
                  ['Authorized Police 112 API', integrations.policeDispatchApi],
                ].map(([name, ok]) => (
                  <div
                    key={String(name)}
                    className="p-3 rounded-lg border border-slate-200 flex flex-col gap-1"
                  >
                    <span className="font-medium text-[#0B1426]">{name}</span>
                    <span className={ok ? 'text-emerald-700 font-semibold' : 'text-amber-700'}>
                      {ok ? 'Connected' : 'Requires credentials / approval'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {section === 'providers' && (
          <div className="space-y-4">
            <div>
              <h1 className="font-display font-bold text-2xl text-[#0B1426]">
                Provider & Document Cross-Verification
              </h1>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Manually cross-check reference numbers before approving (official government APIs
                require separate entity onboarding / API Setu approval). Security guards cannot be
                approved until PSARA is verified.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                {[
                  ['DigiLocker', 'https://www.digilocker.gov.in'],
                  ['UIDAI myAadhaar', 'https://myaadhaar.uidai.gov.in'],
                  ['PSARA Portal', 'https://psara.gov.in'],
                ].map(([label, href]) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-[#0B1426] hover:border-[#C9A227] hover:text-[#9E7C16]"
                  >
                    Open {label} ↗
                  </a>
                ))}
              </div>
            </div>
            <div className="space-y-4">
              {providers.map((p) => {
                const id = Number(p.id);
                const isSecurity = p.parentGroup === 'security';
                const isFemale = p.gender === 'female';
                const docs = Array.isArray(p.documents)
                  ? (p.documents as Array<Record<string, unknown>>)
                  : [];
                return (
                  <div key={id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display font-bold text-base text-[#0B1426]">
                          {String(p.displayName)}
                        </h3>
                        <p className="text-xs text-slate-600">
                          {groupLabel(String(p.parentGroup))} · {String(p.city)}, {String(p.state)} ·{' '}
                          {String(p.gender)}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 mt-1">
                          Aadhaar: {String(p.aadhaarMasked)} ({statusLabel(String(p.aadhaarStatus))}) ·
                          Police: {statusLabel(String(p.policeVerificationStatus))} · Bank:{' '}
                          {String(p.bankAccountMasked)}
                          {isSecurity ? ` · PSARA Ref: ${String(p.psaraLicenseRef || 'Missing')}` : ''}
                        </p>
                      </div>
                      <div className="text-right text-xs space-y-0.5">
                        <p className={`font-semibold ${statusColorClass(String(p.verificationStatus))}`}>
                          {statusLabel(String(p.verificationStatus))}
                        </p>
                        {isSecurity && (
                          <p className={statusColorClass(String(p.psaraLicenseStatus))}>
                            PSARA: {statusLabel(String(p.psaraLicenseStatus))}
                          </p>
                        )}
                        {isFemale && p.guardianApprovalStatus !== 'not_required' && (
                          <p className={statusColorClass(String(p.guardianApprovalStatus))}>
                            Guardian: {statusLabel(String(p.guardianApprovalStatus))}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Submitted Documents Cross-Verification List */}
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Submitted Documents ({docs.length})
                      </p>
                      {docs.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No documents uploaded yet by this provider.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {docs.map((doc) => {
                            const docId = Number(doc.id);
                            const docStatus = String(doc.status);
                            return (
                              <div
                                key={docId}
                                className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col gap-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <span className="font-semibold text-[#0B1426] uppercase">
                                      {String(doc.docType).replaceAll('_', ' ')}
                                    </span>{' '}
                                    <span className="text-slate-500">· {String(doc.fileName)}</span>
                                    <p className="font-mono text-[11px] text-slate-600 mt-0.5">
                                      Ref: {String(doc.maskedReference || 'Not provided')}
                                    </p>
                                    {Boolean(doc.reviewNotes) && (
                                      <p className="text-[11px] text-slate-500 mt-0.5">
                                        Note: {String(doc.reviewNotes)}
                                      </p>
                                    )}
                                  </div>
                                  <span className={`font-semibold ${statusColorClass(docStatus)}`}>
                                    {statusLabel(docStatus)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    placeholder="Cross-check note (e.g. Verified on DigiLocker / PCC portal)"
                                    value={docNotes[docId] ?? ''}
                                    onChange={(e) =>
                                      setDocNotes((prev) => ({ ...prev, [docId]: e.target.value }))
                                    }
                                    className="flex-1 min-w-[180px] min-h-[34px] px-2.5 rounded border border-slate-300 text-[11px]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => reviewDocument(docId, 'verified')}
                                    className="min-h-[34px] px-3 rounded bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Verify Doc
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => reviewDocument(docId, 'rejected')}
                                    className="min-h-[34px] px-3 rounded border border-red-200 text-red-700 text-[11px] font-semibold cursor-pointer hover:bg-red-50"
                                  >
                                    Reject Doc
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      {isSecurity && p.psaraLicenseStatus !== 'verified' && (
                        <button
                          type="button"
                          onClick={() =>
                            verifyProvider(id, {
                              verificationStatus: 'under_review',
                              psaraLicenseStatus: 'verified',
                              policeVerificationStatus: 'verified',
                              aadhaarStatus: 'verified',
                            })
                          }
                          className="min-h-[36px] px-3 rounded-lg bg-[#C9A227] text-[#0B1426] text-xs font-semibold cursor-pointer"
                        >
                          Verify PSARA & Police
                        </button>
                      )}
                      {isFemale && p.guardianApprovalStatus === 'pending' && (
                        <button
                          type="button"
                          onClick={() =>
                            verifyProvider(id, {
                              verificationStatus: String(p.verificationStatus),
                              guardianApprovalStatus: 'approved',
                            })
                          }
                          className="min-h-[36px] px-3 rounded-lg border border-[#C9A227] text-[#0B1426] text-xs font-semibold cursor-pointer"
                        >
                          Approve Guardian Consent
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          verifyProvider(id, {
                            verificationStatus: 'approved',
                            policeVerificationStatus: 'verified',
                            aadhaarStatus: 'verified',
                            psaraLicenseStatus: isSecurity ? 'verified' : 'not_required',
                          })
                        }
                        className="min-h-[36px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        Approve Provider
                      </button>
                      <button
                        type="button"
                        onClick={() => verifyProvider(id, { verificationStatus: 'rejected' })}
                        className="min-h-[36px] px-3 rounded-lg border border-slate-300 text-xs font-medium text-red-700 cursor-pointer"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => verifyProvider(id, { verificationStatus: 'suspended' })}
                        className="min-h-[36px] px-3 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        Suspend
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {section === 'customers' && (
          <div className="space-y-3">
            <div>
              <h1 className="font-display font-bold text-2xl text-[#0B1426]">
                Customers & Users Verification
              </h1>
              <p className="text-xs text-slate-600 mt-1">
                Review customer KYC summary (sensitive numbers remain masked), booking history count,
                18+ consent, and verification status.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="text-left px-4 py-3">User</th>
                      <th className="text-left px-4 py-3">Role / City</th>
                      <th className="text-left px-4 py-3">KYC Summary</th>
                      <th className="text-center px-4 py-3">Orders</th>
                      <th className="text-left px-4 py-3">Status</th>
                      <th className="text-right px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usersList.map((u) => (
                      <tr key={String(u.id)}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#0B1426]">{String(u.fullName || '—')}</p>
                          <p className="text-[11px] text-slate-500">{String(u.email)}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="uppercase font-semibold text-slate-700">{String(u.role)}</p>
                          <p className="text-[11px] text-slate-500">
                            {String(u.city || '—')}
                            {u.area ? `, ${String(u.area)}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-600 space-y-0.5">
                          <p>
                            Mobile: <span className="font-mono">{String(u.mobileMasked || '—')}</span>
                          </p>
                          <p>
                            18+: {u.isAdultConfirmed ? 'Yes' : 'No'} · Consent:{' '}
                            {u.consentGiven ? 'Yes' : 'No'} · Lang:{' '}
                            {String(u.preferredLanguage || 'en').toUpperCase()}
                          </p>
                          {Boolean(u.emergencyContactName) && (
                            <p>Emergency Contact: {String(u.emergencyContactName)}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-semibold text-[#0B1426]">
                          {Number(u.bookingCount ?? 0)}
                        </td>
                        <td className="px-4 py-3 space-y-0.5">
                          <p className={u.idVerified ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-medium'}>
                            {u.idVerified ? 'ID Verified' : 'Pending KYC'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {u.isSuspended
                              ? 'Suspended'
                              : u.dataDeletionRequested
                                ? 'Deletion Requested'
                                : 'Active'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                          <button
                            type="button"
                            onClick={() => toggleCustomerVerify(Number(u.id), !Boolean(u.idVerified))}
                            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            {u.idVerified ? 'Revoke' : 'Verify ID'}
                          </button>
                          {u.role !== 'admin' && (
                            <button
                              type="button"
                              onClick={() => toggleUserSuspend(Number(u.id), !Boolean(u.isSuspended))}
                              className="text-xs font-semibold text-[#9E7C16] hover:underline cursor-pointer"
                            >
                              {u.isSuspended ? 'Restore' : 'Suspend'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {section === 'bookings' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3">Date &amp; Time</th>
                    <th className="text-left px-4 py-3">Code</th>
                    <th className="text-left px-4 py-3">Service</th>
                    <th className="text-left px-4 py-3">City</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-right px-4 py-3">Total</th>
                    <th className="text-right px-4 py-3">Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookingsList.map((b) => (
                    <tr key={String(b.id)}>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                        {formatDateTime(b.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono">{String(b.bookingCode)}</td>
                      <td className="px-4 py-3">{String(b.serviceName)}</td>
                      <td className="px-4 py-3">{String(b.city)}</td>
                      <td className={`px-4 py-3 font-medium ${statusColorClass(String(b.status))}`}>
                        {statusLabel(String(b.status))}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatINR(Number(b.totalAmount))}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatINR(Number(b.commissionAmount))}
                      </td>
                    </tr>
                  ))}
                  {bookingsList.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                        No bookings created yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'emergencies' && (
          <div className="space-y-4">
            <h1 className="font-display font-bold text-2xl text-[#0B1426]">
              Emergency SOS Incident Console
            </h1>
            {incidents.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
                No SOS incidents logged.
              </div>
            ) : (
              incidents.map((inc) => (
                <div key={inc.id} className="bg-white border border-red-200 rounded-xl p-5 space-y-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs text-red-700 font-semibold">
                        {inc.incidentCode} · {statusLabel(inc.status)}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                        {formatDateTime(inc.createdAt)}
                        {inc.resolvedAt ? ` · Resolved: ${formatDateTime(inc.resolvedAt)}` : ''}
                      </p>
                      <h3 className="font-display font-bold text-base text-[#0B1426] mt-0.5">
                        {inc.reporterName} ({inc.reporterRole})
                      </h3>
                      <p className="text-xs text-slate-600">{inc.locationLabel}</p>
                      <p className="text-xs text-slate-700 mt-1">{inc.notes}</p>
                    </div>
                    <div className="flex gap-2">
                      {inc.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => updateIncident(inc.id, 'acknowledged')}
                          className="min-h-[38px] px-3 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          Acknowledge
                        </button>
                      )}
                      {inc.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() => updateIncident(inc.id, 'resolved')}
                          className="min-h-[38px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Resolve
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {section === 'payouts' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3">Date &amp; Time</th>
                    <th className="text-left px-4 py-3">Ref</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-right px-4 py-3">Amount</th>
                    <th className="text-right px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payouts.map((po) => (
                    <tr key={String(po.id)}>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                        {formatDateTime(po.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono">{String(po.referenceCode)}</td>
                      <td className="px-4 py-3">{statusLabel(String(po.status))}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatINR(Number(po.amount))}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {po.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => updatePayout(Number(po.id), 'completed')}
                            className="text-emerald-700 font-semibold cursor-pointer"
                          >
                            Mark Paid
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {payouts.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        No payout requests pending.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'complaints' && (
          <div className="space-y-3">
            {complaintsList.map((c) => {
              const cid = Number(c.id);
              const cstatus = String(c.status);
              return (
                <div
                  key={cid}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0B1426] uppercase">{String(c.category)}</p>
                    <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                      {formatDateTime(c.createdAt)}
                    </p>
                    <p className="text-slate-700 mt-1">{String(c.description)}</p>
                    <p className={`mt-1 font-medium ${statusColorClass(cstatus)}`}>
                      Status: {statusLabel(cstatus)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {cstatus === 'open' && (
                      <button
                        type="button"
                        onClick={() => updateComplaint(cid, 'investigating')}
                        className="min-h-[34px] px-3 rounded-lg bg-amber-600 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Investigate
                      </button>
                    )}
                    {cstatus !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => updateComplaint(cid, 'resolved')}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                    {cstatus !== 'dismissed' && cstatus !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => updateComplaint(cid, 'dismissed')}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-300 text-slate-700 text-[11px] font-medium cursor-pointer"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {complaintsList.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                No complaints filed.
              </div>
            )}
          </div>
        )}

        {section === 'config' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={saveConfig}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <h2 className="font-display font-bold text-base text-[#0B1426]">
                Commission & Compliance
              </h2>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Platform Commission ({config.commissionPct}% — Allowed 15% to 20%)
                </label>
                <input
                  type="range"
                  min={15}
                  max={20}
                  step={0.5}
                  value={config.commissionPct}
                  onChange={(e) => setConfig({ ...config, commissionPct: Number(e.target.value) })}
                  className="w-full accent-[#0B1426]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">GST (%)</label>
                  <input
                    type="number"
                    value={config.gstPct}
                    onChange={(e) => setConfig({ ...config, gstPct: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Cancellation Fee (%)</label>
                  <input
                    type="number"
                    value={config.cancellationFeePct}
                    onChange={(e) =>
                      setConfig({ ...config, cancellationFeePct: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={config.psaraRequiredForSecurity}
                  onChange={(e) =>
                    setConfig({ ...config, psaraRequiredForSecurity: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#0B1426]"
                />
                <span>Require verified PSARA license for Security / Bodyguard listings</span>
              </label>
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <label className="block text-xs font-semibold text-[#0B1426]">
                  Android APK Download URL (Optional)
                </label>
                <input
                  type="url"
                  placeholder="https://your-host.com/guard-of-life.apk"
                  value={config.apkDownloadUrl ?? ''}
                  onChange={(e) => setConfig({ ...config, apkDownloadUrl: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-mono"
                />
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Paste your hosted signed <code>.apk</code> HTTPS link (e.g., GitHub Releases or
                  Firebase Storage). Leave blank to show instant web-app install instructions.
                </p>
                {config.apkDownloadUrl &&
                  (config.apkDownloadUrl.startsWith('https://') ||
                    config.apkDownloadUrl.startsWith('http://') ||
                    config.apkDownloadUrl.startsWith('/')) && (
                    <a
                      href={config.apkDownloadUrl}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E7C16] hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Test Download APK Link</span>
                    </a>
                  )}
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-lg bg-[#0B1426] text-white text-xs font-semibold cursor-pointer"
              >
                Save Configuration
              </button>
            </form>

            <div className="space-y-5">
              <form
                onSubmit={addCity}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <h2 className="font-display font-bold text-base text-[#0B1426]">Add Indian City</h2>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    placeholder="City (e.g. Lucknow)"
                    value={newCity.name}
                    onChange={(e) => setNewCity({ ...newCity, name: e.target.value })}
                    className="min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs"
                  />
                  <input
                    required
                    placeholder="State"
                    value={newCity.state}
                    onChange={(e) => setNewCity({ ...newCity, state: e.target.value })}
                    className="min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[38px] px-4 rounded-lg bg-[#0B1426] text-white text-xs font-semibold cursor-pointer"
                >
                  Add City
                </button>
              </form>

              <form
                onSubmit={sendBroadcast}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <h2 className="font-display font-bold text-base text-[#0B1426]">
                  Broadcast Notification
                </h2>
                <input
                  required
                  placeholder="Notification title"
                  value={broadcast.title}
                  onChange={(e) => setBroadcast({ ...broadcast, title: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  required
                  placeholder="Message body"
                  value={broadcast.body}
                  onChange={(e) => setBroadcast({ ...broadcast, body: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs"
                />
                <button
                  type="submit"
                  className="min-h-[38px] px-4 rounded-lg bg-[#C9A227] text-[#0B1426] text-xs font-semibold cursor-pointer"
                >
                  Send to All Users
                </button>
              </form>
            </div>
          </div>
        )}

        {section === 'gmail' && <AdminGmailPanel />}

        {section === 'audit' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3">Date &amp; Time</th>
                    <th className="text-left px-4 py-3">Action</th>
                    <th className="text-left px-4 py-3">Actor</th>
                    <th className="text-left px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={String(log.id)}>
                      <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] text-slate-600">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#0B1426]">{String(log.action)}</td>
                      <td className="px-4 py-2.5 text-slate-600">{String(log.actorEmail)}</td>
                      <td className="px-4 py-2.5 text-slate-600">{String(log.details)}</td>
                    </tr>
                  ))}
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                        No audit events recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
