"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, Card, inputClass } from "@/components/ui";
import { GUARDIAN_INVITE } from "@/lib/features";
import {
  ApiError,
  claimStudent,
  fetchStatus,
  joinWithCode,
  listDevices,
  makeCode,
  recoverWithSetupCode,
  signOutDevice,
  syncNow,
  unlinkDevice,
  useLink,
  useSyncState,
  useUnlinked,
  type DeviceInfo,
  type Role,
  type ServerStatus,
} from "@/lib/sync";

const message = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");

function ago(at: number | undefined, now: number): string {
  if (!at) return "not yet";
  const min = Math.round((now - at) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** A code box with one input and one button, used for setup, invite and link codes. */
export function CodeForm({
  label,
  hint,
  button,
  placeholder,
  onSubmit,
  secret = false,
}: {
  label: string;
  hint?: string;
  button: string;
  placeholder?: string;
  onSubmit: (code: string) => Promise<void>;
  secret?: boolean;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit(code.trim());
      setCode("");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <label className="block">
        <span className="mb-1 block text-sm font-bold">{label}</span>
        <span className="flex gap-2">
          <input
            className={`${inputClass} ${secret ? "" : "uppercase tracking-widest"}`}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            autoCapitalize={secret ? "off" : "characters"}
            autoCorrect="off"
            spellCheck={false}
            maxLength={secret ? 100 : 12}
            aria-invalid={!!error}
          />
          <Button type="submit" disabled={!code.trim() || busy}>
            {busy ? "Checking…" : button}
          </Button>
        </span>
      </label>
      {hint && !error && <p className="mt-1 text-sm text-ink-soft">{hint}</p>}
      {error && (
        <p className="mt-1 text-sm font-bold text-warn" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function NewCode({ kind, button, explain }: { kind: "guardian_invite" | "student_device"; button: string; explain: string }) {
  const [made, setMade] = useState<{ code: string; expiresAt: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const make = async () => {
    setBusy(true);
    setError("");
    try {
      setMade(await makeCode(kind));
      setCopied(false);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const text = made ? `Board Prep code: ${made.code}\nOpen ${typeof location === "undefined" ? "" : location.origin} and enter it.` : "";
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }
    } catch {
      /* she closed the share sheet */
    }
  };
  return (
    <div>
      {made ? (
        <div className="rounded-xl border border-line bg-surface-2 p-3">
          <p className="text-center font-mono text-3xl font-extrabold tracking-widest" aria-label={`Code ${made.code.split("").join(" ")}`}>
            {made.code}
          </p>
          <p className="mt-1 text-center text-sm text-ink-soft">
            {explain} Works once, {kind === "guardian_invite" ? "for 7 days" : "for 15 minutes"}.
          </p>
          <div className="mt-2 flex justify-center gap-2">
            <Button variant="soft" onClick={share}>
              {copied ? "Copied" : "Send it"}
            </Button>
            <Button variant="ghost" onClick={make} disabled={busy}>
              New code
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="soft" onClick={make} disabled={busy} className="w-full">
          {busy ? "Making a code…" : button}
        </Button>
      )}
      {error && (
        <p className="mt-1 text-sm font-bold text-warn" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function DeviceList({ role }: { role: Role }) {
  const [devices, setDevices] = useState<DeviceInfo[] | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    let live = true;
    listDevices()
      .then((d) => {
        if (!live) return;
        setDevices(d);
        setNow(Date.now());
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!devices) return null;
  return (
    <ul className="divide-y divide-line">
      {devices.map((d) => (
        <li key={d.id} className="flex min-h-12 items-center gap-2 py-1.5">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">
              {d.label}
              {d.current && <span className="font-normal text-ink-soft"> · this one</span>}
            </span>
            <span className="block text-xs text-ink-soft">
              {d.role === "student" ? "Student" : "Guardian"} · seen {ago(d.lastSeen, now)}
            </span>
          </span>
          {!d.current &&
            role === "student" &&
            (confirm === d.id ? (
              <>
                <Button
                  variant="accent"
                  onClick={async () => {
                    setDevices(await unlinkDevice(d.id));
                    setConfirm(null);
                  }}
                >
                  Unlink
                </Button>
                <Button variant="ghost" onClick={() => setConfirm(null)}>
                  Keep
                </Button>
              </>
            ) : (
              <Button variant="ghost" onClick={() => setConfirm(d.id)}>
                Unlink…
              </Button>
            ))}
        </li>
      ))}
    </ul>
  );
}

/** Settings card: is this device linked, invite the Guardian, link another device, see devices. */
export function Devices({ brotherName = "your brother" }: { brotherName?: string }) {
  const link = useLink();
  const unlinked = useUnlinked();
  const sync = useSyncState();
  const [status, setStatus] = useState<ServerStatus | null | "loading">("loading");
  const [recovering, setRecovering] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let live = true;
    void fetchStatus().then((s) => {
      if (live) setStatus(s);
    });
    return () => {
      live = false;
    };
  }, [link?.deviceId]);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, [sync.lastSyncedAt]);

  const title = (
    <h2 id="devices" className="scroll-mt-4 font-extrabold">
      Devices and sharing
    </h2>
  );

  if (link) {
    const guardian = link.role === "guardian";
    return (
      <Card>
        {title}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-ink-soft" role="status">
          <span className="font-bold text-good">Linked ✓</span>
          <span>
            {sync.phase === "syncing"
              ? "Syncing…"
              : sync.phase === "offline"
                ? `Offline. Everything is saved here and will sync later (last: ${ago(sync.lastSyncedAt, now)}).`
                : sync.phase === "error"
                  ? `Sync hit a problem and will retry (last: ${ago(sync.lastSyncedAt, now)}).`
                  : `Synced ${ago(sync.lastSyncedAt, now)}.`}
          </span>
          <button type="button" className="min-h-11 font-bold text-primary underline" onClick={() => void syncNow()}>
            Sync now
          </button>
        </p>
        <div className="mt-2 space-y-3">
          {GUARDIAN_INVITE && !guardian && <NewCode kind="guardian_invite" button={`Invite ${brotherName}`} explain={`${brotherName} opens this app on his phone and enters this code.`} />}
          <NewCode
            kind="student_device"
            button={guardian ? "Make a link code for her tablet" : "Link another device of mine"}
            explain={guardian ? "She opens the app on her tablet and enters this code." : "Open the app on the other device and enter this code."}
          />
          {!guardian && (
            <Link href="/settings/shared" className="flex min-h-12 items-center justify-center rounded-xl border border-line bg-surface-2 px-4 text-[15px] font-bold">
              See what {brotherName} sees
            </Link>
          )}
          <DeviceList role={link.role} />
          {guardian && (
            <Button variant="ghost" onClick={() => void signOutDevice()}>
              Unlink this device
            </Button>
          )}
        </div>
      </Card>
    );
  }

  return (
    <Card>
      {title}
      {status === "loading" ? (
        <p className="mt-1 text-sm text-ink-soft">Checking…</p>
      ) : status === null ? (
        <p className="mt-1 text-sm text-ink-soft">Can&apos;t reach the server right now. Everything you do is saved on this tablet.</p>
      ) : !status.configured ? (
        <p className="mt-1 text-sm text-ink-soft">Sharing isn&apos;t switched on yet, so everything stays on this tablet. Use Backup to keep a copy.</p>
      ) : !status.claimed ? (
        <div className="mt-2">
          <CodeForm
            secret
            label="Setup code"
            button="Connect"
            hint={`${brotherName} has this code. It lets him see your progress and keeps a safe copy of your work.`}
            onSubmit={async (code) => {
              await claimStudent(code, "");
            }}
          />
        </div>
      ) : (
        <div className="mt-2 space-y-3">
          {unlinked && <p className="text-sm font-bold text-warn">This device got unlinked. Your work here is safe; link it again to keep syncing.</p>}
          {recovering ? (
            <CodeForm
              secret
              label="Setup code"
              button="Link"
              hint="The code chosen when the app was first set up."
              onSubmit={async (code) => {
                await recoverWithSetupCode(code, "student");
              }}
            />
          ) : (
            <CodeForm
              label="Link code"
              button="Link"
              placeholder="ABCD-EFGH"
              hint={`${brotherName} can make a link code from his dashboard.`}
              onSubmit={async (code) => {
                await joinWithCode(code); // the app moves to the right screen for the role by itself
              }}
            />
          )}
          <button type="button" className="min-h-11 text-sm font-bold text-primary underline" onClick={() => setRecovering(!recovering)}>
            {recovering ? "Use a link code instead" : "No code? Use the setup code"}
          </button>
        </div>
      )}
    </Card>
  );
}
