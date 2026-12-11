"use client";

import Link from "next/link";
import { Glance, HabitsSection, PracticeSection, SubjectsSection, SundaySection } from "@/components/guardian/Sections";
import { whenReady } from "@/components/ready";
import { Card, PageTitle } from "@/components/ui";
import { useGuardianView, useLocalHabits } from "@/lib/guardianData";
import { useSettings } from "@/lib/settings";

/** Her view of exactly what the Guardian dashboard shows, built by the same code from the same rules. */
function SharedPreview() {
  const s = useSettings();
  const v = useGuardianView(useLocalHabits());
  return (
    <>
      <PageTitle title={`What ${s.brotherName} sees`} sub="This is his dashboard, exactly as it looks to him. He can read it but can't change anything of yours." right={<Link href="/settings" className="min-h-11 content-center font-bold text-primary underline">Back to Settings</Link>} />
      <Card className="mb-3">
        <h2 className="font-extrabold">What stays private to you</h2>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
          <li>Your mood and sleep for each day. He only sees a weekly average, and only after three check-ins in a week.</li>
          <li>Anything you write in a check-in or weekly review, unless you tick “share”.</li>
          <li>Your notes on chapters, your current affairs notebook and your answer photos from drills.</li>
        </ul>
        <h2 className="mt-3 font-extrabold">What else he gets</h2>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
          <li>A one-page report every Sunday evening, made from what you see on this page.</li>
          <li>Your answers and photos for the tests he sets you. Nothing from your own drills.</li>
          <li>
            At most one heads-up a day: no study for two days, well behind the plan for the week, a paper far under your target, a test waiting for him, or a low mood three days in a row. For mood he is only told it has been low, never the
            numbers or anything you wrote.
          </li>
        </ul>
      </Card>
      <div className="space-y-3">
        <Glance v={v} />
        <div className="grid gap-3 wide:grid-cols-2 wide:items-start">
          <div className="min-w-0 space-y-3">
            <SundaySection v={v} brother={s.brotherName} />
            <SubjectsSection v={v} />
          </div>
          <div className="min-w-0 space-y-3">
            <HabitsSection v={v} />
            <PracticeSection v={v} />
          </div>
        </div>
      </div>
    </>
  );
}

export default whenReady(SharedPreview);
