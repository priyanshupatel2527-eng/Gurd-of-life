import { useMemo, useState } from 'react';
import { CheckCircle2, MapPin, ShieldCheck, Star, Users, X } from 'lucide-react';
import { DURATION_OPTIONS, estimatePricing, formatINR, verificationLabel } from '../lib/format.ts';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import type {
  PlatformConfig,
  PublicProvider,
  ServiceCategory,
} from '../lib/types.ts';

interface BookingModalProps {
  open: boolean;
  onClose: () => void;
  provider: PublicProvider | null;
  categories: ServiceCategory[];
  config: PlatformConfig;
  defaultCity: string;
  defaultLat: number;
  defaultLng: number;
  onBooked: () => void;
}

export function BookingModal({
  open,
  onClose,
  provider,
  categories,
  config,
  defaultCity,
  defaultLat,
  defaultLng,
  onBooked,
}: BookingModalProps) {
  const { profile, signIn } = useAuth();
  const eligibleCategories = useMemo(() => {
    if (!provider) return [];
    const matched = categories.filter((c) => provider.serviceSlugs.includes(c.slug));
    return matched.length > 0 ? matched : categories.filter((c) => c.parentGroup === provider.parentGroup);
  }, [provider, categories]);

  const [categoryId, setCategoryId] = useState<number>(0);
  const [durationType, setDurationType] = useState('2h');
  const [customHours, setCustomHours] = useState(6);
  const [providerCount, setProviderCount] = useState(1);
  const [pricingMode, setPricingMode] = useState<'provider' | 'platform'>('provider');
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking' | 'wallet'>('upi');
  const [scheduledStart, setScheduledStart] = useState(() => {
    const dt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [addressLabel, setAddressLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);

  if (!open || !provider) return null;

  const selectedCat =
    eligibleCategories.find((c) => c.id === categoryId) ?? eligibleCategories[0];

  const durationObj = DURATION_OPTIONS.find((d) => d.id === durationType) ?? DURATION_OPTIONS[1];
  const durationHours =
    durationType === 'custom' || durationType === 'multi_day'
      ? Math.max(durationType === 'multi_day' ? 48 : 1, customHours)
      : durationObj.hours;

  const pricing = selectedCat
    ? estimatePricing({
        durationType,
        durationHours,
        providerCount,
        hourlyRate: pricingMode === 'platform' ? selectedCat.suggestedHourlyRate : provider.hourlyRate,
        dailyRate: pricingMode === 'platform' ? selectedCat.suggestedDailyRate : provider.dailyRate,
        weeklyRate: pricingMode === 'platform' ? selectedCat.suggestedWeeklyRate : provider.weeklyRate,
        monthlyRate: pricingMode === 'platform' ? selectedCat.suggestedMonthlyRate : provider.monthlyRate,
        commissionPct: config.commissionPct,
        gstPct: config.gstPct,
      })
    : null;

  const submitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!profile) {
      await signIn();
      return;
    }
    if (!selectedCat) return;
    if (!addressLabel.trim()) {
      setError('Enter the exact pickup or venue location.');
      return;
    }
    if (selectedCat.parentGroup === 'companion' && !consentChecked) {
      setError(
        'Please confirm this companionship booking is strictly professional, consensual, and non-sexual.',
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          serviceCategoryId: selectedCat.id,
          providerIds: Array(providerCount).fill(provider.id).slice(0, 1), // single primary provider row
          durationType,
          durationHours,
          scheduledStart,
          city: provider.city || defaultCity,
          addressLabel: addressLabel.trim(),
          lat: defaultLat,
          lng: defaultLng,
          pricingMode,
          genderPreference: provider.gender === 'female' ? 'female' : provider.gender === 'male' ? 'male' : 'any',
          paymentMethod,
          notes: providerCount > 1 ? `Requested team size: ${providerCount}. ${notes.trim()}` : notes.trim(),
          professionalConsentConfirmed: consentChecked,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to submit booking request.');
      } else {
        setCreatedCode(data.booking.bookingCode);
        onBooked();
      }
    } catch {
      setError('Network error. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#070E1C]/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[94vh] flex flex-col">
        <div className="px-5 py-4 bg-[#0B1426] text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={provider.avatarUrl}
              alt={provider.displayName}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-lg object-cover border border-[#C9A227]/60 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base truncate">{provider.displayName}</h2>
              <p className="text-xs text-slate-300 flex items-center gap-1.5 truncate">
                <ShieldCheck className="w-3.5 h-3.5 text-[#DFBC4F] shrink-0" />
                <span>{verificationLabel(provider.verificationTier, provider.psaraLicenseStatus)}</span>
                <span>·</span>
                <Star className="w-3 h-3 text-[#DFBC4F] fill-[#DFBC4F] shrink-0" />
                <span className="tabular-nums">{provider.ratingAvg.toFixed(1)}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreatedCode(null);
              onClose();
            }}
            aria-label="Close booking"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {createdCode ? (
          <div className="p-8 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h3 className="font-display font-bold text-xl text-[#0B1426]">
              Booking Request Sent · {createdCode}
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              {provider.displayName} has received full booking details. You can track acceptance,
              view your 6-digit Start OTP, and chat inside the <strong>Bookings</strong> tab.
            </p>
            <button
              type="button"
              onClick={() => {
                setCreatedCode(null);
                onClose();
              }}
              className="px-6 py-3 rounded-xl bg-[#0B1426] text-white text-sm font-semibold hover:bg-[#13223D] cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={submitBooking} className="overflow-y-auto p-5 space-y-5">
            {/* Bio & quick credentials */}
            <div className="text-xs text-slate-600 space-y-1 border-b border-slate-200 pb-4">
              <p className="text-sm text-slate-700 leading-relaxed">{provider.bio}</p>
              <p className="pt-1">
                <span>{provider.experienceYears} yrs experience</span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span>{provider.languages}</span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span>{provider.workingHours}</span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1426] mb-1.5">
                  Service Type
                </label>
                <select
                  value={selectedCat?.id ?? ''}
                  onChange={(e) => setCategoryId(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {eligibleCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1426] mb-1.5">
                  Start Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={scheduledStart}
                  onChange={(e) => setScheduledStart(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            {/* Duration selector */}
            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-2">Duration</label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDurationType(opt.id)}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      durationType === opt.id
                        ? 'bg-[#0B1426] text-white border-[#0B1426]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-[#C9A227]'
                    }`}
                  >
                    {opt.label.replace(' (3d)', '')}
                  </button>
                ))}
              </div>
              {(durationType === 'custom' || durationType === 'multi_day') && (
                <div className="mt-2.5 flex items-center gap-3 text-xs">
                  <label className="text-slate-600">
                    {durationType === 'multi_day' ? 'Total hours (24h = 1 day):' : 'Custom hours:'}
                  </label>
                  <input
                    type="number"
                    min={durationType === 'multi_day' ? 48 : 1}
                    max={720}
                    value={customHours}
                    onChange={(e) => setCustomHours(Number(e.target.value))}
                    className="w-24 min-h-[38px] px-2.5 rounded-lg border border-slate-300 font-mono tabular-nums"
                  />
                </div>
              )}
            </div>

            {/* Pricing method & Team size */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1426] mb-1.5">
                  Pricing Method
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPricingMode('provider')}
                    className={`min-h-[36px] text-xs font-medium rounded-md cursor-pointer ${
                      pricingMode === 'provider'
                        ? 'bg-white text-[#0B1426] shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Provider Rate
                  </button>
                  <button
                    type="button"
                    onClick={() => setPricingMode('platform')}
                    className={`min-h-[36px] text-xs font-medium rounded-md cursor-pointer ${
                      pricingMode === 'platform'
                        ? 'bg-white text-[#0B1426] shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Suggested Rate
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1426] mb-1.5 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> Team Size
                </label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={providerCount}
                  onChange={(e) => setProviderCount(Math.max(1, Math.min(5, Number(e.target.value))))}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#9E7C16]" /> Reporting Location ({provider.city})
              </label>
              <input
                type="text"
                value={addressLabel}
                onChange={(e) => setAddressLabel(e.target.value)}
                required
                placeholder="Hotel, office lobby, airport gate, or event venue..."
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1.5">
                Preferred Payment Method
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['upi', 'card', 'netbanking', 'wallet'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`min-h-[40px] rounded-lg border text-xs font-medium uppercase tracking-wide cursor-pointer ${
                      paymentMethod === m
                        ? 'bg-[#0B1426] text-white border-[#0B1426]'
                        : 'border-slate-200 text-slate-700 hover:border-[#C9A227]'
                    }`}
                  >
                    {m === 'netbanking' ? 'Net Banking' : m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1426] mb-1.5">
                Booking Notes (visible to provider before accepting)
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Dress code, itinerary summary, or special assistance requirements..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            {selectedCat?.parentGroup === 'companion' && (
              <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0B1426]"
                />
                <span>
                  I agree that this Companion booking is strictly professional, consensual,
                  public-safe, and non-sexual. I understand the provider can decline or end any
                  unsafe booking without penalty.
                </span>
              </label>
            )}

            {/* Transparent Fee Breakdown — zero hidden fees */}
            {pricing && (
              <div className="rounded-xl bg-[#F6F8FB] border border-slate-200 p-4 space-y-2 text-xs">
                <div className="font-semibold text-[#0B1426] pb-1 border-b border-slate-200">
                  Transparent Pricing Breakdown
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Service Base Charge</span>
                  <span className="font-mono tabular-nums text-[#0B1426]">
                    {formatINR(pricing.baseSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    Platform Commission ({pricing.commissionPct}% included in base)
                  </span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {formatINR(pricing.commissionAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Provider Net Earning</span>
                  <span className="font-mono tabular-nums text-emerald-700 font-medium">
                    {formatINR(pricing.providerEarnings)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">GST on Platform Fee ({config.gstPct}%)</span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {formatINR(pricing.taxAmount)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-[#0B1426]">
                  <span>Total Customer Payment</span>
                  <span className="font-mono tabular-nums">{formatINR(pricing.totalAmount)}</span>
                </div>
                <p className="text-[11px] text-slate-500 pt-1">
                  Cancellation fee after confirmation: {config.cancellationFeePct}%. Payment capture
                  requires Razorpay/Cashfree server keys in production.
                </p>
              </div>
            )}

            {error && <p className="text-xs font-medium text-red-700">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[50px] rounded-xl bg-[#0B1426] text-[#DFBC4F] border border-[#C9A227] font-display font-semibold text-sm hover:bg-[#13223D] disabled:opacity-60 cursor-pointer"
            >
              {!profile
                ? 'Sign In & Send Booking Request'
                : submitting
                  ? 'Sending Request...'
                  : `Send Booking Request · ${pricing ? formatINR(pricing.totalAmount) : ''}`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
