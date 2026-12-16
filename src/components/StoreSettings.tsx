"use client";

import { useEffect, useState } from "react";
import { MAX_STORES, MAX_STORE_NAME, type Store } from "@/lib/grocery";

// Lets a household name the stores it shops at. With none, the grocery list is
// one plain list; with some, the list gets a tab per store.
export function StoreSettings() {
  const [stores, setStores] = useState<Store[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/household/stores")
      .then((res) => (res.ok ? res.json() : { stores: [] }))
      .then((json) => setStores(json.stores ?? []))
      .catch(() => setStores([]));
  }, []);

  async function save(next: { id?: string; label: string }[]) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/household/stores", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stores: next }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? "That didn't save. Try again.");
        return false;
      }
      setStores(json.stores ?? []);
      return true;
    } catch {
      setError("That didn't save. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const label = name.trim();
    if (!label || !stores || busy) return;
    if (stores.some((s) => s.label.toLowerCase() === label.toLowerCase())) {
      setError(`${label} is already on the list.`);
      return;
    }
    if (await save([...stores, { label }])) setName("");
  }

  function remove(store: Store) {
    if (!stores) return;
    if (!window.confirm(`Remove ${store.label}? Anything listed under it stays on your grocery list, without a store.`)) return;
    save(stores.filter((s) => s.id !== store.id));
  }

  function makeFirst(store: Store) {
    if (!stores) return;
    save([store, ...stores.filter((s) => s.id !== store.id)]);
  }

  if (!stores) return <p className="text-sm text-ink-light">Loading…</p>;
  const full = stores.length >= MAX_STORES;

  return (
    <div className="card p-5">
      <h2 className="font-display text-lg text-ink">Grocery stores</h2>
      <p className="mt-1 text-sm text-ink-light">
        Optional. Add the stores you shop at and the grocery list gets a tab for each one. With no stores, it is one
        simple list.
      </p>

      {stores.length > 0 && (
        <ul className="mt-4 divide-y divide-linen-300/70">
          {stores.map((store, i) => (
            <li key={store.id} className="flex items-center gap-3 py-2.5">
              <span className="flex-1 text-ink">
                {store.label}
                {i === 0 && stores.length > 1 && <span className="ml-2 text-xs text-ink-light">new items go here</span>}
              </span>
              {i > 0 && (
                <button type="button" onClick={() => makeFirst(store)} disabled={busy} className="text-xs font-medium text-brand-ink hover:underline">
                  Make first
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(store)}
                disabled={busy}
                aria-label={`Remove ${store.label}`}
                className="px-1 text-sm text-ink-light hover:text-danger"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Not a <form>, to match the other cards; Enter adds the store. */}
      {!full && (
        <div className="mt-4 flex gap-2">
          <input
            className="input"
            value={name}
            maxLength={MAX_STORE_NAME}
            placeholder="Store name"
            aria-label="Store name"
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <button type="button" onClick={add} disabled={busy || !name.trim()} className="btn-secondary shrink-0">
            Add store
          </button>
        </div>
      )}
      {full && <p className="mt-3 text-xs text-ink-light">That&apos;s the most stores the list can hold ({MAX_STORES}).</p>}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
