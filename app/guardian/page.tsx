"use client";

import { Devices } from "@/components/Devices";
import { whenReady } from "@/components/ready";
import { PageTitle } from "@/components/ui";
import { useSettings } from "@/lib/settings";

function GuardianHome() {
  const s = useSettings();
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-4">
      <PageTitle title={s.name ? `${s.name}'s board prep` : "Board prep"} sub="You can see her progress here. Only she can change it." />
      <Devices />
    </main>
  );
}

export default whenReady(GuardianHome);
