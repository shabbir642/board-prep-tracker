"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

export const NAV = [
  { href: "/", label: "Today", icon: "today" },
  { href: "/plan", label: "Plan", icon: "plan" },
  { href: "/subjects", label: "Subjects", icon: "subjects" },
  { href: "/papers", label: "Papers", icon: "papers" },
  { href: "/drills", label: "Drills", icon: "drill" },
  { href: "/tests", label: "Tests", icon: "tests" },
  { href: "/progress", label: "Progress", icon: "progress" },
  { href: "/settings", label: "Settings", icon: "settings" },
] as const;

// Portrait and split-screen show five tabs; the rest live under "More".
const TABS = [NAV[0], NAV[1], NAV[2], NAV[3], { href: "/more", label: "More", icon: "more" }] as const;
const MORE_PATHS = ["/more", "/drills", "/tests", "/progress", "/settings", "/exam-admin", "/clat"];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/more") return MORE_PATHS.some((p) => pathname.startsWith(p));
  return pathname === href || pathname.startsWith(href + "/");
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  return (
    <div className="min-h-dvh wide:grid wide:grid-cols-[13.5rem_1fr]">
      {/* Left rail: landscape tablets and laptops */}
      <nav
        aria-label="Main"
        className="no-print hidden wide:flex flex-col gap-1 border-r border-line bg-surface px-3 py-4 sticky top-0 h-dvh overflow-y-auto"
      >
        <div className="px-3 pb-3 text-lg font-extrabold text-primary">Board Prep</div>
        {NAV.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-[15px] font-bold ${
                active ? "bg-primary text-primary-ink" : "text-ink-soft hover:bg-surface-2"
              }`}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <main className="min-w-0 px-4 pt-4 pb-24 wide:px-6 wide:pb-8">
        <div className="mx-auto w-full max-w-5xl">{children}</div>
      </main>

      {/* Bottom tab bar: portrait and split-screen */}
      <nav
        aria-label="Main"
        className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] wide:hidden"
      >
        {TABS.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
                active ? "text-primary" : "text-ink-soft"
              }`}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
