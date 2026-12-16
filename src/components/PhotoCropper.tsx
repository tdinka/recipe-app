"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { clampCrop, frameShare, MAX_ZOOM, WHOLE, type Crop } from "@/lib/crop";

// A sheet for choosing which part of a photo shows: drag to move, pinch or use the slider to zoom.
export function PhotoCropper({
  src,
  title,
  initial = WHOLE,
  saveLabel,
  savingLabel,
  needsChange = false,
  hint,
  onSave,
  onClose,
  children,
}: {
  src: string;
  title: string;
  initial?: Crop;
  saveLabel: string;
  savingLabel: string;
  /** Keep the save button off until the photo has been moved or zoomed. */
  needsChange?: boolean;
  hint?: string;
  /** Returns a message if it couldn't be saved, or null when done. */
  onSave: (img: HTMLImageElement, crop: Crop) => Promise<string | null>;
  onClose: () => void;
  /** Other choices, shown under the save button. */
  children?: (busy: boolean) => ReactNode;
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [crop, setCrop] = useState<Crop>(initial);
  const [changed, setChanged] = useState(false);
  const [broken, setBroken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const img = useRef<HTMLImageElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  // Fingers (or the mouse) currently on the photo.
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  function measure() {
    const el = img.current;
    if (!el?.naturalWidth) return;
    setSize({ w: el.naturalWidth, h: el.naturalHeight });
    setCrop((c) => clampCrop(c, el.naturalWidth, el.naturalHeight));
  }
  // A photo that was already loaded never says so again.
  useEffect(measure, []);

  function change(next: (c: Crop) => Crop) {
    if (!size || saving) return;
    setCrop((c) => clampCrop(next(c), size.w, size.h));
    setChanged(true);
  }

  // Moves the photo by this many pixels on screen.
  function moveBy(dx: number, dy: number) {
    const box = frame.current?.getBoundingClientRect();
    if (!box || !size) return;
    change((c) => {
      const share = frameShare(size.w, size.h, c.zoom);
      return { ...c, x: c.x - (dx / box.width) * share.w, y: c.y - (dy / box.height) * share.h };
    });
  }

  function onPointerMove(e: React.PointerEvent) {
    const before = fingers.current.get(e.pointerId);
    if (!before) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = Array.from(fingers.current).find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, now);
    if (other) {
      const was = Math.hypot(before.x - other.x, before.y - other.y);
      const is = Math.hypot(now.x - other.x, now.y - other.y);
      if (was > 10) change((c) => ({ ...c, zoom: (c.zoom * is) / was }));
      // The middle of the two fingers moves half as far as the finger that moved.
      moveBy((now.x - before.x) / 2, (now.y - before.y) / 2);
    } else {
      moveBy(now.x - before.x, now.y - before.y);
    }
  }
  function onPointerEnd(e: React.PointerEvent) {
    fingers.current.delete(e.pointerId);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step = { ArrowLeft: [16, 0], ArrowRight: [-16, 0], ArrowUp: [0, 16], ArrowDown: [0, -16] }[e.key];
    if (!step) return;
    e.preventDefault();
    moveBy(step[0], step[1]);
  }

  async function save() {
    if (!img.current || !size || saving) return;
    setSaving(true);
    setError(null);
    const problem = await onSave(img.current, crop).catch(() => "Couldn't crop that photo. Try again.");
    // When it worked, whoever opened this closes it.
    if (problem) setError(problem);
    setSaving(false);
  }

  const share = size && frameShare(size.w, size.h, crop.zoom);

  // Drawn outside the page's own layout, because the recipe form would treat keys typed here as its own.
  return createPortal(
    <div className="sheet-backdrop" onClick={saving ? undefined : onClose}>
      <div className="sheet overflow-y-auto" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl text-ink">{title}</h2>
          <button type="button" onClick={onClose} disabled={saving} className="py-1 text-sm font-medium text-ink-light">Cancel</button>
        </div>

        {broken ? (
          <p className="mt-3 text-sm text-ink-light">This photo couldn&apos;t be loaded, so it can&apos;t be cropped.</p>
        ) : (
          <>
            <div
              ref={frame}
              tabIndex={0}
              role="group"
              aria-label="Photo. Drag or use the arrow keys to move it."
              onKeyDown={onKeyDown}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              }}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerEnd}
              onPointerCancel={onPointerEnd}
              className="relative mt-3 aspect-[4/3] w-full shrink-0 cursor-move touch-none select-none overflow-hidden rounded-xl bg-linen-200"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={img}
                src={src}
                alt=""
                draggable={false}
                onLoad={measure}
                onError={() => setBroken(true)}
                className="pointer-events-none absolute max-w-none"
                style={
                  share
                    ? {
                        width: `${100 / share.w}%`,
                        height: `${100 / share.h}%`,
                        left: `${50 - (crop.x / share.w) * 100}%`,
                        top: `${50 - (crop.y / share.h) * 100}%`,
                      }
                    : { opacity: 0 }
                }
              />
              {/* Thirds, to help line things up */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }, (_, i) => <span key={i} className="border-[0.5px] border-white/40" />)}
              </div>
            </div>
            <label className="mt-3 flex items-center gap-3 text-sm text-ink-light">
              Zoom
              <input
                type="range"
                min={1}
                max={MAX_ZOOM}
                step={0.01}
                value={crop.zoom}
                disabled={!size || saving}
                onChange={(e) => { const zoom = Number(e.target.value); change((c) => ({ ...c, zoom })); }}
                className="h-9 flex-1 accent-brand"
              />
            </label>
            <p className="text-xs text-ink-light">Drag the photo to choose what shows.{hint && ` ${hint}`}</p>
            {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
            <button type="button" onClick={save} disabled={!size || saving || (needsChange && !changed)} className="btn-primary mt-3 w-full shrink-0 disabled:opacity-50">
              {saving ? savingLabel : saveLabel}
            </button>
          </>
        )}
        {children?.(saving)}
      </div>
    </div>,
    document.body
  );
}
