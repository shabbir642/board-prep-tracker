"use client";

import dynamic from "next/dynamic";

const Loading = () => <div className="h-36 animate-pulse rounded-xl bg-surface-2" aria-hidden="true" />;

// Charts are split out of the main bundle and fetched only when a screen shows one.
export const LineChart = dynamic(() => import("./LineChart"), { ssr: false, loading: Loading });
export const StackedBars = dynamic(() => import("./StackedBars"), { ssr: false, loading: Loading });
