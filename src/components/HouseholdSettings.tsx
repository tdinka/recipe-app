"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { DEMO_HOUSEHOLD_ID } from "@/lib/constants";

export function HouseholdSettings() {
  const { data: session } = useSession();
  const isDemo = session?.user?.householdId === DEMO_HOUSEHOLD_ID;
  const [household, setHousehold] = useState<{ name: string; inviteCode: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/household")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((json) => setHousehold(json.household))
      .catch(() => setError("Couldn't load household info."));
  }, []);

  async function copy() {
    if (!household) return;
    await navigator.clipboard.writeText(household.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (error) return <p className="text-sm text-danger">{error}</p>;
  if (!household) return <p className="text-sm text-ink-light">Loading…</p>;

  return (
    <div className="card p-5 sm:p-6">
      <h3 className="section-title ruled">{household.name}</h3>
      {isDemo ? (
        <p className="mt-4 text-sm text-ink-light">
          This is the public demo. Try anything you like: whatever you change is wiped every night. Family invites and
          phone alerts are switched off here.
        </p>
      ) : (
        <>
          <p className="label mt-5">Invite code</p>
          <div className="flex items-center gap-3">
            <p className="rounded-xl bg-linen-100 px-4 py-2.5 font-mono text-lg tracking-widest text-ink">{household.inviteCode}</p>
            <button type="button" onClick={copy} className="btn-secondary">{copied ? "Copied!" : "Copy"}</button>
          </div>
          <p className="mt-3 text-sm text-ink-light">
            Send this to someone at home. They choose &ldquo;Create an account&rdquo;, then &ldquo;Join with an
            invite&rdquo;, and you share the same recipes, plan and groceries.
          </p>
        </>
      )}
    </div>
  );
}
