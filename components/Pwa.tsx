"use client";

import { useEffect } from "react";
import { Button, Card } from "@/components/ui";
import { install, startOffline, useInstallState } from "@/lib/pwa";

/** Mounted once in the root layout. Renders nothing. */
export function Offline() {
  useEffect(() => startOffline(), []);
  return null;
}

export function InstallCard() {
  const state = useInstallState();
  return (
    <Card>
      <h2 className="font-extrabold">Install on this device</h2>
      {state === "installed" ? (
        <p className="text-sm text-ink-soft">Installed. It opens from your home screen and works without internet.</p>
      ) : (
        <>
          <p className="text-sm text-ink-soft">Put Board Prep on your home screen. It opens full screen and keeps working without internet.</p>
          {state === "can_install" && (
            <Button className="mt-2" onClick={() => void install()}>
              Install
            </Button>
          )}
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">
            <li>
              <b>Samsung Internet:</b> menu (☰) → Add to → Home screen.
            </li>
            <li>
              <b>Chrome:</b> menu (⋮) → Add to Home screen → Install.
            </li>
          </ul>
        </>
      )}
    </Card>
  );
}
