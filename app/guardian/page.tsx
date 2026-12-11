"use client";

import { Devices } from "@/components/Devices";
import { AlertCards } from "@/components/guardian/Alerts";
import { NudgeBox } from "@/components/guardian/NudgeBox";
import { TestsSummary } from "@/components/guardian/TestsSummary";
import { Glance, HabitsSection, PracticeSection, SubjectsSection, SundaySection } from "@/components/guardian/Sections";
import { whenReady } from "@/components/ready";
import { PageTitle } from "@/components/ui";
import { useGuardianView, useServerHabits } from "@/lib/guardianData";
import { useSyncState } from "@/lib/sync";

function GuardianHome() {
  const v = useGuardianView(useServerHabits());
  const sync = useSyncState();
  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-5">
      <PageTitle
        title={v.name ? `${v.name}'s board prep` : "Board prep"}
        sub={`You can see her progress here. Only she can change it.${sync.phase === "offline" ? " You're offline, so this may be a little old." : ""}`}
      />
      <div className="space-y-3">
        <AlertCards />
        <Glance v={v} />
        <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
          <div className="min-w-0 space-y-3">
            <NudgeBox v={v} />
            <SundaySection v={v} />
            <SubjectsSection v={v} />
          </div>
          <div className="min-w-0 space-y-3">
            <HabitsSection v={v} />
            <PracticeSection v={v}>
              <TestsSummary />
            </PracticeSection>
            <Devices />
          </div>
        </div>
      </div>
    </main>
  );
}

export default whenReady(GuardianHome);
