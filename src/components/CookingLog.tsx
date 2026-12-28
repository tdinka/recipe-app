"use client";

import { useEffect, useRef, useState } from "react";
import { differenceInCalendarDays, format, parseISO, subDays } from "date-fns";
import { Icon } from "@/components/Icon";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { uploadPhoto } from "@/lib/upload-photo";

interface Cook { id: string; cookedOn: string; note: string | null; photoUrl: string | null }

/** "today", "yesterday", "3 weeks ago", "4 months ago": how long since a day in the log. */
function ago(day: string) {
  const days = differenceInCalendarDays(new Date(), parseISO(day));
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 365) return `${Math.round(days / 30)} months ago`;
  return days < 548 ? "a year ago" : `${Math.round(days / 365)} years ago`;
}

function dayLabel(day: string) {
  const date = parseISO(day);
  return format(date, date.getFullYear() === new Date().getFullYear() ? "EEE, MMM d" : "MMM d, yyyy");
}

// The cooking log: one tap each time the household makes a recipe, with an optional note and
// photo. `asking` opens the sheet from outside (cook mode's "Done cooking").
export function CookingLog({
  recipeId,
  asking,
  onAsked,
  onLogged,
}: {
  recipeId: string;
  asking: boolean;
  onAsked: () => void;
  onLogged: () => void;
}) {
  const [cooks, setCooks] = useState<Cook[] | null>(null);
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const today = format(new Date(), "yyyy-MM-dd");
  const yesterday = format(subDays(new Date(), 1), "yyyy-MM-dd");
  const [day, setDay] = useState(today);
  const [otherDay, setOtherDay] = useState(false);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<{ blob: Blob; preview: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch(`/api/recipes/${recipeId}/cooks`)
      .then((r) => r.json())
      .then((json) => setCooks(json.cooks ?? []))
      .catch(() => setCooks([]));
  }, [recipeId]);

  function start() {
    setDay(today);
    setOtherDay(false);
    setNote("");
    setPhoto(null);
    setError(null);
    setOpen(true);
  }

  useEffect(() => {
    if (!asking) return;
    start();
    onAsked();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking]);

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    setError(null);
    try {
      const blob = await shrinkPhoto(file);
      setPhoto({ blob, preview: URL.createObjectURL(blob) });
    } catch {
      setError("That file couldn't be read as a photo. Try a different one.");
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      let photoUrl: string | null = null;
      if (photo) {
        const sent = await uploadPhoto(photo.blob);
        if ("error" in sent) throw new Error(sent.error);
        photoUrl = sent.url;
      }
      const res = await fetch(`/api/recipes/${recipeId}/cooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cookedOn: day, note, photoUrl }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Couldn't save that. Try again.");
      setCooks((list) => [json.cook as Cook, ...(list ?? [])].sort((a, b) => b.cookedOn.localeCompare(a.cookedOn)));
      setOpen(false);
      onLogged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(cook: Cook) {
    if (!confirm(`Remove ${dayLabel(cook.cookedOn)} from the cooking log?`)) return;
    const res = await fetch(`/api/recipes/${recipeId}/cooks/${cook.id}`, { method: "DELETE" });
    if (res.ok) setCooks((list) => list?.filter((c) => c.id !== cook.id) ?? null);
    else alert("Couldn't remove that. Try again.");
  }

  const list = cooks ?? [];
  const shown = showAll ? list : list.slice(0, 3);

  return (
    <section className="card mt-5 p-5" aria-label="Cooking log">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg text-ink">Cooking log</h2>
          <p className="mt-1 text-sm text-ink-light">
            {cooks === null && "\u00a0"}
            {cooks !== null && list.length === 0 && "Keep track of when you make this, and what you'd change."}
            {list.length > 0 && `Made ${list.length === 1 ? "once" : `${list.length} times`}, last ${ago(list[0].cookedOn)}.`}
          </p>
        </div>
        <button type="button" onClick={start} className="btn-secondary w-full whitespace-nowrap sm:w-auto">
          <Icon name="check" size={18} /> We made it
        </button>
      </div>

      {list.length > 0 && (
        <ul className="mt-4 divide-y divide-linen-200 border-t border-linen-200">
          {shown.map((cook) => (
            <li key={cook.id} className="flex items-start gap-3 py-3">
              {cook.photoUrl && (
                <a href={proxiedImageUrl(cook.photoUrl)} target="_blank" rel="noreferrer" className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={proxiedImageUrl(cook.photoUrl)} alt={`How it turned out on ${dayLabel(cook.cookedOn)}`} loading="lazy" className="h-16 w-16 rounded-lg bg-linen-200 object-cover" />
                </a>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{dayLabel(cook.cookedOn)}</p>
                {cook.note && <p className="mt-0.5 whitespace-pre-wrap break-words text-ink">{cook.note}</p>}
              </div>
              <button type="button" onClick={() => remove(cook)} className="-my-1 shrink-0 px-1 py-2 text-sm text-ink-light hover:text-danger">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > 3 && (
        <button type="button" onClick={() => setShowAll((s) => !s)} className="mt-1 py-1 text-sm font-semibold text-brand-ink">
          {showAll ? "Show fewer" : `Show all ${list.length}`}
        </button>
      )}

      {open && (
        <div className="sheet-backdrop" onClick={() => !saving && setOpen(false)}>
          <form onSubmit={save} className="sheet overflow-y-auto" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="We made it">
            <div className="ruled mb-4 flex items-baseline justify-between">
              <h2 className="section-title">We made it</h2>
              <button type="button" onClick={() => setOpen(false)} disabled={saving} className="py-1 text-sm font-medium text-ink-light">Cancel</button>
            </div>

            <p className="label">When?</p>
            <div className="chip-row">
              <button type="button" onClick={() => { setDay(today); setOtherDay(false); }} className={`chip ${!otherDay && day === today ? "chip-on" : ""}`}>Today</button>
              <button type="button" onClick={() => { setDay(yesterday); setOtherDay(false); }} className={`chip ${!otherDay && day === yesterday ? "chip-on" : ""}`}>Yesterday</button>
              <button type="button" onClick={() => setOtherDay(true)} className={`chip ${otherDay ? "chip-on" : ""}`}>Another day</button>
            </div>
            {otherDay && (
              <input type="date" aria-label="Day it was made" className="input mt-3" value={day} max={today} required onChange={(e) => setDay(e.target.value)} />
            )}

            <label className="label mt-4" htmlFor="cook-note">Anything to remember for next time? <span className="font-normal text-ink-light">Optional</span></label>
            <textarea
              id="cook-note"
              className="input min-h-[88px] !text-base"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Less salt, 5 more minutes in the oven"
              maxLength={1000}
            />

            <div className="mt-3">
              {photo ? (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.preview} alt="Your photo" className="h-16 w-16 rounded-lg object-cover" />
                  <button type="button" onClick={() => setPhoto(null)} className="py-2 text-sm font-semibold text-ink-light">Remove photo</button>
                </div>
              ) : (
                <label className="inline-flex cursor-pointer items-center gap-2 py-2 text-sm font-semibold text-brand-ink focus-within:underline">
                  <Icon name="camera" size={18} /> Add a photo of how it turned out
                  <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pickPhoto} />
                </label>
              )}
            </div>

            {error && <p className="mt-3 text-sm font-medium text-danger" role="alert">{error}</p>}
            <button type="submit" disabled={saving || !day} className="btn-primary mt-4 w-full">
              {saving ? "Saving…" : "Save"}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
