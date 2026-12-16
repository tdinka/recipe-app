"use client";

import { useEffect, useRef, useState } from "react";
import type { Store } from "@/lib/grocery";
import { Icon } from "@/components/Icon";

interface FoundItem {
  key: number;
  name: string;
  quantity: string;
  store: string;
  storeFrom: "message" | "usual" | "default";
  section: string;
  unsure: boolean;
  note: string | null;
}

type AddPayload = { name: string; quantity: string | null; store: string; section?: string };

const MAX_IMAGES = 4;
const MAX_EDGE = 2000; // shrink big screenshots so they upload quickly; text stays sharp

// Shrinks a screenshot and turns it into a JPEG the server can read.
async function prepareImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("unreadable image"));
      el.src = url;
    });
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Paste a text message or pick a screenshot of one; the items it mentions are
// read out, shown for a quick check, then added to the list in one go.
export function GroceryImport({
  api,
  stores,
  initialText = "",
  initialImages,
  onAdd,
  onClose,
}: {
  api: string;
  // The household's stores. With none, the store picker is left out.
  stores: Store[];
  // What was pasted into the add box, if anything.
  initialText?: string;
  initialImages?: File[];
  onAdd: (payload: AddPayload) => Promise<unknown>;
  onClose: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [images, setImages] = useState<string[]>([]);
  const [found, setFound] = useState<FoundItem[] | null>(null);
  const [reading, setReading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function addFiles(files: File[]) {
    setError(null);
    const room = MAX_IMAGES - images.length;
    if (files.length > room) setError(`Up to ${MAX_IMAGES} screenshots at a time.`);
    try {
      const prepared = await Promise.all(files.slice(0, Math.max(room, 0)).map(prepareImage));
      setImages((prev) => [...prev, ...prepared]);
    } catch {
      setError("Couldn't open that image. Try a different screenshot.");
    }
  }

  useEffect(() => {
    if (initialImages?.length) addFiles(initialImages);
    // Only what was pasted when the sheet opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function read() {
    if (!text.trim() && images.length === 0) return;
    setReading(true);
    setError(null);
    try {
      const res = await fetch(`${api}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.trim() || undefined, images }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? "Couldn't read that. Try again.");
        return;
      }
      const items: Omit<FoundItem, "key">[] = (json?.items ?? []).map(
        (i: Omit<FoundItem, "key" | "quantity"> & { quantity: string | null }) => ({ ...i, quantity: i.quantity ?? "" })
      );
      if (items.length === 0) {
        setError("I didn't find anything to buy in that. Check it's the right message and try again.");
        return;
      }
      setFound(items.map((item, key) => ({ ...item, key })));
    } catch {
      setError("Couldn't read that. Check your connection and try again.");
    } finally {
      setReading(false);
    }
  }

  function change(key: number, changes: Partial<FoundItem>) {
    setFound((prev) => prev?.map((i) => (i.key === key ? { ...i, ...changes } : i)) ?? null);
  }

  async function addAll() {
    if (!found) return;
    const ready = found.filter((i) => i.name.trim());
    setAdding(true);
    for (const item of ready) {
      await onAdd({
        name: item.name.trim(),
        quantity: item.quantity.trim() || null,
        store: item.store,
        section: item.section,
      });
    }
    setAdding(false);
    onClose();
  }

  const unsureCount = found?.filter((i) => i.unsure).length ?? 0;
  const count = found?.filter((i) => i.name.trim()).length ?? 0;

  return (
    <div className="sheet-backdrop" onClick={adding ? undefined : onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between ruled">
          <h2 className="font-display text-2xl text-ink">{found ? "Check the list" : "Read a message"}</h2>
          <button onClick={onClose} disabled={adding} className="font-medium text-ink-light">
            Cancel
          </button>
        </div>

        {!found && (
          <>
            <p className="mt-1 text-sm text-ink-light">
              Paste a text someone sent you, or add a screenshot of it. You'll get to check the items before
              they go on the list.
            </p>
            <textarea
              className="input mt-3 min-h-[120px]"
              placeholder={"e.g. Can you grab milk, 2 avocados and eggs? And paper towels from Costco"}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
                if (files.length > 0) {
                  e.preventDefault();
                  addFiles(files);
                }
              }}
            />

            {images.length > 0 && (
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {images.map((src, index) => (
                  <div key={index} className="relative shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`Screenshot ${index + 1}`} className="h-24 w-16 rounded-lg border border-linen-300 object-cover" />
                    <button
                      aria-label={`Remove screenshot ${index + 1}`}
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== index))}
                      className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-lg bg-ink text-xs text-white"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />

            {error && <p className="mt-3 text-sm text-danger">{error}</p>}

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={reading || images.length >= MAX_IMAGES}
                className="btn-secondary flex-1"
              >
                <Icon name="image" size={17} /> {images.length > 0 ? "Add another" : "Add screenshot"}
              </button>
              <button
                type="button"
                onClick={read}
                disabled={reading || (!text.trim() && images.length === 0)}
                className="btn-primary flex-1"
              >
                {reading ? "Reading…" : "Find items"}
              </button>
            </div>
          </>
        )}

        {found && (
          <>
            <p className="mt-1 text-sm text-ink-light">
              Found {found.length} {found.length === 1 ? "item" : "items"}. Fix anything that's off, then add them.
              {unsureCount > 0 && (
                <span className="text-mustard-dark">
                  {" "}
                  {unsureCount === 1 ? "One is" : `${unsureCount} are`} marked to double-check.
                </span>
              )}
            </p>

            <ul className="-mx-1 mt-3 flex-1 space-y-2 overflow-y-auto px-1 pb-1">
              {found.map((item) => (
                <li
                  key={item.key}
                  className={`rounded-xl border p-2.5 ${item.unsure ? "border-mustard/50 bg-mustard-50" : "border-linen-300 bg-white"}`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      className="input flex-1 !py-2"
                      aria-label="Item"
                      value={item.name}
                      onChange={(e) => change(item.key, { name: e.target.value })}
                    />
                    <button
                      aria-label={`Leave out ${item.name}`}
                      onClick={() => setFound((prev) => prev?.filter((i) => i.key !== item.key) ?? null)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-light hover:bg-linen-200"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      className="input w-28 !py-2"
                      aria-label="Quantity"
                      placeholder="Qty"
                      value={item.quantity}
                      onChange={(e) => change(item.key, { quantity: e.target.value })}
                    />
                    {stores.length > 0 && (
                      <select
                        className="input flex-1 !py-2"
                        aria-label="Store"
                        value={item.store}
                        onChange={(e) => change(item.key, { store: e.target.value, storeFrom: "message" })}
                      >
                        {stores.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  {stores.length > 0 && item.storeFrom === "usual" && (
                    <p className="mt-1.5 text-xs text-ink-light">
                      No store mentioned, so this uses where you bought it last time.
                    </p>
                  )}
                  {item.unsure && (
                    <p className="mt-1.5 text-xs text-mustard-dark">Double-check: {item.note ?? "this one was hard to read"}</p>
                  )}
                </li>
              ))}
              {found.length === 0 && <li className="py-6 text-center text-sm text-ink-light">Nothing left to add.</li>}
            </ul>

            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setFound(null)} disabled={adding} className="btn-secondary">
                ← Back
              </button>
              <button type="button" onClick={addAll} disabled={adding || count === 0} className="btn-primary flex-1">
                {adding ? "Adding…" : `Add ${count} ${count === 1 ? "item" : "items"}`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
