"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthTabs, takeTypedEmail } from "@/components/AuthTabs";
import CodeEntry from "@/components/CodeEntry";

// Go back to the page that asked for the login (a shared recipe, say), but only
// within this site. Parsed directly because of the useSearchParams issue on Next 14.2.
function pageAfterLogin() {
  const callbackUrl = new URLSearchParams(window.location.search).get("callbackUrl");
  if (!callbackUrl) return "/today";
  try {
    const target = new URL(callbackUrl, window.location.origin);
    if (target.origin === window.location.origin) return target.pathname + target.search;
  } catch {
    // Not a usable address; fall through to the recipe list.
  }
  return "/today";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  // Step two (typing the emailed code) starts once a code has been sent.
  const [codeSent, setCodeSent] = useState(false);
  useEffect(() => {
    const typed = takeTypedEmail();
    if (typed) setEmail(typed);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Asks the server to email a code. Returns a message if it couldn't, or null when sent.
  // With firstAsk, "we just sent one" counts as sent: the code from a minute ago still works,
  // so someone who closed the page and came back can go straight to typing it.
  async function sendCode(firstAsk = false): Promise<string | null> {
    try {
      const res = await fetch("/api/auth/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.ok) return null;
      const json = await res.json().catch(() => null);
      if (firstAsk && json?.recent) return null;
      return json?.error ?? "Something went wrong. Try again.";
    } catch {
      return "Couldn't reach the server. Check your connection and try again.";
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const problem = await sendCode(true);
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
          onResend={() => sendCode()}
          onBack={() => setCodeSent(false)}
          onSignedIn={() => {
            router.push(pageAfterLogin());
            router.refresh();
          }}
        />
      ) : (
        <>
        <AuthTabs current="/login" email={email} />
        <form onSubmit={handleSubmit} className="card mt-4 space-y-4 p-6">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" required autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <p className="text-xs text-ink-light">No password needed. We'll email you a code to sign in.</p>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? "Sending…" : "Email me a code"}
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
