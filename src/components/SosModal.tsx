import { useState } from 'react';
import { AlertTriangle, CheckCircle2, MapPin, PhoneCall, ShieldAlert, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';

interface SosModalProps {
  open: boolean;
  onClose: () => void;
  activeBookingId?: number | null;
  cityLabel?: string;
}

interface SosResult {
  incidentCode: string;
  deliveryStatus: {
    safetyTeamAlerted: boolean;
    trustedContactSmsDelivered: boolean;
    trustedContactNotice: string;
    policeDelivered: boolean;
    ambulanceDelivered: boolean;
    fallbackMessage: string;
  };
}

export function SosModal({ open, onClose, activeBookingId, cityLabel }: SosModalProps) {
  const { profile, signIn } = useAuth();
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SosResult | null>(null);

  if (!open) return null;

  const triggerSosAlert = async () => {
    setError(null);
    if (!profile) {
      setError('Sign in to log an alert with the safety team, or call 112 / 108 immediately.');
      return;
    }
    setSubmitting(true);
    try {
      let lat: number | null = null;
      let lng: number | null = null;
      if (navigator.geolocation) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 4000 }),
          );
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
        } catch {
          // Proceed even if GPS denied or times out
        }
      }

      const res = await authFetch('/api/sos', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: activeBookingId ?? null,
          lat,
          lng,
          locationLabel:
            lat !== null && lng !== null
              ? `${cityLabel || profile.city} (${lat.toFixed(4)}, ${lng.toFixed(4)})`
              : cityLabel || profile.city || 'Location unavailable',
          notes: notes.trim() || 'Emergency SOS activated from app.',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not log incident. Call 112 immediately.');
      } else {
        setResult({
          incidentCode: data.incident.incidentCode,
          deliveryStatus: data.deliveryStatus,
        });
      }
    } catch {
      setError('Network error. Use direct Emergency Call 112 or 108 immediately.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#070E1C]/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-red-700 text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <div>
              <h2 className="font-display font-bold text-lg leading-tight">Emergency SOS</h2>
              <p className="text-xs text-red-100">Immediate India emergency response options</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOS"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Direct Emergency Calls (Always primary fallback) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href="tel:112"
              className="min-h-[56px] flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-red-700 text-white font-semibold hover:bg-red-800 transition-colors"
            >
              <PhoneCall className="w-5 h-5 shrink-0" />
              <span className="whitespace-nowrap">Call Police (112)</span>
            </a>
            <a
              href="tel:108"
              className="min-h-[56px] flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-[#0B1426] text-white font-semibold hover:bg-[#13223D] transition-colors"
            >
              <PhoneCall className="w-5 h-5 text-[#DFBC4F] shrink-0" />
              <span className="whitespace-nowrap">Call Ambulance (108)</span>
            </a>
          </div>

          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p>
              <strong>Important:</strong> Automated messages to police or ambulance services are{' '}
              <strong>not active</strong> without an authorized government integration. Always use
              the direct <strong>112</strong> or <strong>108</strong> call buttons in danger.
            </p>
          </div>

          {!result ? (
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0B1426]">
                <MapPin className="w-4 h-4 text-[#9E7C16]" />
                Alert Platform Safety Team
              </div>
              <p className="text-xs text-slate-600">
                Records a critical incident in the GUARD OF LIFE Admin safety console with your
                consent-shared location and booking reference.
              </p>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Optional details (e.g., landmark, safety concern)..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#C9A227] focus:outline-none"
              />
              {error && <p className="text-xs text-red-700 font-medium">{error}</p>}

              {!profile ? (
                <button
                  type="button"
                  onClick={signIn}
                  className="w-full min-h-[48px] rounded-xl bg-[#0B1426] text-white text-sm font-semibold hover:bg-[#13223D] cursor-pointer"
                >
                  Sign In to Send Safety Team Alert
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={triggerSosAlert}
                  className="w-full min-h-[48px] rounded-xl bg-[#0B1426] text-[#DFBC4F] border border-[#C9A227] text-sm font-semibold hover:bg-[#13223D] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Logging Safety Alert...' : 'Send Alert to Safety Team'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>Safety Incident Logged · {result.incidentCode}</span>
              </div>
              <ul className="text-xs text-slate-700 space-y-2">
                <li>
                  Platform Safety Console: <strong>Alert recorded & broadcast to admins</strong>
                </li>
                <li>
                  Trusted Contact SMS:{' '}
                  <strong>Not sent automatically</strong> ({result.deliveryStatus.trustedContactNotice})
                </li>
                <li>
                  Police / Ambulance API:{' '}
                  <strong>Not integrated</strong> — call 112 or 108 directly above.
                </li>
              </ul>
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setNotes('');
                  onClose();
                }}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
