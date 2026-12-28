import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Download,
  FileText,
  MapPin,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { formatINR, groupLabel, statusColorClass, statusLabel } from '../lib/format.ts';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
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
  | 'audit';

export function AdminDashboard({
  integrations,
  onConfigUpdated,
  realtimeTick,
}: AdminDashboardProps) {
  const { profile, signIn } = useAuth();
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
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <h1 className="font-display font-bold text-xl text-[#0B1426]">Administrator Access Required</h1>
        <p className="text-sm text-slate-600">
          Your signed-in account ({profile.email}) does not have admin privileges. Switch back to
          the Customer or Provider portal above.
        </p>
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
    const res = await authFetch(`/api/admin/providers/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setNotice(res.ok ? 'Provider verification updated and logged.' : data.error);
    loadSection();
  };

  const toggleUserSuspend = async (id: number, isSuspended: boolean) => {
    const res = await authFetch(`/api/admin/users/${id}/suspend`, {
      method: 'PATCH',
      body: JSON.stringify({ isSuspended }),
    });
    if (res.ok) {
      setNotice(`Account ${isSuspended ? 'suspended' : 'restored'}.`);
      loadSection();
    }
  };

  const updateIncident = async (id: number, status: 'acknowledged' | 'resolved') => {
    const res = await authFetch(`/api/admin/emergencies/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setNotice(`Emergency incident marked ${status}.`);
      loadSection();
    }
  };

  const updatePayout = async (id: number, status: 'completed' | 'failed') => {
    const res = await authFetch(`/api/admin/payouts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setNotice(`Payout marked ${status}.`);
      loadSection();
    }
  };

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/config', {
      method: 'PATCH',
      body: JSON.stringify(config),
    });
    const data = await res.json();
    setNotice(res.ok ? 'Platform settings and APK download URL updated.' : data.error);
    onConfigUpdated();
  };

  const addCity = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/cities', {
      method: 'POST',
      body: JSON.stringify({
        name: newCity.name,
        state: newCity.state,
        lat: Number(newCity.lat),
        lng: Number(newCity.lng),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setNewCity({ name: '', state: '', lat: '26.8467', lng: '80.9462' });
      setNotice('New service city added.');
      onConfigUpdated();
    } else {
      setNotice(data.error);
    }
  };

  const sendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/notifications/broadcast', {
      method: 'POST',
      body: JSON.stringify(broadcast),
    });
    const data = await res.json();
    if (res.ok) {
      setBroadcast({ title: '', body: '' });
      setNotice(`Broadcast notification sent to ${data.sentCount} users.`);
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
            <h1 className="font-display font-bold text-2xl text-[#0B1426]">
              Provider & PSARA Verification Queue
            </h1>
            <div className="space-y-3">
              {providers.map((p) => {
                const id = Number(p.id);
                const isSecurity = p.parentGroup === 'security';
                return (
                  <div key={id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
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
                          Aadhaar: {String(p.aadhaarMasked)} · Bank: {String(p.bankAccountMasked)}
                          {isSecurity ? ` · PSARA Ref: ${String(p.psaraLicenseRef || 'Missing')}` : ''}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <p className={`font-semibold ${statusColorClass(String(p.verificationStatus))}`}>
                          {statusLabel(String(p.verificationStatus))}
                        </p>
                        {isSecurity && (
                          <p className={`mt-0.5 ${statusColorClass(String(p.psaraLicenseStatus))}`}>
                            PSARA: {statusLabel(String(p.psaraLicenseStatus))}
                          </p>
                        )}
                      </div>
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
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3">Name</th>
                    <th className="text-left px-4 py-3">Email</th>
                    <th className="text-left px-4 py-3">Role</th>
                    <th className="text-left px-4 py-3">City</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-right px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((u) => (
                    <tr key={String(u.id)}>
                      <td className="px-4 py-3 font-medium text-[#0B1426]">
                        {String(u.fullName || '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{String(u.email)}</td>
                      <td className="px-4 py-3 uppercase text-slate-600">{String(u.role)}</td>
                      <td className="px-4 py-3 text-slate-600">{String(u.city)}</td>
                      <td className="px-4 py-3">
                        {u.isSuspended
                          ? 'Suspended'
                          : u.dataDeletionRequested
                            ? 'Deletion Requested'
                            : 'Active'}
                      </td>
                      <td className="px-4 py-3 text-right">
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
        )}

        {section === 'bookings' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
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
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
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
                      <h3 className="font-display font-bold text-base text-[#0B1426]">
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
                    <th className="text-left px-4 py-3">Ref</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-right px-4 py-3">Amount</th>
                    <th className="text-right px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payouts.map((po) => (
                    <tr key={String(po.id)}>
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
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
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
            {complaintsList.map((c) => (
              <div key={String(c.id)} className="bg-white border border-slate-200 rounded-xl p-4 text-xs">
                <p className="font-semibold text-[#0B1426] uppercase">{String(c.category)}</p>
                <p className="text-slate-700 mt-1">{String(c.description)}</p>
                <p className="text-slate-500 mt-1">Status: {statusLabel(String(c.status))}</p>
              </div>
            ))}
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

        {section === 'audit' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3">Action</th>
                    <th className="text-left px-4 py-3">Actor</th>
                    <th className="text-left px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={String(log.id)}>
                      <td className="px-4 py-2.5 font-mono text-[#0B1426]">{String(log.action)}</td>
                      <td className="px-4 py-2.5 text-slate-600">{String(log.actorEmail)}</td>
                      <td className="px-4 py-2.5 text-slate-600">{String(log.details)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
