"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { NO_STORE, SECTIONS, isSection, readTypedItem, storeOrNone, type Store } from "@/lib/grocery";
import { PantryPanel } from "@/components/PantryPanel";
import { GroceryImport } from "@/components/GroceryImport";
import { Icon } from "@/components/Icon";
import { useSession } from "next-auth/react";

interface Item {
  id: string;
  name: string;
  quantity: string | null;
  section: string;
  store: string;
}
interface PastItem extends Item {
  timesBought: number;
}
type ItemChanges = Partial<Pick<Item, "name" | "quantity" | "store" | "section">>;
type View = string; // "all", or one of the household's store ids
type Mode = "list" | "pantry";

const POLL_MS = 4000; // how often to check for changes made on other phones
const UNDO_MS = 5000; // how long "Undo" stays available after checking something off
const JSON_HEADERS = { "Content-Type": "application/json" };

function groupBySection(list: Item[]) {
  return SECTIONS.map((section) => ({
    section,
    items: list
      .filter((i) => (isSection(i.section) ? i.section : "Other") === section)
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.items.length > 0);
}

export function GroceryList({ token, householdName }: { token: string; householdName: string }) {
  const { status } = useSession();
  const api = `/api/list/${token}`;

  const [items, setItems] = useState<Item[]>([]);
  // The household's own stores. With none, this is one plain list with no store tabs.
  const [stores, setStores] = useState<Store[]>([]);
  const [loaded, setLoaded] = useState(false);
  // "#pantry" in the address opens the Pantry, so other pages can link straight to it.
  const [mode, setMode] = useState<Mode>("list");
  const [view, setView] = useState<View>("all");
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pending, setPending] = useState<Item[]>([]); // checked off, still undoable
  const [showPast, setShowPast] = useState(false);
  // Open with whatever was pasted into the add box; null when closed.
  const [importText, setImportText] = useState<string | null>(null);
  const [importImages, setImportImages] = useState<File[]>([]);
  const [pastItems, setPastItems] = useState<PastItem[]>([]);
  const [pastQuery, setPastQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const busy = useRef(0); // skip refreshes while a change is saving, so edits don't flicker
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const nameInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (busy.current > 0) return;
    try {
      const res = await fetch(api, { cache: "no-store" });
      if (!res.ok) throw new Error("load failed");
      const json = await res.json();
      if (busy.current > 0) return;
      setItems(json.items ?? []);
      setStores(json.stores ?? []);
      setLoaded(true);
      setError(null);
    } catch {
      setError("Can't reach the list right now. Retrying…");
    }
  }, [api]);

  const sendPurchase = useCallback(
    async (item: Item) => {
      const id = item.id;
      timers.current.delete(id);
      setPending((p) => p.filter((i) => i.id !== id));
      setItems((prev) => prev.filter((i) => i.id !== id));
      busy.current++;
      try {
        const res = await fetch(`${api}/items/${id}/purchase`, { method: "POST" });
        if (!res.ok) throw new Error("purchase failed");
      } catch {
        // Put it back and say so, rather than letting it quietly reappear later.
        setItems((prev) => (prev.some((i) => i.id === id) ? prev : [...prev, item]));
        setError(`"${item.name}" wasn't checked off. Check your connection and try again.`);
      } finally {
        busy.current--;
      }
    },
    [api]
  );

  // Keep the list fresh, and save checked-off items right away if the phone
  // is locked or the tab is closed during the Undo window.
  useEffect(() => {
    const flush = () => {
      const ids = Array.from(timers.current.keys());
      if (ids.length === 0) return;
      timers.current.forEach((timer, id) => {
        clearTimeout(timer);
        navigator.sendBeacon(`${api}/items/${id}/purchase`);
      });
      timers.current.clear();
      setPending([]);
      setItems((prev) => prev.filter((i) => !ids.includes(i.id)));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") load();
      else flush();
    };

    load();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [api, load]);

  async function save(request: () => Promise<Response>) {
    busy.current++;
    try {
      const res = await request();
      if (!res.ok) throw new Error("save failed");
      setError(null);
      return res;
    } catch {
      setError("That didn't save. Check your connection and try again.");
      return null;
    } finally {
      busy.current--;
    }
  }

  // Returns false when the item didn't save. Leaving out the store means "wherever
  // this is already listed, otherwise the default store".
  async function addItem(payload: { name: string; quantity: string | null; store?: string; section?: string }) {
    const res = await save(() =>
      fetch(api, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(payload) })
    );
    if (!res) return false;
    const { item } = await res.json();
    setItems((prev) =>
      prev.some((i) => i.id === item.id) ? prev.map((i) => (i.id === item.id ? item : i)) : [...prev, item]
    );
    return true;
  }

  const storeLabel = (id: string) => stores.find((s) => s.id === id)?.label ?? "";
  // If the store being viewed was removed in Settings, fall back to everything.
  const activeView: View = view !== "all" && !stores.some((s) => s.id === view) ? "all" : view;
  // In the "All" view, new items go to the first store (or no store, when none are set up).
  const addStore = activeView === "all" ? stores[0]?.id ?? NO_STORE : activeView;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const typedName = name;
    const item = readTypedItem(trimmed); // "2 lemons" is lemons, quantity 2
    setName("");
    nameInput.current?.focus();
    // On the "All" tab no store was picked, so an item already listed at another
    // store gets its amount added there instead of appearing twice.
    const ok = await addItem({
      name: item.name,
      quantity: item.quantity,
      ...(activeView === "all" ? {} : { store: activeView }),
    });
    // If it didn't save, put the words back so nothing typed is lost.
    if (!ok) setName((current) => current || typedName);
  }

  function updateItem(id: string, changes: ItemChanges) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...changes } : i)));
    save(() =>
      fetch(`${api}/items/${id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(changes) })
    );
  }

  function removeItem(id: string) {
    setEditingId(null);
    setItems((prev) => prev.filter((i) => i.id !== id));
    save(() => fetch(`${api}/items/${id}`, { method: "DELETE" }));
  }

  function buy(item: Item) {
    setEditingId(null);
    setPending((p) => [...p, item]);
    timers.current.set(item.id, setTimeout(() => sendPurchase(item), UNDO_MS));
  }

  function undo(item: Item) {
    const timer = timers.current.get(item.id);
    if (timer) clearTimeout(timer);
    timers.current.delete(item.id);
    // The other checked-off items get a fresh few seconds, so Undo can be
    // tapped again to step back through them.
    pending.forEach((other) => {
      if (other.id === item.id) return;
      const running = timers.current.get(other.id);
      if (running) clearTimeout(running);
      timers.current.set(other.id, setTimeout(() => sendPurchase(other), UNDO_MS));
    });
    setPending((p) => p.filter((i) => i.id !== item.id));
  }

  async function loadPast() {
    const res = await fetch(`${api}/archive`, { cache: "no-store" });
    if (res.ok) setPastItems((await res.json()).items ?? []);
  }

  // Past items power the suggestions under the Add box; fetch them the first time it's used.
  const pastRequested = useRef(false);
  function loadPastOnce() {
    if (pastRequested.current) return;
    pastRequested.current = true;
    loadPast().catch(() => { pastRequested.current = false; });
  }

  function openPast() {
    setShowPast(true);
    setPastQuery("");
    loadPast();
  }

  function forgetPast(id: string) {
    setPastItems((prev) => prev.filter((p) => p.id !== id));
    save(() => fetch(`${api}/archive/${id}`, { method: "DELETE" }));
  }

  useEffect(() => {
    if (window.location.hash === "#pantry") setMode("pantry");
  }, []);

  function switchMode(next: Mode) {
    setMode(next);
    setEditingId(null);
    window.history.replaceState(null, "", next === "pantry" ? "#pantry" : window.location.pathname);
    if (next === "list") load();
  }

  function switchView(next: View) {
    setView(next);
    setEditingId(null);
    window.scrollTo({ top: 0 });
  }

  const pendingIds = new Set(pending.map((i) => i.id));
  const visible = items.filter((i) => !pendingIds.has(i.id));
  // An item whose store is no longer on the household's list counts as "no store".
  const storeOf = (i: Item) => storeOrNone(i.store, stores);
  const countFor = (id: string) => visible.filter((i) => storeOf(i) === id).length;
  const storesToShow: string[] =
    activeView === "all" ? [...stores.map((s) => s.id), NO_STORE].filter((id) => countFor(id) > 0) : [activeView];
  const tabs: { id: View; label: string; count: number }[] = [
    { id: "all", label: "All", count: visible.length },
    ...stores.map((s) => ({ id: s.id, label: s.label, count: countFor(s.id) })),
  ];
  const lastBought = pending[pending.length - 1];
  const onListNames = new Set(visible.map((i) => i.name.trim().toLowerCase()));
  const query = pastQuery.trim().toLowerCase();
  const filteredPast = query ? pastItems.filter((p) => p.name.toLowerCase().includes(query)) : pastItems;

  const typedItem = readTypedItem(name);
  const typed = typedItem.name.toLowerCase();
  const suggestions =
    typed.length >= 2
      ? pastItems
          .filter((p) => p.name.toLowerCase().includes(typed) && !onListNames.has(p.name.trim().toLowerCase()))
          .sort((a, b) => b.timesBought - a.timesBought)
          .slice(0, 6)
      : [];

  const isEmpty = activeView === "all" ? visible.length === 0 : countFor(activeView) === 0;

  return (
    <div className="pb-28">
      <div className="max-w-2xl">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          {/* Signed-in members already see the household on the tab at the top. */}
          {status !== "authenticated" && <p className="label">{householdName}</p>}
          <h1 className="page-title">Groceries</h1>
        </div>
        {mode === "list" && loaded && visible.length > 0 && <p className="text-sm text-ink-light">{visible.length} to get</p>}
      </div>

      <div className="mt-3 flex gap-6 border-b border-linen-300 text-[15px]">
        {([["list", "List"], ["pantry", "Pantry"]] as const).map(([m, label]) => (
          <button
            key={m}
            onClick={() => switchMode(m)}
            aria-current={mode === m ? "page" : undefined}
            className={`-mb-px min-h-[44px] border-b-[3px] ${mode === m ? "border-brand font-semibold text-ink" : "border-transparent font-medium text-ink-light hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
        <button onClick={openPast} className="-mb-px min-h-[44px] border-b-[3px] border-transparent font-medium text-ink-light hover:text-ink">
          Past items
        </button>
      </div>

      {mode === "pantry" && <PantryPanel token={token} onAddedToList={load} />}

      {mode === "list" && (
      <>

      {stores.length > 0 && (
      <div className="-mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => {
          const active = tab.id === activeView;
          return (
            <button
              key={tab.id}
              onClick={() => switchView(tab.id)}
              className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium ${
                active ? "bg-ink text-white" : "bg-linen-200 text-ink"
              }`}
            >
              {tab.label}
              {tab.count > 0 && (
                <span className={`ml-1.5 ${active ? "opacity-80" : "text-ink-light"}`}>{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>
      )}

      {/* One box for everything: type "2 lemons", or paste a whole message to have it read. */}
      <form
        onSubmit={handleAdd}
        className="mt-4 flex items-center gap-1 rounded-xl border border-linen-400/70 bg-white p-1 pl-3.5 focus-within:border-ink-light focus-within:ring-4 focus-within:ring-ink/10"
      >
        <input
          ref={nameInput}
          className="min-h-[42px] min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-light/80 focus:outline-none"
          placeholder={addStore ? `Add to ${storeLabel(addStore)}, e.g. 2 lemons` : "Add an item, e.g. 2 lemons"}
          aria-label="Add an item"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={loadPastOnce}
          onPaste={(e) => {
            const images = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
            const text = e.clipboardData.getData("text");
            if (images.length === 0 && !text.trim().includes("\n") && text.length <= 80) return;
            e.preventDefault();
            setImportImages(images);
            setImportText(text);
          }}
          enterKeyHint="done"
          autoComplete="off"
          maxLength={120}
        />
        {name.trim() ? (
          <button type="submit" className="btn-primary !min-h-[42px] shrink-0 !px-5">Add</button>
        ) : (
          <button
            type="button"
            onClick={() => { setImportImages([]); setImportText(""); }}
            aria-label="Add from a text or screenshot"
            title="Add from a text or screenshot"
            className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ink-light hover:bg-linen-100 hover:text-ink"
          >
            <Icon name="image" size={18} /> Screenshot
          </button>
        )}
      </form>

      {/* Things the family has bought before that match what's being typed: one tap to add. */}
      {suggestions.length > 0 && (
        <div className="chip-row mt-2">
          {suggestions.map((p) => (
            <button
              key={p.id}
              type="button"
              className="chip !min-h-[34px] !px-3 text-[13px]"
              onClick={() => {
                addItem({
                  name: p.name,
                  quantity: typedItem.quantity || p.quantity,
                  store: p.store,
                  section: isSection(p.section) ? p.section : undefined,
                });
                setName("");
              }}
            >
              + {p.name}
            </button>
          ))}
        </div>
      )}

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}

      {loaded && isEmpty && (
        <p className="py-10 text-center text-ink-light">
          {activeView === "all" ? "The list is empty" : `Nothing on the ${storeLabel(activeView)} list`}
          {activeView === "all" && (
            <span className="mx-auto mt-1 block max-w-xs text-sm">
              Type what you need above. To shop for a recipe, open it and tap “Add all to groceries”.
            </span>
          )}
        </p>
      )}

      </>
      )}
      </div>

      {mode === "list" && (
      <>
      {/* One card per store; side by side on a computer. */}
      <div className={`mt-5 space-y-5 ${storesToShow.length > 1 ? "lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0" : "max-w-2xl"}`}>
        {storesToShow.map((storeId) => {
          const groups = groupBySection(visible.filter((i) => storeOf(i) === storeId));
          if (groups.length === 0) return null;
          return (
            <div key={storeId || "no-store"} className="card p-4 sm:p-5">
              {activeView === "all" && stores.length > 0 && (
                <div className="mb-4 flex items-baseline justify-between ruled">
                  <h2 className="font-display text-2xl text-ink">
                    {storeId ? storeLabel(storeId) : "No store"}
                    <span className="ml-2 text-sm text-ink-light">{countFor(storeId)}</span>
                  </h2>
                  {storeId && (
                    <button onClick={() => switchView(storeId)} className="text-sm font-medium text-brand-ink">
                      Shop →
                    </button>
                  )}
                </div>
              )}
              <div className="space-y-5">
                {groups.map(({ section, items: sectionItems }) => (
                  <section key={section}>
                    <p className="text-sm font-semibold text-ink-light">{section}</p>
                    <ul className="divide-y divide-linen-300 border-b border-linen-300">
                      {sectionItems.map((item) => (
                        <li key={item.id}>
                          <div className="flex items-center gap-3 py-2.5">
                            <button
                              aria-label={`Mark ${item.name} as bought`}
                              onClick={() => buy(item)}
                              className="h-7 w-7 shrink-0 rounded-md border-2 border-linen-400 bg-white transition hover:border-forest hover:bg-forest-50"
                            />
                            <button
                              onClick={() => setEditingId(editingId === item.id ? null : item.id)}
                              className="flex min-h-[32px] min-w-0 flex-1 items-baseline justify-between gap-3 text-left"
                            >
                              <span className="text-lg text-ink">{item.name}</span>
                              {item.quantity && <span className="measure shrink-0 text-sm">{item.quantity}</span>}
                            </button>
                          </div>
                          {editingId === item.id && (
                            <ItemEditor
                              item={item}
                              stores={stores}
                              onChange={(changes) => updateItem(item.id, changes)}
                              onRemove={() => removeItem(item.id)}
                              onClose={() => setEditingId(null)}
                            />
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      </>
      )}

      {lastBought && (
        <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 md:bottom-6">
          <div className="flex items-center gap-4 rounded-lg bg-ink px-5 py-3 text-sm text-white shadow-lg">
            <span>
              ✓ Bought {lastBought.name}
              {pending.length > 1 ? ` +${pending.length - 1} more` : ""}
            </span>
            <button onClick={() => undo(lastBought)} className="font-semibold underline">
              Undo
            </button>
          </div>
        </div>
      )}

      {importText !== null && (
        <GroceryImport api={api} stores={stores} initialText={importText} initialImages={importImages} onAdd={addItem} onClose={() => { setImportText(null); setName(""); }} />
      )}

      {showPast && (
        <div className="fixed inset-0 z-50 bg-ink/40" onClick={() => setShowPast(false)}>
          <div
            className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[85vh] max-w-xl flex-col rounded-t-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between ruled">
              <h2 className="font-display text-2xl text-ink">Past items</h2>
              <button onClick={() => setShowPast(false)} className="font-medium text-ink-light">
                Done
              </button>
            </div>
            <input
              className="input mt-3"
              placeholder="Search…"
              value={pastQuery}
              onChange={(e) => setPastQuery(e.target.value)}
              autoComplete="off"
            />
            <ul className="mt-3 flex-1 divide-y divide-linen-300/70 overflow-y-auto">
              {filteredPast.length === 0 && (
                <li className="py-6 text-center text-sm text-ink-light">
                  {pastItems.length === 0 ? "Items you check off will show up here." : "No matches."}
                </li>
              )}
              {filteredPast.map((p) => {
                const onList = onListNames.has(p.name.trim().toLowerCase());
                return (
                  <li key={p.id} className="flex items-center gap-3 py-3">
                    <button
                      onClick={() => forgetPast(p.id)}
                      aria-label={`Remove ${p.name} from past items`}
                      className="px-1 text-xs text-ink-light hover:text-danger"
                    >
                      ✕
                    </button>
                    <div className="flex-1">
                      <p className="text-ink">{p.name}</p>
                      <p className="text-xs text-ink-light">
                        {storeLabel(p.store) ? `${storeLabel(p.store)} · ` : ""}{p.section} · bought {p.timesBought}×
                      </p>
                    </div>
                    {onList ? (
                      <span className="text-xs text-forest-dark">On list ✓</span>
                    ) : (
                      <button
                        onClick={() =>
                          addItem({
                            name: p.name,
                            quantity: p.quantity,
                            store: p.store,
                            section: isSection(p.section) ? p.section : undefined,
                          })
                        }
                        className="btn-primary shrink-0"
                      >
                        + Add
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function ItemEditor({
  item,
  stores,
  onChange,
  onRemove,
  onClose,
}: {
  item: Item;
  stores: Store[];
  onChange: (changes: ItemChanges) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [qty, setQty] = useState(item.quantity ?? "");
  const [itemName, setItemName] = useState(item.name);

  function saveQty() {
    const next = qty.trim() || null;
    if (next !== item.quantity) onChange({ quantity: next });
  }

  function saveName() {
    const next = itemName.trim();
    if (!next) setItemName(item.name);
    else if (next !== item.name) onChange({ name: next });
  }

  return (
    <div className="mb-3 grid grid-cols-2 gap-3 rounded-lg bg-linen-100 p-3 text-sm">
      <label className="col-span-2">
        <span className="label">Name</span>
        <input
          className="input"
          value={itemName}
          onChange={(e) => setItemName(e.target.value)}
          onBlur={saveName}
          maxLength={120}
          autoComplete="off"
        />
      </label>
      <label className="col-span-2">
        <span className="label">Quantity</span>
        <input
          className="input"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          onBlur={saveQty}
          placeholder="e.g. 2, 1 dozen, 3 lb"
        />
      </label>
      {stores.length > 0 && (
        <label>
          <span className="label">Store</span>
          <select className="input" value={storeOrNone(item.store, stores)} onChange={(e) => onChange({ store: e.target.value })}>
            {storeOrNone(item.store, stores) === NO_STORE && <option value={NO_STORE}>No store</option>}
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={stores.length > 0 ? "" : "col-span-2"}>
        <span className="label">Section</span>
        <select
          className="input"
          value={isSection(item.section) ? item.section : "Other"}
          onChange={(e) => onChange({ section: e.target.value })}
        >
          {SECTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <div className="col-span-2 flex items-center justify-between">
        <button onClick={onRemove} className="text-danger">
          Remove from list
        </button>
        <button
          onClick={() => {
            saveName();
            saveQty();
            onClose();
          }}
          className="btn-secondary"
        >
          Done
        </button>
      </div>
    </div>
  );
}
