"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { DEMO_HOUSEHOLD_ID } from "@/lib/constants";

export function ShareSettings() {
  const { data: session, status } = useSession();
  const isDemo = session?.user?.householdId === DEMO_HOUSEHOLD_ID;
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/household/share").then(async (res) => {
      if (res.ok) {
        const data = await res.json();
        setEnabled(data.shareEnabled);
        setToken(data.shareToken);
      }
      setLoading(false);
    });
  }, []);

  async function callApi(action: "enable" | "disable" | "regenerate") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/household/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        const data = await res.json();
        setEnabled(data.shareEnabled);
        setToken(data.shareToken);
        setCopied(false);
      } else {
        const json = await res.json().catch(() => null);
        setError(json?.error ?? "Couldn't change the link. Try again.");
      }
    } catch {
      setError("Couldn't change the link. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function copyLink() {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (loading || status === "loading") {
    return <p className="text-sm text-ink-light">Loading…</p>;
  }

  // Anyone can use the demo, so it has no public link (the server refuses it too).
  if (isDemo) {
    return (
      <div className="card p-5 sm:p-6">
        <p className="text-sm text-ink-light">
          In your own recipe box, this is where you make a read-only link to your recipe collection, for anyone to view
          without signing in. Sharing is turned off in the demo.
        </p>
      </div>
    );
  }

  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/share/${token}` : "";

  return (
    <div className="card p-5 sm:p-6">
      <p className="text-sm text-ink-light">
        Share a read-only link to your recipe collection. Anyone with the link can view it without signing in.
      </p>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Public link"
          disabled={busy}
          onClick={() => callApi(enabled ? "disable" : "enable")}
          className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full border-0 p-0 transition-colors focus:outline-none ${
            enabled ? "bg-forest" : "bg-linen-300"
          } ${busy ? "opacity-60" : ""}`}
        >
          <span
            className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
              enabled ? "translate-x-5" : "translate-x-0.5"
            }`}
          />
        </button>
        <span className="text-sm text-ink">
          {enabled ? "Public link is on" : "Public link is off"}
        </span>
      </div>
      {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}

      {enabled && (
        <div className="mt-4">
          <label className="label">Share link</label>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input readOnly value={shareUrl} className="input flex-1 min-w-0 text-sm" onFocus={(e) => e.target.select()} />
            <button onClick={copyLink} className="btn-secondary">
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>

          <button
            disabled={busy}
            onClick={() => {
              if (confirm("This will turn off the current link. Anyone using it will need the new one. Continue?")) {
                callApi("regenerate");
              }
            }}
            className="mt-3 text-sm text-danger hover:underline disabled:opacity-60"
          >
            Make a new link
          </button>
        </div>
      )}
    </div>
  );
}
