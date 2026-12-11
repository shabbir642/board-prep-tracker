"use client";

import type { ComponentType } from "react";
import { useReady } from "@/lib/store";

/**
 * Renders a screen only once her data is loaded from the tablet. The server (and the first
 * hydration pass) render nothing for it, so there is never a mismatch between the two.
 */
export function whenReady<P extends object>(Screen: ComponentType<P>): ComponentType<P> {
  function Ready(props: P) {
    return useReady() ? <Screen {...props} /> : null;
  }
  Ready.displayName = `whenReady(${Screen.displayName ?? Screen.name})`;
  return Ready;
}
