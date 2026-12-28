import { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  Calendar,
  Compass,
  LogOut,
  ShieldAlert,
  User,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { useRealtime } from './hooks/useRealtime.ts';
import { t, type LanguageCode } from './lib/i18n.ts';
import { GuardLogo } from './components/Logo.tsx';
import { CustomerApp } from './components/CustomerApp.tsx';
import { ProviderApp } from './components/ProviderApp.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { SosModal } from './components/SosModal.tsx';
import { ChatDrawer } from './components/ChatDrawer.tsx';
import { LegalModal } from './components/LegalModal.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { OnboardingPermissionsModal } from './components/OnboardingPermissionsModal.tsx';
import { sendVerificationEmail } from './lib/firebase.ts';
import type {
  AppInterface,
  IntegrationStatus,
  PlatformConfig,
  ServiceCategory,
  ServiceCity,
} from './lib/types.ts';

function GuardShell() {
  const {
    firebaseUser,
    profile,
    signIn,
    signOutUser,
    authError,
    clearAuthError,
    authModalOpen,
    closeAuthModal,
    refreshProfile,
    reloadVerificationStatus,
  } = useAuth();
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [appMode, setAppMode] = useState<AppInterface>('customer');
  const [customerTab, setCustomerTab] = useState<string>('discover');
  const [lang, setLang] = useState<LanguageCode>('en');
  const [splashVisible, setSplashVisible] = useState(true);

  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [cities, setCities] = useState<ServiceCity[]>([]);
  const [config, setConfig] = useState<PlatformConfig>({
    commissionPct: 18,
    gstPct: 18,
    cancellationFeePct: 10,
    psaraRequiredForSecurity: true,
    emergencyHotline: '112',
    apkDownloadUrl: '',
  });
  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    database: true,
    auth: true,
    googleMaps: false,
    razorpay: false,
    cashfree: false,
    smsOtp: false,
    fcmPush: false,
    policeDispatchApi: false,
  });

  const [sosState, setSosState] = useState<{ open: boolean; bookingId?: number | null; city?: string }>({
    open: false,
  });
  const [chatState, setChatState] = useState<{
    open: boolean;
    title: string;
    channel: 'booking' | 'support';
    bookingId?: number | null;
  }>({ open: false, title: '', channel: 'support' });
  const [legalState, setLegalState] = useState<{ open: boolean; tab: string }>({
    open: false,
    tab: 'privacy',
  });
  const [realtimeTick, setRealtimeTick] = useState(0);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/bootstrap');
      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories ?? []);
        setCities(data.cities ?? []);
        if (data.config) setConfig(data.config);
        if (data.integrations) setIntegrations(data.integrations);
      }
    } catch (err) {
      console.error('Failed to load bootstrap data:', err);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
    const timer = window.setTimeout(() => setSplashVisible(false), 950);
    return () => window.clearTimeout(timer);
  }, [loadBootstrap]);

  useRealtime((evt) => {
    if (
      evt.event.startsWith('booking:') ||
      evt.event.startsWith('sos:') ||
      evt.event.startsWith('provider:') ||
      evt.event.startsWith('admin:')
    ) {
      setRealtimeTick((n) => n + 1);
    }
  }, true);

  // Clean branded splash screen (brief, zero blocking delay)
  if (splashVisible) {
    return (
      <div className="min-h-screen bg-[#0B1426] flex flex-col items-center justify-center gap-4 text-white px-6">
        <GuardLogo variant="light" />
        <p className="text-xs tracking-[0.14em] uppercase text-[#DFBC4F] text-center">
          Your Safety. Your Support. Your Companion.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FB]">
      {/* Strict 3-Zone Single-Line Top Bar */}
      <header className="sticky top-0 z-40 h-16 bg-[#0B1426] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => {
              setAppMode('customer');
              setCustomerTab('discover');
            }}
            className="cursor-pointer whitespace-nowrap shrink-0"
          >
            <GuardLogo variant="light" compact />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => setAppMode('customer')}
              className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                appMode === 'customer' ? 'text-[#DFBC4F]' : 'hover:text-white'
              }`}
            >
              {t(lang, 'customerApp')}
            </button>
            <button
              type="button"
              onClick={() => setAppMode('provider')}
              className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                appMode === 'provider' ? 'text-[#DFBC4F]' : 'hover:text-white'
              }`}
            >
              {t(lang, 'providerApp')}
            </button>
            <button
              type="button"
              onClick={() => setAppMode('admin')}
              className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                appMode === 'admin' ? 'text-[#DFBC4F]' : 'hover:text-white'
              }`}
            >
              {t(lang, 'adminPanel')}
            </button>
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
              className="whitespace-nowrap shrink-0 text-xs text-slate-300 hover:text-white cursor-pointer"
            >
              {lang === 'en' ? 'हिन्दी' : 'English'}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSosState({ open: true, bookingId: null, city: profile?.city })}
              className="min-h-[38px] px-3 rounded-lg bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-red-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>SOS</span>
            </button>
            {profile ? (
              <button
                type="button"
                onClick={signOutUser}
                title={`Signed in as ${profile.email}`}
                className="min-h-[38px] px-3 rounded-lg border border-white/20 text-xs font-medium text-white hover:border-[#DFBC4F] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t(lang, 'signOut')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={signIn}
                className="min-h-[38px] px-4 rounded-lg bg-[#C9A227] text-[#0B1426] text-xs font-semibold hover:bg-[#DFBC4F] cursor-pointer whitespace-nowrap shrink-0"
              >
                {t(lang, 'signIn')}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Interface Switcher Row (compact, only on <md screens) */}
      <div className="md:hidden bg-[#13223D] text-white px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-medium">
        <div className="flex items-center gap-1">
          {(
            [
              ['customer', 'Customer'],
              ['provider', 'Provider'],
              ['admin', 'Admin'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAppMode(id)}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                appMode === id ? 'bg-[#C9A227] text-[#0B1426] font-semibold' : 'text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
          className="text-slate-200 cursor-pointer"
        >
          {lang === 'en' ? 'हिन्दी' : 'EN'}
        </button>
      </div>

      {authError && (
        <div className="bg-red-50 border-b border-red-200 text-red-900 px-4 py-2 text-xs flex justify-between items-center">
          <span>{authError}</span>
          <button type="button" onClick={clearAuthError} className="font-semibold cursor-pointer">
            Close
          </button>
        </div>
      )}

      {firebaseUser && !firebaseUser.emailVerified && !profile?.emailVerified && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-950 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            Please verify your email (<strong>{firebaseUser.email}</strong>) using the link sent to
            your inbox.
            {verifyMsg ? ` · ${verifyMsg}` : ''}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                try {
                  await sendVerificationEmail();
                  setVerifyMsg('Link resent.');
                } catch {
                  setVerifyMsg('Wait a moment before resending.');
                }
              }}
              className="font-semibold underline cursor-pointer"
            >
              Resend Link
            </button>
            <button
              type="button"
              onClick={async () => {
                await reloadVerificationStatus();
                setVerifyMsg('Status refreshed.');
              }}
              className="font-semibold text-[#0B1426] underline cursor-pointer"
            >
              I Verified — Refresh
            </button>
          </div>
        </div>
      )}

      {/* Active Interface */}
      <main className="flex-1">
        {appMode === 'customer' && (
          <CustomerApp
            lang={lang}
            onChangeLang={setLang}
            categories={categories}
            cities={cities}
            config={config}
            activeTab={customerTab}
            onChangeTab={setCustomerTab}
            onOpenChat={(title, channel, bookingId) =>
              setChatState({ open: true, title, channel, bookingId })
            }
            onOpenSos={(bookingId, city) => setSosState({ open: true, bookingId, city })}
            onOpenLegal={(tab) => setLegalState({ open: true, tab: tab || 'privacy' })}
            onSwitchRole={(role) => setAppMode(role)}
            realtimeTick={realtimeTick}
          />
        )}

        {appMode === 'provider' && (
          <ProviderApp
            categories={categories}
            cities={cities}
            config={config}
            onOpenChat={(title, channel, bookingId) =>
              setChatState({ open: true, title, channel, bookingId })
            }
            onOpenSos={(bookingId, city) => setSosState({ open: true, bookingId, city })}
            realtimeTick={realtimeTick}
          />
        )}

        {appMode === 'admin' && (
          <AdminDashboard
            integrations={integrations}
            onConfigUpdated={loadBootstrap}
            realtimeTick={realtimeTick}
          />
        )}
      </main>

      {/* Clean Minimal Footer */}
      {appMode !== 'admin' && (
        <footer className="bg-[#0B1426] text-slate-400 border-t border-white/10 px-4 sm:px-6 py-8 pb-24 lg:pb-8">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
            <div className="space-y-1">
              <GuardLogo variant="light" compact />
              <p className="text-slate-400">
                Your Safety. Your Support. Your Companion. · India Operations
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <PWAInstallButton variant="footer" apkUrl={config.apkDownloadUrl} />
              {[
                ['privacy', 'Privacy (DPDP)'],
                ['psara', 'PSARA Notice'],
                ['companion', 'Code of Conduct'],
                ['refund', 'Refund Policy'],
                ['terms', 'Terms'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLegalState({ open: true, tab: id })}
                  className="hover:text-[#DFBC4F] cursor-pointer whitespace-nowrap"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </footer>
      )}

      <OfflineIndicator />

      {/* Mobile Bottom Tab Bar (Customer App) */}
      {appMode === 'customer' && (
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 pb-safe bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center">
          {(
            [
              ['discover', t(lang, 'discover'), Compass],
              ['bookings', t(lang, 'bookings'), Calendar],
              ['saved', t(lang, 'saved'), Bookmark],
              ['profile', t(lang, 'profile'), User],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = customerTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setCustomerTab(id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                  active ? 'text-[#0B1426]' : 'text-slate-500'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-[#C9A227]' : ''}`} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <SosModal
        open={sosState.open}
        onClose={() => setSosState({ open: false })}
        activeBookingId={sosState.bookingId}
        cityLabel={sosState.city}
      />

      <ChatDrawer
        open={chatState.open}
        onClose={() => setChatState((s) => ({ ...s, open: false }))}
        title={chatState.title}
        channel={chatState.channel}
        bookingId={chatState.bookingId}
      />

      <LegalModal
        open={legalState.open}
        onClose={() => setLegalState((s) => ({ ...s, open: false }))}
        initialTab={legalState.tab}
      />

      <AuthModal
        open={authModalOpen}
        onClose={closeAuthModal}
        onAuthenticated={refreshProfile}
        onOpenLegal={(tab) => setLegalState({ open: true, tab })}
      />

      <OnboardingPermissionsModal onOpenLegal={(tab) => setLegalState({ open: true, tab })} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <GuardShell />
    </AuthProvider>
  );
}
