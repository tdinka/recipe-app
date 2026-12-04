"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";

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
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await signIn("credentials", { email, password, redirect: false });
    setLoading(false);
    if (res?.error) {
      setError("Email or password didn't match. Try again.");
      return;
    }
    router.push(pageAfterLogin());
    router.refresh();
  }

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-sm flex-col justify-center">
      <h1 className="font-display text-4xl text-ink">Recipe Box</h1>
      <p className="mt-1 text-sm text-ink-light">Sign in to your household's kitchen.</p>

      <form onSubmit={handleSubmit} className="card mt-6 space-y-4 p-6">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="text-sm text-brick">{error}</p>}
        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-ink-light">
        New here?{" "}
        <Link href="/register" className="font-semibold text-forest hover:underline">
          Create a household
        </Link>
      </p>
      <p className="mt-2 text-center text-sm text-ink-light">
        Just looking?{" "}
        <a href="/demo" className="font-semibold text-forest hover:underline">
          Try the demo
        </a>
      </p>
    </div>
  );
}
