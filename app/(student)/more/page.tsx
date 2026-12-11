import Link from "next/link";
import { Icon } from "@/components/Icon";
import { PageTitle } from "@/components/ui";

const LINKS = [
  { href: "/drills", label: "Answer-writing drills", sub: "One 15-minute drill a day, with a self-check", icon: "drill" },
  { href: "/tests", label: "Tests from your brother", sub: "Attempt tests and see checked results", icon: "tests" },
  { href: "/progress", label: "Progress", sub: "Hours, coverage, scores, streak and the weekly review", icon: "progress" },
  { href: "/focus", label: "Focus timer", sub: "25 minutes on, 5 off, logged for you", icon: "clock" },
  { href: "/exam-admin", label: "Exam admin", sub: "Admit card, centre visit, kit and exam-day timeline", icon: "papers" },
  { href: "/clat", label: "CLAT Bridge", sub: "Where your board study already helps CLAT", icon: "scale" },
  { href: "/settings", label: "Settings", sub: "Dates, hours, theme, backup and what your brother sees", icon: "settings" },
];

export default function MorePage() {
  return (
    <>
      <PageTitle title="More" />
      <ul className="space-y-2">
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-primary">
                <Icon name={l.icon} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-extrabold">{l.label}</span>
                <span className="block text-sm text-ink-soft">{l.sub}</span>
              </span>
              <Icon name="chevron" className="shrink-0 text-ink-soft" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
