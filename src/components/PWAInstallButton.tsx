import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallButtonProps {
  variant?: 'hero' | 'banner' | 'footer' | 'settings';
  label?: string;
  apkUrl?: string;
  showWhenInstalled?: boolean;
}

const ENV_APK_URL = (import.meta.env.VITE_APK_DOWNLOAD_URL as string | undefined)?.trim() || '';

function getSafeApkUrl(url: string): string {
  const trimmed = url.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')
    ? trimmed
    : '';
}

export function PWAInstallButton({
  variant = 'hero',
  label = 'Download App',
  apkUrl,
  showWhenInstalled = false,
}: PWAInstallButtonProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const safeApkUrl = getSafeApkUrl(apkUrl || ENV_APK_URL);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled && !showWhenInstalled && !safeApkUrl) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'banner'
      ? 'min-h-[48px] px-6 rounded-xl bg-[#C9A227] text-[#0B1426] font-semibold text-sm hover:bg-[#DFBC4F] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-2 shrink-0'
      : variant === 'settings'
        ? 'min-h-[44px] px-5 rounded-xl bg-[#C9A227] text-[#0B1426] font-semibold text-sm hover:bg-[#DFBC4F] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-2 shrink-0'
        : variant === 'hero'
          ? 'min-h-[46px] px-5 rounded-xl border border-[#DFBC4F] bg-[#DFBC4F]/10 text-[#DFBC4F] font-semibold text-sm hover:bg-[#DFBC4F]/20 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2'
          : 'text-xs text-[#DFBC4F] hover:underline cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5';

  if (safeApkUrl) {
    return (
      <a href={safeApkUrl} download target="_blank" rel="noopener noreferrer" className={buttonClass}>
        <Download className={variant === 'footer' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        <span>Download APK</span>
      </a>
    );
  }

  if (isInstalled && showWhenInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 whitespace-nowrap">
        <Smartphone className="w-3.5 h-3.5" />
        <span>App Installed</span>
      </span>
    );
  }

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass}>
        <Download className={variant === 'footer' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070E1C]/75 backdrop-blur-sm p-4 text-left">
          <div className="w-full max-w-md bg-white text-[#0B1426] rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0B1426] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[#DFBC4F]" />
                <h3 className="font-display font-bold text-base">Install GUARD OF LIFE</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
              {isIOS ? (
                <p>
                  On <strong>iPhone / iPad (Safari)</strong>: tap the <strong>Share</strong> button
                  in the toolbar, then scroll down and select <strong>Add to Home Screen</strong>.
                </p>
              ) : (
                <p>
                  On <strong>Android (Chrome)</strong>: open the browser menu (<strong>⋮</strong>)
                  in the top corner and tap <strong>Install app</strong> or{' '}
                  <strong>Add to Home screen</strong>.
                </p>
              )}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Need a standalone <strong>.APK / .AAB</strong> file for Play Store? Publish this app
                to an HTTPS domain first, then wrap that URL with <strong>PWABuilder</strong>,{' '}
                <strong>Bubblewrap (TWA)</strong>, or <strong>Capacitor</strong>.
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#0B1426] text-white font-semibold text-sm cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
