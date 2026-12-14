"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, inputClass } from "@/components/ui";
import { initStore, useReady } from "@/lib/store";
import { ApiError, fetchStatus, startOver, type ServerStatus } from "@/lib/sync";

/**
 * Not linked from anywhere in the app: the address is in the README. It is for the person who
 * deployed the app, to clear a trial run before the real first use.
 */
export default function StartOverPage() {
  const ready = useReady();
  const router = useRouter();
  const [status, setStatus] = useState<ServerStatus | null | "loading">("loading");
  const [code, setCode] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    void initStore();
  }, []);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    void fetchStatus().then((s) => {
      if (live) setStatus(s);
    });
    return () => {
      live = false;
    };
  }, [ready]);

  const server = status !== "loading" && status !== null && status.configured;
  const canGo = sure && !busy && (!server || code.trim().length > 0);

  const go = async () => {
    if (!canGo) return;
    setBusy(true);
    setError("");
    try {
      await startOver(server ? code.trim() : null);
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-6">
      <p className="text-sm font-bold text-primary">Board Prep</p>
      <h1 className="mb-3 text-2xl font-extrabold">Start over</h1>
      <Card>
        {!ready || status === "loading" ? (
          <p className="text-sm text-ink-soft" role="status">
            Checking…
          </p>
        ) : done ? (
          <div className="space-y-3">
            <p className="font-bold" role="status">
              Everything is erased.
            </p>
            <p className="text-sm text-ink-soft">
              {server ? "No device is linked now. The next one to enter the setup code becomes the student." : "This device is like new."} If another device was used as the student, open this page on it too
              so its saved copy is cleared.
            </p>
            <Button className="w-full" onClick={() => router.replace("/")}>
              Set up again
            </Button>
          </div>
        ) : status === null ? (
          <p className="text-sm text-ink-soft">Can&apos;t reach the server right now. Try again when you&apos;re online.</p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void go();
            }}
          >
            <p className="text-sm">
              {server
                ? "This erases the plan, progress, scores, check-ins, tests, answer photos and reports for everyone, and unlinks every device."
                : "This erases the plan, progress, scores and check-ins saved on this device."}{" "}
              <strong>It can&apos;t be undone.</strong>
            </p>
            <p className="text-sm text-ink-soft">To keep a copy, export a backup from Settings first.</p>
            {server && (
              <label className="block">
                <span className="mb-1 block text-sm font-bold">Setup code</span>
                <input
                  className={inputClass}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={100}
                  aria-invalid={!!error}
                />
              </label>
            )}
            <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
              <input type="checkbox" className="h-5 w-5" checked={sure} onChange={(e) => setSure(e.target.checked)} />
              Yes, erase everything
            </label>
            {error && (
              <p className="text-sm font-bold text-warn" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" variant="accent" className="w-full" disabled={!canGo}>
              {busy ? "Erasing…" : "Erase and start over"}
            </Button>
            <Link href="/" className="flex min-h-11 items-center justify-center text-sm font-bold text-primary underline">
              Go back, keep everything
            </Link>
          </form>
        )}
      </Card>
    </main>
  );
}
