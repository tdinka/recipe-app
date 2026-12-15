"use client";

import { useState } from "react";

// "Download my recipes": one file with every recipe, to keep as a backup or print.
export function DownloadRecipes() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // The iPhone app can't save a plain download, so phones get the share sheet
  // ("Save to Files"). That has to open straight from a tap, hence the second button.
  const onPhone = (f: File) =>
    window.matchMedia("(pointer: coarse)").matches && typeof navigator.canShare === "function" && navigator.canShare({ files: [f] });

  async function prepare() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/recipes/export", { cache: "no-store" });
      if (!res.ok) throw new Error("export failed");
      const name = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "recipe-box.html";
      const ready = new File([await res.blob()], name, { type: "text/html" });
      if (onPhone(ready)) {
        setFile(ready);
        return;
      }
      const url = URL.createObjectURL(ready);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMessage("Saved to your downloads. Open it in any browser to read or print it.");
    } catch {
      setMessage("Couldn't prepare the file. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
      setFile(null);
    } catch (err) {
      // Closing the share sheet isn't a problem worth mentioning.
      if (!(err instanceof DOMException && err.name === "AbortError")) setMessage("Couldn't open the save options. Try again.");
    }
  }

  return (
    <div className="card p-6">
      <p className="font-display text-xl text-ink">Download my recipes</p>
      <p className="mt-1 text-sm text-ink-light">
        One file with every recipe, including your notes, to keep as a backup or print. Photos aren&apos;t included.
      </p>
      {file ? (
        <button type="button" onClick={share} className="btn-secondary mt-4">Your file is ready: save it</button>
      ) : (
        <button type="button" onClick={prepare} disabled={busy} className="btn-secondary mt-4">
          {busy ? "Preparing…" : "Download"}
        </button>
      )}
      {message && <p className="mt-3 text-sm text-ink-light" role="status">{message}</p>}
    </div>
  );
}
