"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";

const KEY = "usage-ping-day";

// Tells the server, once a day per device, that this household opened the app. Checked again
// whenever the app comes back to the front, because the iPhone app can stay open for days.
export function UsagePing() {
  const { status } = useSession();

  useEffect(() => {
    if (status !== "authenticated") return;
    const ping = () => {
      if (document.visibilityState !== "visible") return;
      const day = new Date().toLocaleDateString("en-CA");
      try {
        if (localStorage.getItem(KEY) === day) return;
        localStorage.setItem(KEY, day);
      } catch {
        return; // no storage (private browsing): skip rather than count every page
      }
      fetch("/api/usage/ping", { method: "POST" })
        .then((res) => { if (!res.ok) localStorage.removeItem(KEY); })
        .catch(() => localStorage.removeItem(KEY));
    };
    ping();
    document.addEventListener("visibilitychange", ping);
    return () => document.removeEventListener("visibilitychange", ping);
  }, [status]);

  return null;
}
