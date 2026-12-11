"use client";

// Install prompt and service worker set-up. The browser offers "install" at a moment of its own
// choosing, so the offer is caught here as soon as the app loads and kept for the Settings button.

import { useSyncExternalStore } from "react";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let offer: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as InstallEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    installed = true;
    emit();
  });
}

export type InstallState = "installed" | "can_install" | "manual";

function state(): InstallState {
  if (installed || window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true) return "installed";
  return offer ? "can_install" : "manual";
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    state,
    () => "manual" as const,
  );
}

export async function install(): Promise<boolean> {
  if (!offer) return false;
  const e = offer;
  await e.prompt();
  const { outcome } = await e.userChoice;
  offer = null;
  emit();
  return outcome === "accepted";
}

const BUILD = process.env.NEXT_PUBLIC_BUILD ?? "dev";
const idle = (fn: () => void) => ("requestIdleCallback" in window ? window.requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 2000));

/** Registers the service worker and asks it to save every screen for offline use. Production only. */
export function startOffline(): void {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  const ready = async () => {
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const save = () => {
      if (!navigator.onLine) return;
      (reg.active ?? navigator.serviceWorker.controller)?.postMessage({ type: "precache", build: BUILD });
      // Charts load on demand; fetching them once now puts them in the offline copy too.
      void import("@/components/charts/LineChart").catch(() => undefined);
      void import("@/components/charts/StackedBars").catch(() => undefined);
    };
    // The very first time, wait until the worker has taken charge of this page.
    if (navigator.serviceWorker.controller) idle(save);
    else navigator.serviceWorker.addEventListener("controllerchange", () => idle(save), { once: true });
    window.addEventListener("online", save);
    // Ask the browser not to clear her data when the tablet runs low on space.
    void navigator.storage?.persist?.().catch(() => undefined);
  };
  if (document.readyState === "complete") void ready().catch(() => undefined);
  else window.addEventListener("load", () => void ready().catch(() => undefined), { once: true });
}
