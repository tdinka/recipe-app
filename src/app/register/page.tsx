"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthTabs, takeTypedEmail } from "@/components/AuthTabs";
import CodeEntry from "@/components/CodeEntry";

export default function RegisterPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "join">("create");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [householdName, setHouseholdName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Step two (typing the emailed code) starts once the form is accepted.
  const [codeSent, setCodeSent] = useState(false);
  useEffect(() => {
    const typed = takeTypedEmail();
    if (typed) setEmail(typed);
  }, []);

  // Sends the form; the server checks it and emails a code. The account itself is only
  // created once the code is typed in. Returns a message on failure, or null when sent.
  async function sendCode(): Promise<string | null> {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, mode, householdName, inviteCode }),
      });
      if (res.ok) return null;
      const json = await res.json().catch(() => null);
      return json?.error ?? "Something went wrong.";
    } catch {
      return "Couldn't reach the server. Check your connection and try again.";
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const problem = await sendCode();
    setLoading(false);
    if (problem) {
      setError(problem);
      return;
    }
    setCodeSent(true);
  }

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-sm flex-col justify-center">
      <h1 className="font-display text-4xl text-ink">Recipe Box</h1>
      <p className="mt-1 text-sm text-ink-light">Your household's recipes, meal plan and groceries.</p>

      {codeSent ? (
        <CodeEntry
          email={email}
          onResend={sendCode}
          onBack={() => setCodeSent(false)}
          onSignedIn={() => {
            router.push("/today");
            router.refresh();
          }}
        />
      ) : (
        <>
        <AuthTabs current="/register" email={email} />
        <form onSubmit={handleSubmit} className="card mt-4 space-y-4 p-6">
          <div role="group" aria-label="New or existing household" className="grid grid-cols-2 gap-2">
            {([["create", "Start a household"], ["join", "Join with an invite"]] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={mode === id}
                onClick={() => { setMode(id); setError(null); }}
                className={`chip justify-center !px-2 !text-[13px] ${mode === id ? "chip-on" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div>
            <label className="label" htmlFor="name">Your name</label>
            <input id="name" required className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <p className="text-xs text-ink-light">No password needed. We'll email you a code to finish.</p>

          {mode === "create" ? (
            <div>
              <label className="label" htmlFor="householdName">Household name</label>
              <input
                id="householdName"
                required
                placeholder="e.g. The Alvarez Kitchen"
                className="input"
                value={householdName}
                onChange={(e) => setHouseholdName(e.target.value)}
              />
              <p className="mt-1 text-xs text-ink-light">Everyone at home can share the same recipes, plan and grocery list.</p>
            </div>
          ) : (
            <div>
              <label className="label" htmlFor="inviteCode">Invite code</label>
              <input
                id="inviteCode"
                required
                placeholder="e.g. F3K9QZ"
                className="input uppercase"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
              />
            </div>
          )}

          {error && <p className="text-sm text-danger">{error}</p>}
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? "Sending…" : mode === "create" ? "Create account" : "Create account and join"}
          </button>
        </form>
        </>
      )}

      {!codeSent && (
        <p className="mt-4 text-center text-sm text-ink-light">
          Just looking?{" "}
          <a href="/demo" className="font-semibold text-brand-ink hover:underline">
            Try the demo
          </a>
        </p>
      )}
    </div>
  );
}
