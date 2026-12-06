import { useEffect, useState } from "react";
import { Download, Share, X, Plus } from "lucide-react";
import { useCookieBannerOpen } from "../lib/adsConsent";

const DISMISS_KEY = "pn_install_dismissed";

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    (window.navigator as any).standalone === true
  );
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

/**
 * Dismissible "install / add to home screen" reminder. Works on both platforms:
 *  • Android/Chromium — uses the captured `beforeinstallprompt` event to fire the
 *    native install dialog.
 *  • iOS Safari — that event never fires, so we show the manual "Share → Add to
 *    Home Screen" steps instead (the only way to install a PWA on iOS).
 * Hidden once installed (standalone) or after the user dismisses it (remembered
 * in localStorage). Phone-focused: it stays out of the way on desktop.
 */
export function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [visible, setVisible] = useState(false);
  const [showIosSteps, setShowIosSteps] = useState(false);
  const cookieBannerOpen = useCookieBannerOpen();

  useEffect(() => {
    if (isStandalone()) return;
    if (localStorage.getItem(DISMISS_KEY) === "1") return;

    // iOS can't use beforeinstallprompt — offer the manual steps right away.
    if (isIos()) {
      setVisible(true);
      return;
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    const onInstalled = () => dismiss();
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setVisible(false);
    setShowIosSteps(false);
  };

  const handleInstall = async () => {
    if (isIos()) {
      setShowIosSteps((s) => !s);
      return;
    }
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } catch {}
    setDeferredPrompt(null);
    dismiss();
  };

  // Waits for the cookie banner, which sits in the same corner on phones.
  if (!visible || cookieBannerOpen) return null;

  return (
    // Sits above the phone tab bar in AppLayout.
    <div className="fixed bottom-16 inset-x-0 z-50 p-3 lg:hidden pointer-events-none">
      <div className="pointer-events-auto mx-auto max-w-md bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 rounded-2xl shadow-2xl p-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-500/10 text-brand-500 flex items-center justify-center shrink-0">
            <Download size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-ink-900 dark:text-ink-100">
              Add PitchNest to your phone
            </p>
            <p className="text-xs text-ink-500 dark:text-ink-400 mt-0.5">
              Install the app for a faster, full-screen experience.
            </p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss"
            className="text-ink-400 hover:text-ink-600 dark:hover:text-ink-200 shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {showIosSteps ? (
          <div className="mt-3 text-xs text-ink-600 dark:text-ink-300 space-y-2 border-t border-ink-100 dark:border-ink-800 pt-3">
            <p className="flex items-center gap-2">
              <span className="font-bold">1.</span> Tap the Share icon
              <Share size={14} className="inline text-brand-500" /> in your browser
              bar.
            </p>
            <p className="flex items-center gap-2">
              <span className="font-bold">2.</span> Choose “Add to Home Screen”
              <Plus size={14} className="inline text-brand-500" />.
            </p>
            <p className="flex items-center gap-2">
              <span className="font-bold">3.</span> Tap “Add”. Done!
            </p>
          </div>
        ) : (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={handleInstall}
              className="flex-1 py-2.5 bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold rounded-xl transition-colors"
            >
              {isIos() ? "How to install" : "Install app"}
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="px-4 py-2.5 text-ink-500 dark:text-ink-400 text-sm font-bold rounded-xl hover:bg-ink-50 dark:hover:bg-ink-800 transition-colors"
            >
              Not now
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
