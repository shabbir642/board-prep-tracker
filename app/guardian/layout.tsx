import type { Metadata } from "next";
import { GuardianGate } from "@/components/GuardianGate";
import { GuardianNav } from "@/components/guardian/Nav";

export const metadata: Metadata = { title: "Guardian · Board Prep Tracker" };

export default function GuardianLayout({ children }: { children: React.ReactNode }) {
  return (
    <GuardianGate>
      <GuardianNav />
      {children}
    </GuardianGate>
  );
}
