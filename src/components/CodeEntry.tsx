"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";

// Second step of signing in or signing up: type the 6-digit code that was emailed.
export default function CodeEntry({
  email,
  onResend,
  onBack,
  onSignedIn,
}: {
  email: string;
  // Asks for a fresh code. Returns a message to show if that failed, or null when sent.
  onResend: () => Promise<string | null>;
  onBack: () => void;
  onSignedIn: () => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    const res = await signIn("credentials", { email, code, redirect: false });
    if (res?.error || !res?.ok) {
      setLoading(false);
      setError("That code didn't work. Check it, or send a new one.");
      return;
    }
    onSignedIn();
  }

  async function resend() {
    setError(null);
    setNotice(null);
    const problem = await onResend();
    if (problem) setError(problem);
    else {
      setCode("");
      setNotice("Sent. Use the newest code.");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card mt-6 space-y-4 p-5 sm:p-6">
      <h2 className="section-title ruled">Check your email</h2>
      <p className="text-sm text-ink-light">
        We emailed a 6-digit code to <span className="font-semibold text-ink">{email}</span>. It works for 10 minutes.
      </p>
      <div>
        <label className="label" htmlFor="code">Code</label>
        <input
          id="code"
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={7}
          placeholder="123456"
          className="input text-center font-mono text-lg tracking-widest"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {notice && <p className="text-sm text-forest-dark">{notice}</p>}
      <button type="submit" disabled={loading} className="btn-primary w-full">
        {loading ? "Signing in…" : "Sign in"}
      </button>
      <p className="text-xs text-ink-light">Not there after a minute? Check your spam folder.</p>
      <div className="flex justify-between text-sm">
        <button type="button" onClick={resend} className="font-semibold text-brand-ink hover:underline">
          Send a new code
        </button>
        <button type="button" onClick={onBack} className="text-ink-light hover:underline">
          Use a different email
        </button>
      </div>
    </form>
  );
}
