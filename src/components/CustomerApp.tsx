import { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Clock,
  CreditCard,
  Flag,
  Heart,
  MapPin,
  MessageSquare,
  Navigation,
  Search,
  ShieldCheck,
  Smartphone,
  Star,
} from 'lucide-react';
import {
  CATEGORY_IMAGES,
  HERO_IMAGE,
  formatINR,
  groupLabel,
  statusColorClass,
  statusLabel,
  verificationLabel,
} from '../lib/format.ts';
import { EXTENSIBLE_LANGUAGES, SUPPORTED_LANGUAGES, t, type LanguageCode } from '../lib/i18n.ts';
import { authFetch, sendVerificationEmail } from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { LocationMap } from './LocationMap.tsx';
import { BookingModal } from './BookingModal.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import type {
  BookingItem,
  ParentGroup,
  PlatformConfig,
  PublicProvider,
  ServiceCategory,
  ServiceCity,
  WalletTransaction,
} from '../lib/types.ts';

interface CustomerAppProps {
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  categories: ServiceCategory[];
  cities: ServiceCity[];
  config: PlatformConfig;
  activeTab: string;
  onChangeTab: (tab: string) => void;
  onOpenChat: (title: string, channel: 'booking' | 'support', bookingId?: number | null) => void;
  onOpenSos: (bookingId?: number | null, cityLabel?: string) => void;
  onOpenLegal: (tab?: string) => void;
  onSwitchRole: (role: 'provider' | 'admin') => void;
  realtimeTick: number;
}

const GROUP_CARDS: { id: ParentGroup; title: string; desc: string }[] = [
  {
    id: 'security',
    title: 'Personal Security',
    desc: 'PSARA-verified bodyguards, event, travel, and executive protection.',
  },
  {
    id: 'male_assistant',
    title: 'Male Personal Assistant',
    desc: 'Shopping, office, travel, event logistics, and daily errands.',
  },
  {
    id: 'female_assistant',
    title: 'Female Personal Assistant',
    desc: 'Executive, travel, event, and personal concierge support.',
  },
  {
    id: 'companion',
    title: 'Companion Services',
    desc: 'Strictly professional, consensual, non-sexual social & travel companionship.',
  },
];

export function CustomerApp({
  lang,
  onChangeLang,
  categories,
  cities,
  config,
  activeTab,
  onChangeTab,
  onOpenChat,
  onOpenSos,
  onOpenLegal,
  onSwitchRole,
  realtimeTick,
}: CustomerAppProps) {
  const { firebaseUser, profile, signIn, refreshProfile, reloadVerificationStatus } = useAuth();
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [cityFilter, setCityFilter] = useState<string>('All India');
  const [genderPref, setGenderPref] = useState<string>('any');
  const [radiusKm, setRadiusKm] = useState<number>(35);
  const [onlineOnly, setOnlineOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('');

  const [providers, setProviders] = useState<PublicProvider[]>([]);
  const [savedList, setSavedList] = useState<PublicProvider[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [payments, setPayments] = useState<WalletTransaction[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [bookingProvider, setBookingProvider] = useState<PublicProvider | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [reviewDraft, setReviewDraft] = useState<{ bookingId: number; providerId: number; targetUserId: number; rating: number; comment: string } | null>(null);

  // Customer registration form state
  const [regForm, setRegForm] = useState({
    fullName: '',
    mobile: '',
    gender: 'male',
    city: 'Mumbai',
    area: 'Bandra West',
    preferredLanguage: lang as string,
    emergencyContactName: '',
    emergencyContactPhone: '',
    isAdultConfirmed: false,
    consentGiven: false,
  });
  const [regNotice, setRegNotice] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setRegForm((prev) => ({
        ...prev,
        fullName: profile.fullName || prev.fullName,
        gender: profile.gender !== 'unspecified' ? profile.gender : prev.gender,
        city: profile.city || prev.city,
        area: profile.area || prev.area,
        preferredLanguage: profile.preferredLanguage || prev.preferredLanguage,
        emergencyContactName: profile.emergencyContactName || prev.emergencyContactName,
        isAdultConfirmed: profile.isAdultConfirmed || prev.isAdultConfirmed,
        consentGiven: profile.consentGiven || prev.consentGiven,
      }));
    }
  }, [profile]);

  const activeCityObj =
    cities.find((c) => c.name === cityFilter) ?? cities[0] ?? { name: 'Mumbai', lat: 19.076, lng: 72.8777 };
  const centerLat = userCoords?.lat ?? activeCityObj.lat;
  const centerLng = userCoords?.lng ?? activeCityObj.lng;

  const fetchProviders = useCallback(async () => {
    setLoadingProviders(true);
    try {
      const params = new URLSearchParams();
      if (selectedGroup !== 'all') params.set('group', selectedGroup);
      if (selectedCategory) params.set('category', selectedCategory);
      if (cityFilter !== 'All India') params.set('city', cityFilter);
      if (genderPref !== 'any') params.set('gender', genderPref);
      if (onlineOnly) params.set('onlineOnly', 'true');
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (userCoords) {
        params.set('lat', String(userCoords.lat));
        params.set('lng', String(userCoords.lng));
        params.set('radiusKm', String(radiusKm));
      } else if (cityFilter !== 'All India') {
        params.set('lat', String(activeCityObj.lat));
        params.set('lng', String(activeCityObj.lng));
      }

      const res = await authFetch(`/api/providers?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setProviders(data.providers ?? []);
      }
    } finally {
      setLoadingProviders(false);
    }
  }, [
    selectedGroup,
    selectedCategory,
    cityFilter,
    genderPref,
    onlineOnly,
    searchQuery,
    userCoords,
    radiusKm,
    activeCityObj.lat,
    activeCityObj.lng,
  ]);

  useEffect(() => {
    if (activeTab === 'discover') {
      fetchProviders();
    }
  }, [activeTab, fetchProviders, realtimeTick]);

  const fetchAccountData = useCallback(async () => {
    if (!profile) return;
    if (activeTab === 'bookings') {
      const [bRes, wRes] = await Promise.all([
        authFetch('/api/bookings?mode=customer'),
        authFetch('/api/wallet'),
      ]);
      if (bRes.ok) {
        const d = await bRes.json();
        setBookings(d.bookings ?? []);
      }
      if (wRes.ok) {
        const w = await wRes.json();
        setPayments(w.transactions ?? []);
      }
    } else if (activeTab === 'saved') {
      const res = await authFetch('/api/saved-providers');
      if (res.ok) {
        const d = await res.json();
        setSavedList(d.providers ?? []);
      }
    }
  }, [profile, activeTab]);

  useEffect(() => {
    fetchAccountData();
  }, [fetchAccountData, realtimeTick]);

  const detectGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS not supported on this device.');
      return;
    }
    setGpsStatus('Detecting GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus(`GPS active (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)})`);
      },
      () => {
        setGpsStatus('Location permission declined. Choose a city manually.');
      },
      { timeout: 6000 },
    );
  };

  const toggleSave = async (providerId: number) => {
    if (!profile) {
      await signIn();
      return;
    }
    const res = await authFetch(`/api/saved-providers/${providerId}/toggle`, { method: 'POST' });
    if (res.ok) {
      fetchProviders();
      if (activeTab === 'saved') fetchAccountData();
    }
  };

  const handleConfirmBooking = async (bookingId: number) => {
    const res = await authFetch(`/api/bookings/${bookingId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ liveTrackingEnabled: true }),
    });
    if (res.ok) {
      setFeedback('Booking confirmed. Share your 6-digit Start OTP only when your provider arrives.');
      fetchAccountData();
    }
  };

  const handlePayOrder = async (bookingId: number, paymentMethod: string) => {
    const res = await authFetch(`/api/bookings/${bookingId}/payment-intent`, {
      method: 'POST',
      body: JSON.stringify({ paymentMethod }),
    });
    const data = await res.json();
    setFeedback(data.message || data.error || 'Payment order updated.');
    fetchAccountData();
  };

  const handleCancelBooking = async (bookingId: number) => {
    const res = await authFetch(`/api/bookings/${bookingId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ byRole: 'customer' }),
    });
    if (res.ok) {
      setFeedback('Booking cancelled transparently per platform policy.');
      fetchAccountData();
    }
  };

  const handleReportSafety = async (booking: BookingItem) => {
    const targetUserId = booking.assignedProviders?.[0]?.provider?.userId ?? null;
    const res = await authFetch('/api/complaints', {
      method: 'POST',
      body: JSON.stringify({
        bookingId: booking.id,
        targetUserId,
        category: 'safety',
        description: `Safety concern reported for booking ${booking.bookingCode}.`,
        blockRequested: false,
      }),
    });
    if (res.ok) {
      setFeedback('Safety report recorded for Admin review.');
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewDraft) return;
    const res = await authFetch('/api/reviews', {
      method: 'POST',
      body: JSON.stringify({
        bookingId: reviewDraft.bookingId,
        targetProviderId: reviewDraft.providerId,
        targetUserId: reviewDraft.targetUserId,
        rating: reviewDraft.rating,
        comment: reviewDraft.comment,
      }),
    });
    if (res.ok) {
      setReviewDraft(null);
      setFeedback('Thank you. Your verified review has been saved.');
      fetchAccountData();
    }
  };

  const submitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegNotice(null);
    if (!profile) {
      await signIn();
      return;
    }
    const res = await authFetch('/api/me/register', {
      method: 'POST',
      body: JSON.stringify(regForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setRegNotice(data.error || 'Could not save profile.');
    } else {
      setRegNotice(
        `Profile saved. ${data.otpNotice || 'Mobile OTP activates once SMS gateway is configured.'}`,
      );
      await refreshProfile();
    }
  };

  const requestDataDeletion = async () => {
    if (!profile) return;
    const res = await authFetch('/api/me/data-deletion', { method: 'POST' });
    const data = await res.json();
    setRegNotice(data.message || data.error);
    await refreshProfile();
  };

  const subCategories =
    selectedGroup === 'all'
      ? []
      : categories.filter((c) => c.parentGroup === selectedGroup);

  return (
    <div className="pb-24 lg:pb-12">
      {/* Desktop Customer Navigation */}
      <div className="hidden lg:block bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 flex items-center gap-6 h-12 text-xs font-semibold">
          {(
            [
              ['discover', t(lang, 'discover')],
              ['bookings', t(lang, 'bookings')],
              ['saved', t(lang, 'saved')],
              ['profile', t(lang, 'profile')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`h-full border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === id
                  ? 'border-[#C9A227] text-[#0B1426]'
                  : 'border-transparent text-slate-500 hover:text-[#0B1426]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
          <div className="px-4 py-3 rounded-xl bg-[#0B1426] text-white text-xs sm:text-sm flex items-center justify-between gap-4">
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[#DFBC4F] font-medium shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* ── DISCOVER TAB ── */}
      {activeTab === 'discover' && (
        <div className="space-y-10">
          {/* Editorial Navy + Gold Hero Split */}
          <section className="bg-[#0B1426] text-white">
            <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-7 px-5 sm:px-8 lg:px-10 py-10 lg:py-14 flex flex-col justify-center gap-5">
                <p className="text-xs font-medium tracking-[0.12em] uppercase text-[#DFBC4F]">
                  {t(lang, 'tagline')}
                </p>
                <h1 className="font-display font-bold text-3xl sm:text-4xl lg:text-[44px] leading-[1.12] tracking-tight text-balance">
                  {t(lang, 'heroTitle')}
                </h1>
                <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
                  {t(lang, 'heroSubtitle')}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      document
                        .getElementById('gol-providers')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="min-h-[46px] px-6 rounded-xl bg-[#C9A227] text-[#0B1426] font-semibold text-sm hover:bg-[#DFBC4F] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Find Nearby Providers
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchRole('provider')}
                    className="min-h-[46px] px-5 rounded-xl border border-white/25 text-white font-medium text-sm hover:border-[#DFBC4F] hover:text-[#DFBC4F] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Join as Service Provider
                  </button>
                  <PWAInstallButton
                    variant="hero"
                    apkUrl={config.apkDownloadUrl}
                    label={lang === 'hi' ? 'ऐप डाउनलोड करें' : 'Download App'}
                  />
                </div>
              </div>
              <div className="lg:col-span-5 relative min-h-[240px] lg:min-h-full">
                <img
                  src={HERO_IMAGE}
                  alt="GUARD OF LIFE executive security specialist"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1426] via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#0B1426] lg:via-[#0B1426]/20 lg:to-transparent" />
              </div>
            </div>
          </section>

          {/* 4 Core Service Categories */}
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-xl sm:text-2xl text-[#0B1426]">
                  Service Categories
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  Transparent rates · {config.commissionPct}% platform fee · PSARA verification for security
                </p>
              </div>
              {selectedGroup !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGroup('all');
                    setSelectedCategory('');
                  }}
                  className="text-xs font-semibold text-[#9E7C16] hover:underline cursor-pointer"
                >
                  Show All Categories
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {GROUP_CARDS.map((card) => {
                const active = selectedGroup === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      setSelectedGroup(card.id);
                      setSelectedCategory('');
                      document
                        .getElementById('gol-providers')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className={`group text-left rounded-2xl overflow-hidden bg-white border transition-all cursor-pointer flex flex-col ${
                      active
                        ? 'border-[#C9A227] ring-1 ring-[#C9A227]'
                        : 'border-slate-200 hover:border-[#0B1426]/40'
                    }`}
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                      <img
                        src={CATEGORY_IMAGES[card.id]}
                        alt={card.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col">
                      <h3 className="font-display font-bold text-base text-[#0B1426]">
                        {card.title}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{card.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Front-Page App Download Section */}
            <div className="rounded-2xl bg-[#0B1426] text-white px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[#C9A227]/35">
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base sm:text-lg text-white">
                  {lang === 'hi'
                    ? 'GUARD OF LIFE ऐप अपने फ़ोन पर डाउनलोड करें'
                    : 'Get the GUARD OF LIFE App on Your Phone'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300">
                  {lang === 'hi'
                    ? 'Android और iPhone पर होम स्क्रीन से सीधे बुकिंग, लाइव चैट और SOS इस्तेमाल करें।'
                    : 'Instant home-screen access on Android and iPhone for bookings, live chat, and SOS.'}
                </p>
              </div>
              <PWAInstallButton
                variant="banner"
                apkUrl={config.apkDownloadUrl}
                label={lang === 'hi' ? 'ऐप डाउनलोड करें' : 'Download App'}
              />
            </div>

            {subCategories.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium cursor-pointer border ${
                    !selectedCategory
                      ? 'bg-[#0B1426] text-white border-[#0B1426]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-[#C9A227]'
                  }`}
                >
                  All {groupLabel(selectedGroup)}
                </button>
                {subCategories.map((sc) => (
                  <button
                    key={sc.slug}
                    type="button"
                    onClick={() => setSelectedCategory(sc.slug)}
                    className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium cursor-pointer border ${
                      selectedCategory === sc.slug
                        ? 'bg-[#0B1426] text-white border-[#0B1426]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-[#C9A227]'
                    }`}
                  >
                    {sc.name}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Search, Location Filters, Map/List Switch & Provider Grid */}
          <section
            id="gol-providers"
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5"
          >
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-5 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t(lang, 'searchPlaceholder')}
                    className="w-full min-h-[44px] pl-10 pr-3 rounded-lg border border-slate-200 text-sm focus:border-[#C9A227] focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3 flex gap-2">
                  <select
                    value={cityFilter}
                    onChange={(e) => {
                      setCityFilter(e.target.value);
                      setUserCoords(null);
                    }}
                    className="flex-1 min-h-[44px] px-3 rounded-lg border border-slate-200 text-sm bg-white"
                  >
                    <option value="All India">All India</option>
                    {cities.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={detectGps}
                    title="Detect my GPS location"
                    className="min-h-[44px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-[#0B1426] hover:border-[#C9A227] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Navigation className="w-3.5 h-3.5 text-[#9E7C16]" />
                    <span className="hidden sm:inline">{t(lang, 'useMyGps')}</span>
                  </button>
                </div>
                <div className="md:col-span-2">
                  <select
                    value={genderPref}
                    onChange={(e) => setGenderPref(e.target.value)}
                    aria-label="Provider gender preference"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 text-sm bg-white"
                  >
                    <option value="any">Any Gender</option>
                    <option value="male">Male Provider</option>
                    <option value="female">Female Provider</option>
                  </select>
                </div>
                <div className="md:col-span-2 flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`flex-1 min-h-[36px] text-xs font-semibold rounded-md cursor-pointer ${
                      viewMode === 'list' ? 'bg-white text-[#0B1426] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t(lang, 'listView')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('map')}
                    className={`flex-1 min-h-[36px] text-xs font-semibold rounded-md cursor-pointer ${
                      viewMode === 'map' ? 'bg-white text-[#0B1426] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t(lang, 'mapView')}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlineOnly}
                      onChange={(e) => setOnlineOnly(e.target.checked)}
                      className="w-4 h-4 accent-[#0B1426]"
                    />
                    <span>{t(lang, 'onlineOnly')}</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <span>Radius:</span>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      step={5}
                      value={radiusKm}
                      onChange={(e) => setRadiusKm(Number(e.target.value))}
                      className="w-24 accent-[#0B1426]"
                    />
                    <span className="font-mono tabular-nums text-[#0B1426]">{radiusKm} km</span>
                  </label>
                </div>
                <span className="text-slate-500">
                  {gpsStatus || `${providers.length} verified provider${providers.length === 1 ? '' : 's'} shown`}
                </span>
              </div>
            </div>

            {viewMode === 'map' ? (
              <LocationMap
                centerLat={centerLat}
                centerLng={centerLng}
                cityLabel={cityFilter === 'All India' ? 'India (centered on Mumbai)' : cityFilter}
                radiusKm={radiusKm}
                providers={providers}
                hasGps={Boolean(userCoords)}
                onSelectProvider={(p) => setBookingProvider(p)}
              />
            ) : loadingProviders ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-64 rounded-2xl bg-slate-200/70 animate-pulse" />
                ))}
              </div>
            ) : providers.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
                <h3 className="font-display font-semibold text-base text-[#0B1426]">
                  No verified providers match your filters
                </h3>
                <p className="text-xs text-slate-600">
                  Only Admin-verified providers (and PSARA-verified bodyguards) appear publicly. Try
                  widening your radius or choosing All India.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {providers.map((p) => (
                  <article
                    key={p.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4 hover:border-[#C9A227]/80 transition-colors"
                  >
                    <div className="flex items-start gap-3.5">
                      <img
                        src={p.avatarUrl}
                        alt={p.displayName}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-xl object-cover object-top shrink-0 bg-slate-100"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display font-bold text-base text-[#0B1426] truncate">
                            {p.displayName}
                          </h3>
                          <button
                            type="button"
                            onClick={() => toggleSave(p.id)}
                            aria-label={p.isSaved ? 'Remove saved provider' : 'Save provider'}
                            className="p-1.5 -mt-1 -mr-1 text-slate-400 hover:text-[#9E7C16] cursor-pointer"
                          >
                            <Bookmark
                              className={`w-4 h-4 ${p.isSaved ? 'fill-[#C9A227] text-[#C9A227]' : ''}`}
                            />
                          </button>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#9E7C16] shrink-0" />
                          <span className="truncate">
                            {verificationLabel(p.verificationTier, p.psaraLicenseStatus)}
                          </span>
                        </p>
                        <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 tabular-nums">
                          <Star className="w-3.5 h-3.5 text-[#C9A227] fill-[#C9A227] shrink-0" />
                          <span className="font-semibold text-[#0B1426]">
                            {p.ratingAvg > 0 ? p.ratingAvg.toFixed(1) : 'New'}
                          </span>
                          <span>({p.ratingCount})</span>
                          <span>·</span>
                          <span>{p.experienceYears} yrs exp</span>
                        </p>
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-3">
                      <p className="font-medium text-[#0B1426]">
                        {groupLabel(p.parentGroup)}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">
                          {p.city}
                          {p.distanceKm !== null ? ` · ${p.distanceKm.toFixed(1)} km away` : ''}
                        </span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {p.isOnline ? 'Available now' : 'Offline · Schedule ahead'} ·{' '}
                          {p.workingHours}
                        </span>
                      </p>
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                      <div>
                        <span className="font-mono font-bold text-base text-[#0B1426] tabular-nums">
                          {formatINR(p.hourlyRate)}
                        </span>
                        <span className="text-xs text-slate-500">/hr</span>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Day {formatINR(p.dailyRate)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBookingProvider(p)}
                        className="min-h-[42px] px-5 rounded-xl bg-[#0B1426] text-white text-xs font-semibold hover:bg-[#13223D] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {t(lang, 'bookNow')}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ── BOOKINGS TAB ── */}
      {activeTab === 'bookings' && (
        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display font-bold text-2xl text-[#0B1426]">My Bookings & Payments</h1>
              <p className="text-xs text-slate-600 mt-1">
                Track active requests, OTP start codes, transparent invoices, and payment status.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenChat('GUARD OF LIFE Support', 'support', null)}
              className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-xs font-semibold text-[#0B1426] flex items-center gap-2 cursor-pointer hover:bg-white"
            >
              <MessageSquare className="w-4 h-4 text-[#9E7C16]" /> Support Chat
            </button>
          </div>

          {!profile ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
              <p className="text-sm text-slate-600">Sign in to view your bookings, Start OTPs, and payment history.</p>
              <button
                type="button"
                onClick={signIn}
                className="px-6 py-3 rounded-xl bg-[#0B1426] text-white text-sm font-semibold cursor-pointer"
              >
                {t(lang, 'signIn')}
              </button>
            </div>
          ) : bookings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
              <p className="text-sm text-slate-600">You have no bookings yet.</p>
              <button
                type="button"
                onClick={() => onChangeTab('discover')}
                className="px-5 py-2.5 rounded-xl bg-[#0B1426] text-white text-xs font-semibold cursor-pointer"
              >
                Discover Nearby Providers
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {bookings.map((b) => {
                const prov = b.assignedProviders?.[0]?.provider;
                return (
                  <div
                    key={b.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          {b.bookingCode} · {b.scheduledStart.replace('T', ' ')} · {b.city}
                        </p>
                        <h3 className="font-display font-bold text-lg text-[#0B1426] mt-0.5">
                          {b.serviceCategory?.name || 'Service Booking'}
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {prov ? `Provider: ${prov.displayName}` : 'Provider assigned'} ·{' '}
                          {b.addressLabel}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className={`text-xs font-semibold ${statusColorClass(b.status)}`}>
                          {statusLabel(b.status)}
                        </p>
                        <p className="font-mono font-bold text-lg text-[#0B1426] tabular-nums mt-0.5">
                          {formatINR(b.totalAmount)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Fee {b.commissionPct}% · Tax {formatINR(b.taxAmount)} · {statusLabel(b.paymentStatus)}
                        </p>
                      </div>
                    </div>

                    {b.startOtpHint && (b.status === 'confirmed' || b.status === 'accepted') && (
                      <div className="px-4 py-2.5 rounded-xl bg-[#0B1426] text-white flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span>Share this Start OTP only after meeting your provider:</span>
                        <span className="font-mono text-base font-bold tracking-[0.2em] text-[#DFBC4F] tabular-nums">
                          {b.startOtpHint}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      {b.status === 'accepted' && (
                        <button
                          type="button"
                          onClick={() => handleConfirmBooking(b.id)}
                          className="min-h-[40px] px-4 rounded-lg bg-[#0B1426] text-white text-xs font-semibold cursor-pointer"
                        >
                          Confirm Booking
                        </button>
                      )}
                      {(b.status === 'accepted' || b.status === 'confirmed' || b.status === 'in_progress') &&
                        b.paymentStatus !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => handlePayOrder(b.id, b.paymentMethod)}
                            className="min-h-[40px] px-4 rounded-lg bg-[#C9A227] text-[#0B1426] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" /> Initialize Payment ({b.paymentMethod.toUpperCase()})
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() =>
                          onOpenChat(
                            prov ? prov.displayName : b.bookingCode,
                            'booking',
                            b.id,
                          )
                        }
                        className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 text-xs font-medium text-[#0B1426] flex items-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Chat
                      </button>
                      {b.status === 'completed' && prov && (
                        <button
                          type="button"
                          onClick={() =>
                            setReviewDraft({
                              bookingId: b.id,
                              providerId: prov.id,
                              targetUserId: prov.userId,
                              rating: 5,
                              comment: '',
                            })
                          }
                          className="min-h-[40px] px-3.5 rounded-lg border border-[#C9A227] text-xs font-medium text-[#0B1426] cursor-pointer"
                        >
                          Leave Review
                        </button>
                      )}
                      {(b.status === 'requested' || b.status === 'accepted' || b.status === 'confirmed') && (
                        <button
                          type="button"
                          onClick={() => handleCancelBooking(b.id)}
                          className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 text-xs font-medium text-red-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleReportSafety(b)}
                        className="min-h-[40px] px-3 rounded-lg text-xs text-slate-600 hover:text-red-700 flex items-center gap-1 cursor-pointer ml-auto"
                      >
                        <Flag className="w-3.5 h-3.5" /> Report
                      </button>
                      {(b.status === 'confirmed' || b.status === 'in_progress') && (
                        <button
                          type="button"
                          onClick={() => onOpenSos(b.id, `${b.addressLabel}, ${b.city}`)}
                          className="min-h-[40px] px-3 rounded-lg bg-red-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          SOS
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {reviewDraft && (
            <form
              onSubmit={submitReview}
              className="bg-white border border-[#C9A227] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display font-bold text-base text-[#0B1426]">Rate Your Provider</h3>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReviewDraft({ ...reviewDraft, rating: r })}
                    className={`min-h-[40px] min-w-[40px] rounded-lg border cursor-pointer font-mono ${
                      reviewDraft.rating >= r
                        ? 'bg-[#0B1426] text-[#DFBC4F] border-[#0B1426]'
                        : 'border-slate-200 text-slate-500'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <textarea
                value={reviewDraft.comment}
                onChange={(e) => setReviewDraft({ ...reviewDraft, comment: e.target.value })}
                rows={2}
                placeholder="Share professional feedback..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#0B1426] text-white text-xs font-semibold cursor-pointer"
                >
                  Submit Review
                </button>
                <button
                  type="button"
                  onClick={() => setReviewDraft(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {payments.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 font-display font-semibold text-sm text-[#0B1426]">
                Payment Ledger
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="text-left px-4 py-2.5 font-medium">Reference</th>
                      <th className="text-left px-4 py-2.5 font-medium">Description</th>
                      <th className="text-left px-4 py-2.5 font-medium">Status</th>
                      <th className="text-right px-4 py-2.5 font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.map((tx) => (
                      <tr key={tx.id}>
                        <td className="px-4 py-2.5 font-mono text-slate-700">{tx.referenceCode}</td>
                        <td className="px-4 py-2.5 text-slate-700">{tx.description}</td>
                        <td className={`px-4 py-2.5 font-medium ${statusColorClass(tx.status)}`}>
                          {statusLabel(tx.status)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                          {formatINR(tx.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ── SAVED TAB ── */}
      {activeTab === 'saved' && (
        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-5">
          <h1 className="font-display font-bold text-2xl text-[#0B1426]">Saved Providers</h1>
          {!profile ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">Sign in to bookmark trusted security specialists and assistants.</p>
              <button
                type="button"
                onClick={signIn}
                className="px-5 py-2.5 rounded-xl bg-[#0B1426] text-white text-sm font-semibold cursor-pointer"
              >
                Sign In
              </button>
            </div>
          ) : savedList.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <Heart className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm text-slate-600">No saved providers yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {savedList.map((p) => (
                <div key={p.id} className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-4">
                  <img
                    src={p.avatarUrl}
                    alt={p.displayName}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-xl object-cover object-top"
                  />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-display font-bold text-sm text-[#0B1426] truncate">
                      {p.displayName}
                    </h3>
                    <p className="text-xs text-slate-600 truncate">
                      {p.city} · {formatINR(p.hourlyRate)}/hr
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBookingProvider(p)}
                    className="min-h-[40px] px-4 rounded-lg bg-[#0B1426] text-white text-xs font-semibold cursor-pointer"
                  >
                    Book
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── PROFILE & CUSTOMER REGISTRATION TAB ── */}
      {activeTab === 'profile' && (
        <section className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div>
            <h1 className="font-display font-bold text-2xl text-[#0B1426]">
              Customer Profile & Settings
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              Manage your 18+ identity details, emergency contact, language, app download, and DPDP Act privacy controls.
            </p>
          </div>

          {/* Dedicated In-Settings App & APK Download Card */}
          <div className="bg-[#0B1426] text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[#C9A227]/35">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#C9A227]/15 border border-[#C9A227]/40 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5 text-[#DFBC4F]" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display font-bold text-base text-white">
                  {lang === 'hi' ? 'Android ऐप / APK डाउनलोड' : 'Android App & APK Download'}
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {config.apkDownloadUrl
                    ? lang === 'hi'
                      ? 'सीधे GUARD OF LIFE की Android .APK फ़ाइल डाउनलोड करें और इंस्टॉल करें।'
                      : 'Direct Android .APK download is enabled and ready to install on your phone.'
                    : lang === 'hi'
                      ? 'अपने फ़ोन पर सीधे ऐप इंस्टॉल करें। Admin → Config & Cities से .APK लिंक सेट करने पर यहाँ सीधा Download APK बटन चालू हो जाएगा।'
                      : 'Install GUARD OF LIFE directly to your phone. Once an Admin adds the signed .APK link in Admin → Config & Cities, this button switches to a direct APK download.'}
                </p>
              </div>
            </div>
            <PWAInstallButton
              variant="settings"
              apkUrl={config.apkDownloadUrl}
              showWhenInstalled
              label={lang === 'hi' ? 'ऐप डाउनलोड करें' : 'Download App'}
            />
          </div>

          {profile && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onChangeTab('bookings')}
                className="min-h-[40px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0B1426] cursor-pointer"
              >
                My Orders & Booking History
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('saved')}
                className="min-h-[40px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0B1426] cursor-pointer"
              >
                Saved Providers
              </button>
              {profile.role === 'provider' && (
                <button
                  type="button"
                  onClick={() => onSwitchRole('provider')}
                  className="min-h-[40px] px-4 rounded-xl border border-[#C9A227] text-xs font-semibold text-[#0B1426] cursor-pointer"
                >
                  Provider Dashboard & KYC
                </button>
              )}
              {profile.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onSwitchRole('admin')}
                  className="min-h-[40px] px-4 rounded-xl bg-[#C9A227] text-xs font-semibold text-[#0B1426] cursor-pointer"
                >
                  Owner Admin Console
                </button>
              )}
            </div>
          )}

          {!profile ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
              <p className="text-sm text-slate-600">
                Sign in with Google or Email OTP to view your profile, booking history, and orders.
              </p>
              <button
                type="button"
                onClick={signIn}
                className="px-6 py-3 rounded-xl bg-[#0B1426] text-white text-sm font-semibold cursor-pointer"
              >
                {t(lang, 'signIn')}
              </button>
            </div>
          ) : (
            <form
              onSubmit={submitRegistration}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
            >
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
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
                      : 'Pending — click the link sent to your email inbox to verify.'}
                  </p>
                </div>
                {!(firebaseUser?.emailVerified || profile.emailVerified) && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await sendVerificationEmail();
                          setRegNotice('Verification link resent to your email inbox.');
                        } catch {
                          setRegNotice('Please wait a moment before requesting another link.');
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
                        setRegNotice('Email verification status refreshed.');
                      }}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-300 text-[#0B1426] text-[11px] font-semibold cursor-pointer"
                    >
                      Refresh
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0B1426] mb-1">Full Name</label>
                  <input
                    required
                    value={regForm.fullName}
                    onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                    Mobile Number (India +91)
                  </label>
                  <input
                    required
                    value={regForm.mobile}
                    onChange={(e) => setRegForm({ ...regForm, mobile: e.target.value })}
                    placeholder="9876543210"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                  <p className="text-[11px] mt-1 text-slate-500">
                    {profile.mobileVerified
                      ? 'Mobile OTP verified.'
                      : 'Active verification uses Email (free). Optional SMS OTP can be connected later.'}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1426] mb-1">Gender</label>
                  <select
                    value={regForm.gender}
                    onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1426] mb-1">Preferred Language</label>
                  <select
                    value={regForm.preferredLanguage}
                    onChange={(e) => {
                      const next = e.target.value;
                      setRegForm({ ...regForm, preferredLanguage: next });
                      if (next === 'en' || next === 'hi') onChangeLang(next);
                    }}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} ({l.nativeLabel})
                      </option>
                    ))}
                    <option disabled>— Coming Soon —</option>
                    {EXTENSIBLE_LANGUAGES.map((l) => (
                      <option key={l} disabled value={l.toLowerCase()}>
                        {l} (Extensible Pack)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1426] mb-1">City</label>
                  <select
                    value={regForm.city}
                    onChange={(e) => setRegForm({ ...regForm, city: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {cities.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1426] mb-1">Area / Locality</label>
                  <input
                    required
                    value={regForm.area}
                    onChange={(e) => setRegForm({ ...regForm, area: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                    Trusted Emergency Contact Name
                  </label>
                  <input
                    value={regForm.emergencyContactName}
                    onChange={(e) => setRegForm({ ...regForm, emergencyContactName: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1426] mb-1">
                    Trusted Emergency Contact Phone
                  </label>
                  <input
                    value={regForm.emergencyContactPhone}
                    onChange={(e) => setRegForm({ ...regForm, emergencyContactPhone: e.target.value })}
                    placeholder="Stored masked on server"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 text-xs text-slate-700">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={regForm.isAdultConfirmed}
                    onChange={(e) => setRegForm({ ...regForm, isAdultConfirmed: e.target.checked })}
                    className="w-4 h-4 accent-[#0B1426]"
                  />
                  <span>I confirm that I am at least 18 years old.</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={regForm.consentGiven}
                    onChange={(e) => setRegForm({ ...regForm, consentGiven: e.target.checked })}
                    className="w-4 h-4 accent-[#0B1426]"
                  />
                  <span>
                    I consent to GUARD OF LIFE processing my details per the Privacy Policy (DPDP Act 2023).
                  </span>
                </label>
              </div>

              {regNotice && (
                <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-[#0B1426] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{regNotice}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  className="min-h-[44px] px-6 rounded-xl bg-[#0B1426] text-white text-sm font-semibold cursor-pointer"
                >
                  Save Registration Details
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Privacy & Legal Policies
                </button>
                <button
                  type="button"
                  onClick={requestDataDeletion}
                  className="min-h-[44px] px-4 rounded-xl text-xs font-medium text-red-700 hover:underline cursor-pointer ml-auto"
                >
                  {profile.dataDeletionRequested ? 'Deletion Request Submitted' : 'Request Data Deletion'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <BookingModal
        open={Boolean(bookingProvider)}
        onClose={() => setBookingProvider(null)}
        provider={bookingProvider}
        categories={categories}
        config={config}
        defaultCity={cityFilter === 'All India' ? 'Mumbai' : cityFilter}
        defaultLat={centerLat}
        defaultLng={centerLng}
        onBooked={() => {
          setFeedback('Booking request created! Open Bookings to track provider acceptance.');
          onChangeTab('bookings');
        }}
      />
    </div>
  );
}
