"use client";

import { useEffect, useState } from "react";

// Shown only to the household whose content the public demo is copied from.
export function DemoSettings() {
  const [status, setStatus] = useState<{ owner: boolean; snapshotAt: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/demo/snapshot").then(async (res) => {
      if (res.ok) setStatus(await res.json());
    });
  }, []);

  if (!status?.owner) return null;

  const link = `${window.location.origin}/demo`;

  async function update() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/demo/snapshot", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setStatus(json);
      setMessage("Done. The demo now matches your recipe box.");
    } catch (err) {
      setMessage(err instanceof Error && err.message ? err.message : "Couldn't update the demo. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="card p-5 sm:p-6">
      <p className="text-sm text-ink-light">
        A copy of your recipes, meal plan and grocery history that anyone can open and try without an account.
        Visitors can't see or change your real household, and whatever they change in the demo is wiped every night.
        Your food preferences, your notes on recipes and your cooking log are not copied; the demo shows made-up
        example preferences.
      </p>

      {status.snapshotAt ? (
        <>
          <div className="mt-3 flex items-center gap-3">
            <p className="min-w-0 flex-1 truncate rounded-md bg-linen-100 px-3 py-2.5 font-mono text-sm text-ink">{link}</p>
            <button onClick={copy} className="btn-secondary">{copied ? "Copied!" : "Copy"}</button>
          </div>
          <p className="mt-3 text-sm text-ink-light">
            Last copied from your recipe box on{" "}
            {new Date(status.snapshotAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}.
            Recipes you've added since then aren't in the demo until you update it.
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-ink-light">The demo hasn't been set up yet.</p>
      )}

      <button onClick={update} disabled={busy} className="btn-secondary mt-4">
        {busy ? "Copying…" : status.snapshotAt ? "Update the demo with my current content" : "Create the demo from my content"}
      </button>
      {message && <p className="mt-3 text-sm text-ink-light">{message}</p>}
    </div>
  );
}
