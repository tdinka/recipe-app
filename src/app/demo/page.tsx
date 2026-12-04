"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { DEMO_EMAIL, DEMO_HOUSEHOLD_ID } from "@/lib/constants";

// The public front door to the demo: opening /demo signs the visitor in to Demo Kitchen.
export default function DemoPage() {
  const { data: session, status } = useSession();
  const [error, setError] = useState(false);
  const started = useRef(false);

  async function enter() {
    setError(false);
    const res = await signIn("credentials", { email: DEMO_EMAIL, password: "demo", redirect: false });
    if (res?.error) {
      setError(true);
      return;
    }
    // A full page load, so every screen picks up the new sign-in.
    window.location.href = "/today";
  }

  const ownAccount = status === "authenticated" && session.user.householdId !== DEMO_HOUSEHOLD_ID;

  useEffect(() => {
    if (status === "loading" || started.current) return;
    // Someone signed in to their own household chooses whether to switch; everyone else goes straight in.
    if (ownAccount) return;
    started.current = true;
    enter();
  }, [status, ownAccount]);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-sm flex-col justify-center text-center">
      <h1 className="font-display text-4xl text-ink">Recipe Box demo</h1>
      {error ? (
        <>
          <p className="mt-3 text-sm text-brick">The demo couldn't be opened just now.</p>
          <button onClick={enter} className="btn-primary mt-5 w-full">Try again</button>
        </>
      ) : ownAccount ? (
        <>
          <p className="mt-3 text-sm text-ink-light">
            You're signed in to your own household. Opening the demo here signs you out of it on this device.
          </p>
          <button onClick={enter} className="btn-primary mt-5 w-full">Switch to the demo</button>
          <Link href="/today" className="btn-ghost mt-2 w-full">Stay in my household</Link>
        </>
      ) : (
        <p className="mt-3 text-sm text-ink-light">Opening the demo kitchen…</p>
      )}
    </div>
  );
}
