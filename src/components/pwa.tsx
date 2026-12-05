"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/** Registers the service worker once, in production only. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
  }, []);
  return null;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Platform = "ios" | "android" | "desktop";

function subscribeNoop() {
  return () => undefined;
}

function readEnv(): string {
  const ua = navigator.userAgent;
  // iPadOS reports itself as Mac; touch support gives it away.
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const platform: Platform = ios ? "ios" : /android/i.test(ua) ? "android" : "desktop";
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return `${platform}|${standalone ? 1 : 0}`;
}

/** Platform + "already installed?" — read on the client only, so the server render shows nothing. */
function useInstallEnv(): { platform: Platform; standalone: boolean } | null {
  const v = useSyncExternalStore(subscribeNoop, readEnv, () => "");
  if (!v) return null;
  const [platform, standalone] = v.split("|");
  return { platform: platform as Platform, standalone: standalone === "1" };
}

const DISMISS_KEY = "cl_install_dismissed";

/**
 * "Install the app" card. Android/Chrome: one-tap install via the browser prompt.
 * iPhone/iPad: Safari has no prompt, so show the Share → Add to Home Screen steps.
 * Hidden when already running as an installed app.
 */
export function InstallCard({ dismissible = false }: { dismissible?: boolean }) {
  const env = useInstallEnv();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    if (!dismissible || typeof window === "undefined") return false;
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!env || env.standalone || installed || dismissed) return null;
  if (dismissible && env.platform === "desktop" && !deferred) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* private mode */
    }
  };

  return (
    <div className="install-card" role="region" aria-label="Install Criterium Lab">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="" width={44} height={44} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong>Install Criterium Lab</strong>
        {deferred ? (
          <p>Add it to your home screen — opens full-screen like a normal app.</p>
        ) : env.platform === "ios" ? (
          <p>
            In Safari, tap <ShareIcon /> <b>Share</b>, then <b>Add to Home Screen</b>.
          </p>
        ) : env.platform === "android" ? (
          <p>
            In Chrome, tap <b>⋮</b> then <b>Add to Home screen</b> / <b>Install app</b>.
          </p>
        ) : (
          <p>Open this page on your phone to install it to your home screen.</p>
        )}
      </div>
      {deferred && (
        <button
          className="btn btn-strava"
          style={{ padding: "8px 14px", fontSize: "0.88rem" }}
          onClick={async () => {
            await deferred.prompt();
            const { outcome } = await deferred.userChoice;
            if (outcome === "accepted") setInstalled(true);
            setDeferred(null);
          }}
        >
          Install
        </button>
      )}
      {dismissible && (
        <button className="install-close" aria-label="Dismiss" onClick={dismiss}>
          ×
        </button>
      )}
    </div>
  );
}

function ShareIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ verticalAlign: "-2px" }} aria-hidden>
      <path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
