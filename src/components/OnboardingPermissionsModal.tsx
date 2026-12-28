import { useEffect, useState } from 'react';
import { Bell, CheckCircle2, MapPin, ShieldCheck } from 'lucide-react';
import { GuardLogo } from './Logo.tsx';

const STORAGE_KEY = 'gol_onboarding_permissions_v1';

interface OnboardingPermissionsModalProps {
  onOpenLegal: (tab: string) => void;
}

export function OnboardingPermissionsModal({ onOpenLegal }: OnboardingPermissionsModalProps) {
  const [open, setOpen] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [locationStatus, setLocationStatus] = useState<'idle' | 'granted' | 'denied'>('idle');
  const [notifStatus, setNotifStatus] = useState<'idle' | 'granted' | 'denied' | 'unsupported'>('idle');
  const [locBusy, setLocBusy] = useState(false);

  useEffect(() => {
    try {
      const done = window.localStorage.getItem(STORAGE_KEY);
      if (!done) setOpen(true);
    } catch {
      // Ignore storage access errors
    }
    if (typeof Notification === 'undefined') {
      setNotifStatus('unsupported');
    } else if (Notification.permission === 'granted') {
      setNotifStatus('granted');
    } else if (Notification.permission === 'denied') {
      setNotifStatus('denied');
    }
  }, []);

  if (!open) return null;

  const requestLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus('denied');
      return;
    }
    setLocBusy(true);
    navigator.geolocation.getCurrentPosition(
      () => {
        setLocationStatus('granted');
        setLocBusy(false);
      },
      () => {
        setLocationStatus('denied');
        setLocBusy(false);
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const requestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotifStatus('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifStatus(result === 'granted' ? 'granted' : 'denied');
    } catch {
      setNotifStatus('denied');
    }
  };

  const handleAcceptContinue = () => {
    if (!termsAccepted) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, 'accepted');
    } catch {
      // Ignore storage errors
    }
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070E1C]/85 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white text-[#0B1426] rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-5 bg-[#0B1426] text-white space-y-2">
          <GuardLogo variant="light" compact />
          <h2 className="font-display font-bold text-lg text-white">
            Welcome — Permissions & Terms
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Allow optional device permissions for nearby provider discovery, booking updates, and
            emergency SOS accuracy.
          </p>
        </div>

        <div className="p-5 space-y-4">
          {/* Location Permission */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-5 h-5 text-[#9E7C16] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-[#0B1426]">Location Access</p>
                <p className="text-[11px] text-slate-600 leading-snug">
                  Find nearby verified guards & assistants and attach GPS during SOS alerts.
                </p>
              </div>
            </div>
            {locationStatus === 'granted' ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 shrink-0">
                <CheckCircle2 className="w-4 h-4" />
                Allowed
              </span>
            ) : (
              <button
                type="button"
                disabled={locBusy}
                onClick={requestLocation}
                className="min-h-[36px] px-3 rounded-lg bg-[#0B1426] text-white text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-60"
              >
                {locBusy ? 'Checking...' : locationStatus === 'denied' ? 'Retry' : 'Allow'}
              </button>
            )}
          </div>

          {/* Notifications Permission */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Bell className="w-5 h-5 text-[#9E7C16] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-[#0B1426]">Notifications</p>
                <p className="text-[11px] text-slate-600 leading-snug">
                  Booking confirmations, chat updates, and safety notifications.
                </p>
              </div>
            </div>
            {notifStatus === 'granted' ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 shrink-0">
                <CheckCircle2 className="w-4 h-4" />
                Allowed
              </span>
            ) : notifStatus === 'unsupported' ? (
              <span className="text-[11px] text-slate-500 shrink-0">Browser N/A</span>
            ) : (
              <button
                type="button"
                onClick={requestNotifications}
                className="min-h-[36px] px-3 rounded-lg border border-slate-300 bg-white text-[#0B1426] text-[11px] font-semibold shrink-0 cursor-pointer"
              >
                {notifStatus === 'denied' ? 'Blocked' : 'Allow'}
              </button>
            )}
          </div>

          {/* Terms & Conditions + Privacy Policy + 18+ */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#C9A227]/40 bg-[#C9A227]/5 cursor-pointer text-xs text-slate-700 leading-relaxed">
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-[#0B1426] shrink-0"
            />
            <span>
              I confirm I am <strong>18+</strong> and agree to the{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenLegal('terms');
                }}
                className="font-semibold text-[#0B1426] underline cursor-pointer"
              >
                Terms & Conditions
              </button>
              ,{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenLegal('privacy');
                }}
                className="font-semibold text-[#0B1426] underline cursor-pointer"
              >
                Privacy Policy (DPDP Act 2023)
              </button>
              , and{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenLegal('companion');
                }}
                className="font-semibold text-[#0B1426] underline cursor-pointer"
              >
                Professional Code of Conduct
              </button>
              .
            </span>
          </label>

          <button
            type="button"
            disabled={!termsAccepted}
            onClick={handleAcceptContinue}
            className="w-full min-h-[46px] rounded-xl bg-[#C9A227] hover:bg-[#DFBC4F] text-[#0B1426] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Accept & Continue to App</span>
          </button>
        </div>
      </div>
    </div>
  );
}
