"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";

// Screen Wake Lock: keeps the phone from dimming while cooking.
type WakeLockLike = { release: () => Promise<void> };
type NavigatorWithWakeLock = Navigator & {
  wakeLock?: { request: (type: "screen") => Promise<WakeLockLike> };
};

interface Timer {
  id: number;
  label: string;
  endsAt: number;
}

interface FoundTime {
  label: string;
  seconds: number;
}

// Finds cooking times written in a step ("simmer for 10 minutes", "bake 1 hour").
// For a range like "8 to 10 minutes" the timer uses the shorter time, so you check early.
function findTimes(step: string): FoundTime[] {
  const pattern = /(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*\d+(?:\.\d+)?)?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;
  const found: FoundTime[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(step)) !== null) {
    const amount = parseFloat(match[1]);
    const unit = match[2].toLowerCase();
    const perUnit = unit.startsWith("h") ? 3600 : unit.startsWith("m") ? 60 : 1;
    const seconds = Math.round(amount * perUnit);
    if (seconds < 5 || seconds > 12 * 3600) continue;
    const short = unit.startsWith("h") ? "hr" : unit.startsWith("m") ? "min" : "sec";
    const label = `${match[1]} ${short}`;
    if (!found.some((f) => f.label === label)) found.push({ label, seconds });
  }
  return found.slice(0, 3);
}

function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

export function CookMode({
  title,
  ingredients,
  steps,
  stepNotes,
  stepIngredients,
  checked,
  onToggleIngredient,
  onClose,
}: {
  title: string;
  /** Ingredient lines, already scaled and ready to show. */
  ingredients: { text: string; heading: string | null }[];
  steps: string[];
  /** Reminders to show under a step, e.g. tonight's ingredient swaps. One list per step. */
  stepNotes?: string[][];
  /** What each step uses, with amounts. One list per step; empty when the wording doesn't say. */
  stepIngredients?: { amount: string; name: string; note: string }[][];
  checked: Set<number>;
  onToggleIngredient: (i: number) => void;
  /** finished is true when the cook tapped "Done cooking" on the last step. */
  onClose: (finished: boolean) => void;
}) {
  const [step, setStep] = useState(0);
  const [showIngredients, setShowIngredients] = useState(steps.length === 0);
  const [awake, setAwake] = useState<"on" | "unsupported" | null>(null);
  const [timers, setTimers] = useState<Timer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const nextTimerId = useRef(1);
  const rung = useRef(new Set<number>());
  const audio = useRef<AudioContext | null>(null);
  const touchStartX = useRef<number | null>(null);

  const last = steps.length - 1;
  const goBack = () => setStep((s) => Math.max(0, s - 1));
  const goNext = () => setStep((s) => Math.min(last, s + 1));

  // Keep the screen on, and stop the page behind from scrolling.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const wakeLock = (navigator as NavigatorWithWakeLock).wakeLock;
    let lock: WakeLockLike | null = null;
    let cancelled = false;
    async function acquire() {
      if (!wakeLock) {
        setAwake("unsupported");
        return;
      }
      try {
        const l = await wakeLock.request("screen");
        if (cancelled) {
          l.release().catch(() => {});
          return;
        }
        lock = l;
        setAwake("on");
      } catch {
        setAwake("unsupported");
      }
    }
    // Phones drop the lock when you switch apps, so grab it again on return.
    function onVisibilityChange() {
      if (document.visibilityState === "visible") acquire();
    }
    acquire();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      lock?.release().catch(() => {});
    };
  }, []);

  // Arrow keys move between steps on a laptop or iPad keyboard.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight") setStep((s) => Math.min(last, s + 1));
      if (e.key === "ArrowLeft") setStep((s) => Math.max(0, s - 1));
      if (e.key === "Escape") onClose(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last, onClose]);

  // Tick once a second while any timer is running, and ring when one finishes.
  useEffect(() => {
    if (timers.length === 0) return;
    const interval = setInterval(() => {
      const t = Date.now();
      setNow(t);
      timers.forEach((timer) => {
        if (timer.endsAt <= t && !rung.current.has(timer.id)) {
          rung.current.add(timer.id);
          ring();
        }
      });
    }, 500);
    return () => clearInterval(interval);
  }, [timers]);

  function ring() {
    navigator.vibrate?.([300, 150, 300, 150, 300]);
    const ctx = audio.current;
    if (!ctx) return;
    [0, 0.35, 0.7].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.25, ctx.currentTime + offset);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.22);
    });
  }

  function startTimer(found: FoundTime) {
    // Sound is only allowed after a tap, so the chime is set up here.
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx && !audio.current) audio.current = new Ctx();
      audio.current?.resume().catch(() => {});
    } catch {
      // No sound on this browser; the timer still shows on screen.
    }
    const id = nextTimerId.current++;
    setNow(Date.now());
    setTimers((list) => [...list, { id, label: found.label, endsAt: Date.now() + found.seconds * 1000 }]);
  }

  function removeTimer(id: number) {
    setTimers((list) => list.filter((t) => t.id !== id));
  }

  const times = steps[step] ? findTimes(steps[step]) : [];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-linen-50"
      role="dialog"
      aria-label={`Cooking ${title}`}
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 pt-3">
        <button type="button" onClick={() => onClose(false)} className="btn-secondary !min-h-[40px] !px-4">
          Close
        </button>
        <p className="min-w-0 truncate text-sm font-medium text-ink-light">{title}</p>
        <button
          type="button"
          onClick={() => setShowIngredients((s) => !s)}
          aria-pressed={showIngredients}
          className={`btn !min-h-[40px] !px-4 ${showIngredients ? "bg-ink text-white" : "bg-linen-200 text-ink"}`}
        >
          {showIngredients ? "Steps" : "Ingredients"}
        </button>
      </div>

      {showIngredients ? (
        <div className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-5 py-6">
          <h2 className="ruled font-display text-2xl text-ink">Ingredients</h2>
          <ul className="mt-3 text-lg">
            {ingredients.map((ing, i) => {
              const isChecked = checked.has(i);
              return (
                <li key={i}>
                  {ing.heading && <p className="pb-1 pt-5 text-sm font-semibold text-ink-light">{ing.heading}</p>}
                  <button
                    type="button"
                    onClick={() => onToggleIngredient(i)}
                    aria-pressed={isChecked}
                    className={`flex w-full items-start gap-3 border-b border-linen-300 py-3 text-left ${isChecked ? "opacity-40" : ""}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        isChecked ? "border-forest bg-forest text-white" : "border-linen-400 bg-white"
                      }`}
                    >
                      {isChecked && "✓"}
                    </span>
                    <span className={isChecked ? "line-through" : ""}>{ing.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div
          className="mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-y-auto px-5 py-6"
          onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const moved = e.changedTouches[0].clientX - touchStartX.current;
            touchStartX.current = null;
            if (moved < -60) goNext();
            if (moved > 60) goBack();
          }}
        >
          <div className="flex gap-1" aria-hidden="true">
            {steps.map((_, i) => (
              <span key={i} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-brand" : "bg-linen-300"}`} />
            ))}
          </div>
          <p className="mt-5 text-sm font-semibold text-brand-ink">
            Step {step + 1} of {steps.length}
          </p>
          <p className="mt-3 text-[1.6rem] leading-snug text-ink sm:text-3xl sm:leading-snug">{steps[step]}</p>
          {(stepIngredients?.[step] ?? []).length > 0 && (
            <ul aria-label="For this step" className="card mt-6 divide-y divide-linen-300 px-4 py-1">
              {stepIngredients![step].map((ing, i) => (
                <li key={i} className="flex items-baseline gap-3 py-2.5 text-base leading-snug">
                  <span className="w-20 shrink-0 font-semibold tabular-nums text-ink sm:w-24">{ing.amount}</span>
                  <span className="min-w-0 flex-1 break-words text-ink">
                    {ing.name}
                    {ing.note && <span className="mt-0.5 block text-sm text-ink-light">{ing.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {(stepNotes?.[step] ?? []).map((note) => (
            <p key={note} className="mt-4 rounded-2xl bg-mustard-50 px-4 py-3 text-lg leading-snug text-ink">
              <strong>Swap:</strong> {note}
            </p>
          ))}

          {times.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {times.map((t) => (
                <button key={t.label} type="button" onClick={() => startTimer(t)} className="btn-secondary">
                  <Icon name="timer" size={18} /> Start {t.label} timer
                </button>
              ))}
            </div>
          )}
          {step === 0 && (
            <p className="mt-auto pt-8 text-xs text-ink-light">
              {awake === "on" && "Your screen will stay on. "}
              {awake === "unsupported" && "This browser can't keep the screen on, so give it a tap now and then. "}
              Swipe or tap Next to move through the steps.
            </p>
          )}
        </div>
      )}

      {timers.length > 0 && (
        <div className="mx-auto flex w-full max-w-2xl flex-wrap gap-2 px-4 pb-2">
          {timers.map((t) => {
            const left = (t.endsAt - now) / 1000;
            const done = left <= 0;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => removeTimer(t.id)}
                aria-label={done ? `${t.label} timer finished. Tap to clear.` : `${t.label} timer, ${clock(left)} left. Tap to cancel.`}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 text-sm font-semibold tabular-nums ${
                  done ? "animate-pulse bg-brand text-on-brand" : "bg-ink text-white"
                }`}
              >
                <Icon name="timer" size={17} /> {done ? `${t.label} is up!` : clock(left)} <span className="opacity-60">✕</span>
              </button>
            );
          })}
        </div>
      )}

      {steps.length > 0 && !showIngredients && (
        <div className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-3 px-4 pb-4 pt-2">
          <button type="button" onClick={goBack} disabled={step === 0} className="btn-secondary !min-h-[56px] text-base">
            ← Back
          </button>
          {step < last ? (
            <button type="button" onClick={goNext} className="btn-primary !min-h-[56px] text-base">
              Next →
            </button>
          ) : (
            <button type="button" onClick={() => onClose(true)} className="btn-primary !min-h-[56px] text-base">
              Done cooking
            </button>
          )}
        </div>
      )}
    </div>
  );
}
