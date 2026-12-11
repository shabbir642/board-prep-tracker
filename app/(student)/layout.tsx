import { AppShell } from "@/components/AppShell";
import { Gate } from "@/components/Gate";

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <Gate>
      <AppShell>{children}</AppShell>
    </Gate>
  );
}
