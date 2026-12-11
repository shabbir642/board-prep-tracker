"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTests } from "@/lib/testsClient";

const LINKS = [
  { href: "/guardian", label: "Dashboard" },
  { href: "/guardian/tests", label: "Tests" },
  { href: "/guardian/reports", label: "Reports" },
];

export function GuardianNav() {
  const path = usePathname();
  const toCheck = useTests().filter((t) => t.status === "submitted").length;
  return (
    <nav className="no-print sticky top-0 z-20 border-b border-line bg-surface" aria-label="Guardian">
      <ul className="mx-auto flex max-w-6xl gap-1 px-2 sm:px-4">
        {LINKS.map((l) => {
          const on = l.href === "/guardian" ? path === "/guardian" : path.startsWith(l.href);
          return (
            <li key={l.href}>
              <Link href={l.href} aria-current={on ? "page" : undefined} className={`flex min-h-12 items-center gap-1.5 border-b-[3px] px-3 text-[15px] font-bold ${on ? "border-primary text-primary" : "border-transparent text-ink-soft"}`}>
                {l.label}
                {l.href === "/guardian/tests" && toCheck > 0 && (
                  <span className="grid min-w-6 place-items-center rounded-full bg-accent-bg px-1.5 text-xs font-extrabold text-ink" aria-label={`${toCheck} to check`}>
                    {toCheck}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
