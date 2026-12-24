"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Ban, Camera, Check, ChefHat, Clock, EyeOff, GripVertical, Link2, Loader2, Minus, Pencil, Plus, Search, Soup, Trash2, Upload, X } from "lucide-react";
import type { MenuItem } from "@/lib/menu";
import { CountUp } from "@/components/ui/CountUp";
import { useLive } from "@/lib/use-live";
import type { MenuAdminView } from "@/server/menu";
import { PageSkeleton, useCounterSignOut } from "./CounterShell";

type View = MenuAdminView & { id?: string | null };
type Filter = "all" | "veg" | "nonveg" | "soldout" | "hidden";
type Dish = MenuItem & { categoryId: string };
type Draft = Pick<MenuItem, "name" | "note" | "price" | "isVeg" | "prep" | "spice" | "image"> & { bestseller: boolean; hidden: boolean; categoryId: string };
type Dialog = { kind: "add-category" } | { kind: "edit-category"; id: string } | null;

const NO_PHOTO = "/menu/no-photo.png";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "veg", label: "Veg" },
  { id: "nonveg", label: "Non-veg" },
  { id: "soldout", label: "Sold out" },
  { id: "hidden", label: "Hidden" },
];
const SPICE = ["None", "Mild", "Medium", "Hot"];

const draftOf = (d: Dish): Draft => ({
  name: d.name,
  note: d.note,
  price: d.price,
  isVeg: d.isVeg,
  prep: d.prep,
  spice: d.spice,
  image: d.image,
  bestseller: Boolean(d.bestseller),
  hidden: Boolean(d.hidden),
  categoryId: d.categoryId,
});
const blankDraft = (categoryId: string, prep = 10): Draft => ({
  name: "",
  note: "",
  price: 0,
  isVeg: true,
  prep,
  spice: 0,
  image: NO_PHOTO,
  bestseller: false,
  hidden: false,
  categoryId,
});

export function MenuScreen() {
  const onSignedOut = useCounterSignOut();
  const live = useLive<View>("/api/counter/menu", 5000);
  const v = live.data;
  const livePost = live.post;
  const [cat, setCat] = useState<string>("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  // which dish the editor shows: an id, "new", or null = the first one on screen
  const [picked, setPicked] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (live.error === "Staff only") onSignedOut();
  }, [live.error, onSignedOut]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const post = useCallback(
    async (payload: Record<string, unknown>, done?: string) => {
      try {
        const res = await livePost("/api/counter/menu", payload);
        if (done) setToast(done);
        return res;
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Something went wrong");
        return null;
      }
    },
    [livePost],
  );

  const all: Dish[] = useMemo(() => (v?.categories ?? []).flatMap((c) => c.items.map((i) => ({ ...i, categoryId: c.id }))), [v]);
  const catNames = useMemo(() => new Map((v?.categories ?? []).map((c) => [c.id, c.name])), [v]);
  const soldOut = useMemo(() => new Set(v?.soldOut ?? []), [v]);
  const q = query.trim().replace(/\s+/g, " ").toLowerCase();
  const category = (v?.categories ?? []).find((c) => c.id === cat) ?? null;

  const shown = useMemo(
    () =>
      all.filter(
        (d) =>
          (!category || d.categoryId === category.id) &&
          (!q || `${d.name} ${d.note} ${catNames.get(d.categoryId) ?? ""}`.replace(/\s+/g, " ").toLowerCase().includes(q)) &&
          (filter === "all" ||
            (filter === "veg" && d.isVeg) ||
            (filter === "nonveg" && !d.isVeg) ||
            (filter === "soldout" && soldOut.has(d.id)) ||
            (filter === "hidden" && d.hidden)),
      ),
    [all, category, q, catNames, filter, soldOut],
  );

  if (!v) {
    return <PageSkeleton error={live.error} cards={3} tiles={8} />;
  }

  const editing = picked === "new" ? null : (all.find((d) => d.id === picked) ?? shown[0] ?? null);
  const newIn = category?.id ?? v.categories[0]?.id ?? "";

  return (
    <>
      <div className="flex min-w-0 flex-1 overflow-hidden">

        <main className="flex min-w-0 flex-1 flex-col gap-4 py-6 pr-6 pl-9">
          <header className="rise flex shrink-0 items-center gap-3.5">
            <div className="min-w-0">
              <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">Menu</h1>
              <p className="mt-1 truncate text-[13.5px] font-medium text-muted">Add dishes, change prices and photos, or hide a dish. Guests see changes straight away.</p>
            </div>
            <Link
              href="/counter/kitchen"
              className="group ml-auto flex h-12 shrink-0 items-center gap-2 rounded-full bg-white px-6 text-[14.5px] font-extrabold whitespace-nowrap shadow-soft hover:bg-surface hover:shadow-lift"
            >
              <ChefHat className="size-[18px] transition-transform duration-300 group-hover:scale-110" /> Kitchen setup
            </Link>
            <button
              type="button"
              disabled={!v.categories.length}
              onClick={() => setPicked("new")}
              className="group flex h-12 shrink-0 items-center gap-2 rounded-full bg-ink px-6 text-[14.5px] font-extrabold whitespace-nowrap text-white hover:bg-ink-soft hover:shadow-nav disabled:opacity-50"
            >
              <Plus className="size-[18px] transition-transform duration-300 group-hover:rotate-90" /> Add dish
            </button>
          </header>

          <section style={{ "--i": 1 } as CSSProperties} className="rise grid shrink-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_440px] 2xl:grid-cols-[minmax(0,1fr)_500px]">
            <div className="flex min-h-[76px] min-w-0 flex-wrap items-center gap-2.5 rounded-3xl bg-white px-4 py-2 shadow-soft transition-shadow duration-300 focus-within:shadow-lift focus-within:ring-2 focus-within:ring-leaf-500/40 xl:flex-nowrap xl:pr-2 xl:pl-5 xl:py-0">
              <div
                onClick={() => searchRef.current?.focus()}
                className="flex min-w-[160px] flex-1 cursor-text items-center gap-3"
              >
                <Search className="size-5 shrink-0 text-muted" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search dishes…"
                  aria-label="Search dishes"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-11 w-full min-w-0 flex-1 bg-transparent text-[14.5px] font-semibold text-ink-text outline-none placeholder:text-muted"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery("");
                      searchRef.current?.focus();
                    }}
                    className="grid size-8 shrink-0 animate-[pop-in_.3s_backwards] place-items-center rounded-full bg-surface hover:bg-line"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="no-scrollbar flex max-w-full shrink-0 overflow-x-auto rounded-full bg-surface p-1">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={`relative flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold whitespace-nowrap 2xl:px-4 2xl:text-[12.5px] ${filter === f.id ? "text-ink-text" : "text-ink-text/55 hover:text-ink-text"}`}
                  >
                    {filter === f.id && <motion.span layoutId="menu-filter-pill" transition={{ type: "spring", stiffness: 500, damping: 36 }} className="absolute inset-0 rounded-full bg-white shadow-soft" />}
                    <span className="relative flex items-center gap-1.5">
                      {f.id === "veg" && <VegMark veg />}
                      {f.id === "nonveg" && <VegMark veg={false} />}
                      {f.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Fact icon={<Soup className="size-5" />} label="Dishes" value={v.counts.dishes} bg="linear-gradient(135deg,var(--color-leaf-500),var(--color-leaf-600))" />
              <Fact icon={<Ban className="size-5" />} label="Sold out" value={soldOut.size} bg="var(--color-spice)" onClick={() => setFilter("soldout")} />
              <Fact icon={<EyeOff className="size-5" />} label="Hidden" value={v.counts.hidden} bg="var(--color-ink)" onClick={() => setFilter("hidden")} />
            </div>
          </section>

          <CategoryChips
            v={v}
            all={all}
            active={cat}
            onPick={(id) => {
              setCat(id);
              setPicked(null);
            }}
            onAdd={() => setDialog({ kind: "add-category" })}
            onEdit={(id) => setDialog({ kind: "edit-category", id })}
            onReorder={(ids) => post({ action: "order-categories", ids }, "Menu order saved")}
          />

          <section className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_400px] gap-4 2xl:grid-cols-[minmax(0,1fr)_420px]">
            <div className="-m-1.5 grid min-h-0 auto-rows-min grid-cols-3 gap-3.5 overflow-y-auto p-1.5 2xl:grid-cols-4">
              {shown.map((d, i) => (
                <DishTile
                  key={d.id}
                  i={Math.min(i, 12) + 2}
                  d={d}
                  active={picked !== "new" && editing?.id === d.id}
                  soldOut={soldOut.has(d.id)}
                  onPick={() => setPicked(d.id)}
                  onSoldOut={(on) => post({ action: "sold-out", id: d.id, soldOut: on }, on ? `${d.name} is sold out for today` : `${d.name} is back on`)}
                />
              ))}
              <button
                type="button"
                disabled={!v.categories.length}
                onClick={() => setPicked("new")}
                style={{ "--i": Math.min(shown.length, 12) + 2 } as CSSProperties}
                className="group rise lift grid min-h-[230px] place-items-center rounded-3xl border-2 border-dashed border-leaf-300 bg-leaf-50/40 p-4 text-center hover:border-leaf-500 hover:bg-leaf-50 disabled:opacity-50"
              >
                <span>
                  <span className="mx-auto grid size-[52px] place-items-center rounded-full bg-white text-leaf-600 shadow-soft transition-transform duration-300 group-hover:scale-110">
                    <Plus className="size-6 transition-transform duration-300 group-hover:rotate-90" />
                  </span>
                  <b className="mt-3 block text-[15px] font-extrabold text-leaf-600">{category ? `Add a dish to ${category.name}` : "Add a dish"}</b>
                  <small className="text-[12px] font-semibold text-muted">Photo, name, price — guests see it at once</small>
                </span>
              </button>
              {shown.length === 0 && (
                <div className="rise col-span-full -order-1 rounded-3xl bg-white/70 py-8 text-center">
                  <b className="block text-[14.5px] font-extrabold text-ink-text">No dishes found</b>
                  <p className="mt-1 text-[12.5px] font-semibold text-muted">
                    {q ? "Try searching with a different dish name." : filter !== "all" ? "Nothing here with this filter." : "No dishes in this category yet."}
                  </p>
                </div>
              )}
            </div>

            {picked === "new" || editing ? (
              <Editor
                key={picked === "new" ? `new-${newIn}` : editing!.id}
                v={v}
                dish={picked === "new" ? null : editing}
                initial={picked === "new" ? blankDraft(newIn) : draftOf(editing!)}
                post={post}
                onSaved={(id) => setPicked(id)}
                onCancelNew={() => setPicked(null)}
                onPhotoError={setToast}
              />
            ) : (
              <div className="rise grid place-items-center rounded-3xl bg-white p-6 text-center text-[13px] font-semibold text-muted shadow-soft">
                {v.categories.length ? "Pick a dish to edit it." : "Add a category first, then its dishes."}
              </div>
            )}
          </section>
        </main>
      </div>

      <AnimatePresence>
        {dialog && (
          <DialogShell key="dialog" onClose={() => setDialog(null)}>
            <CategoryDialog
              v={v}
              cat={dialog.kind === "edit-category" ? (v.categories.find((c) => c.id === dialog.id) ?? null) : null}
              onCancel={() => setDialog(null)}
              onSave={async (name, station) => {
                if (dialog.kind === "add-category") {
                  const res = await post({ action: "add-category", name, station }, `${name} added — now add its dishes`);
                  if (res) {
                    setCat(res.id ?? "all");
                    setDialog(null);
                  }
                } else if (await post({ action: "edit-category", id: dialog.id, name, station }, "Category saved")) setDialog(null);
              }}
              onDelete={async () => {
                if (dialog.kind !== "edit-category") return;
                if (await post({ action: "delete-category", id: dialog.id }, "Category deleted")) {
                  setCat("all");
                  setDialog(null);
                }
              }}
            />
          </DialogShell>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            role="status"
            className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-[14px] font-bold text-white shadow-nav"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/* ------------------------------------------------------------------ */

function VegMark({ veg }: { veg: boolean }) {
  return (
    <span role="img" aria-label={veg ? "Veg" : "Non-veg"} className={`grid size-3.5 shrink-0 place-items-center rounded-[3px] border-[1.8px] ${veg ? "border-veg" : "border-nonveg"}`}>
      <span className={`size-1.5 rounded-full ${veg ? "bg-veg" : "bg-nonveg"}`} />
    </span>
  );
}

function Fact({ icon, label, value, bg, onClick }: { icon: ReactNode; label: string; value: number; bg: string; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick} className="group lift flex min-w-0 items-center gap-3 rounded-3xl bg-white px-4 text-left shadow-soft">
      <span className="grid size-[42px] shrink-0 place-items-center rounded-full text-white transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6" style={{ background: bg }}>
        {icon}
      </span>
      <span className="min-w-0">
        <small className="block truncate text-[12px] font-semibold text-ink-text/60">{label}</small>
        <b className="text-[22px] leading-tight font-extrabold">
          <CountUp value={value} />
        </b>
      </span>
    </Tag>
  );
}

function CategoryChips({ v, all, active, onPick, onAdd, onEdit, onReorder }: {
  v: View;
  all: Dish[];
  active: string;
  onPick: (id: string) => void;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onReorder: (ids: string[]) => void;
}) {
  const [order, setOrder] = useState<string[] | null>(null);
  const dragging = useRef<string | null>(null);
  const ids = order ?? v.categories.map((c) => c.id);
  const byId = new Map(v.categories.map((c) => [c.id, c]));
  const count = (id: string) => all.filter((d) => d.categoryId === id).length;
  const chip = "flex h-[38px] shrink-0 items-center gap-2 rounded-full text-[13px] font-bold whitespace-nowrap shadow-soft transition duration-200 hover:-translate-y-0.5 hover:shadow-lift";

  return (
    <div style={{ "--i": 2 } as CSSProperties} className="rise flex shrink-0 items-center gap-2">
      <div className="-m-1.5 flex min-w-0 items-center gap-2 overflow-x-auto p-1.5 [scrollbar-width:none]">
        <button type="button" onClick={() => onPick("all")} className={`${chip} pr-2 pl-4 ${active === "all" ? "bg-ink text-white" : "bg-white hover:bg-leaf-50"}`}>
          All <em className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold not-italic ${active === "all" ? "bg-white/15" : "bg-surface text-ink-text/60"}`}>{all.length}</em>
        </button>
        {ids.map((id) => {
          const c = byId.get(id);
          if (!c) return null;
          const on = active === id;
          return (
            <div
              key={id}
              draggable
              onDragStart={(e) => {
                dragging.current = id;
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                e.preventDefault();
                const from = dragging.current;
                if (!from || from === id) return;
                const next = ids.filter((x) => x !== from);
                next.splice(next.indexOf(id) + (ids.indexOf(from) < ids.indexOf(id) ? 1 : 0), 0, from);
                setOrder(next);
              }}
              onDragEnd={() => {
                dragging.current = null;
                if (order && order.join() !== v.categories.map((x) => x.id).join()) onReorder(order);
                setOrder(null);
              }}
              className={`${chip} cursor-grab pr-1.5 pl-4 active:cursor-grabbing ${on ? "bg-ink text-white" : "bg-white hover:bg-leaf-50"}`}
            >
              <button type="button" onClick={() => onPick(id)} className="flex items-center gap-2">
                {c.name}
                <em className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold not-italic ${on ? "bg-white/15" : "bg-surface text-ink-text/60"}`}>{count(id)}</em>
              </button>
              {on && (
                <button type="button" aria-label={`Edit the ${c.name} category`} onClick={() => onEdit(id)} className="grid size-7 place-items-center rounded-full bg-white/15 hover:bg-white/25">
                  <Pencil className="size-3" />
                </button>
              )}
            </div>
          );
        })}
        <button type="button" onClick={onAdd} data-tour="add-category" className="flex h-[38px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-[#c9c9c3] px-3.5 text-[13px] font-bold whitespace-nowrap text-ink-text/65 hover:border-leaf-500 hover:bg-white hover:text-leaf-600">
          <Plus className="size-3.5" /> Category
        </button>
      </div>
      <span className="ml-auto hidden shrink-0 items-center gap-1 text-[12px] font-semibold whitespace-nowrap text-muted 2xl:flex">
        <GripVertical className="size-3.5" /> Drag to change the order on the menu
      </span>
    </div>
  );
}

function Switch({ on, onChange, label, red, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; red?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!on);
      }}
      className={`relative ml-auto h-[22px] w-9 shrink-0 rounded-full transition disabled:opacity-50 ${on ? (red ? "bg-spice" : "bg-leaf-500") : "bg-[#e3e3df]"}`}
    >
      <span className={`absolute top-0.5 size-[18px] rounded-full bg-white shadow transition-all ${on ? "left-4" : "left-0.5"}`} />
    </button>
  );
}

function DishTile({ d, i, active, soldOut, onPick, onSoldOut }: { d: Dish; i: number; active: boolean; soldOut: boolean; onPick: () => void; onSoldOut: (on: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={active}
      onClick={onPick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && onPick()}
      style={{ "--i": i } as CSSProperties}
      className={`group rise lift flex cursor-pointer flex-col rounded-3xl bg-white p-2 shadow-soft outline-none focus-visible:ring-2 focus-visible:ring-leaf-500 ${active ? "ring-[3px] ring-ink-text" : "hover:ring-2 hover:ring-line"}`}
    >
      <div className={`relative aspect-[3/2] overflow-hidden rounded-[18px] bg-leaf-50 ${soldOut || d.hidden ? "grayscale-[.85]" : ""}`}>
        <Image src={d.image} alt="" fill sizes="(min-width: 1536px) 240px, 220px" unoptimized={d.image.startsWith("/api/")} className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.07]" />
        {d.bestseller && <span className="absolute top-2 left-2 rounded-full bg-white px-2 py-0.5 text-[10.5px] font-extrabold text-[#a56d0a]">★ Bestseller</span>}
        <span className="absolute top-2 right-2 grid size-[30px] place-items-center rounded-full bg-white text-ink-text/75 opacity-80 transition duration-300 group-hover:scale-110 group-hover:bg-ink group-hover:text-white group-hover:opacity-100">
          <Pencil className="size-3.5" />
        </span>
        {d.hidden ? (
          <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[11px] font-extrabold text-white">
            <EyeOff className="size-3" /> Hidden from guests
          </span>
        ) : (
          soldOut && <span className="absolute bottom-2 left-2 rounded-full bg-spice px-2.5 py-1 text-[11px] font-extrabold text-white">Sold out today</span>
        )}
      </div>
      <div className="flex flex-1 flex-col px-1.5 pt-2.5 pb-1">
        <b className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight">
          <VegMark veg={d.isVeg} />
          <span className="truncate">{d.name}</span>
        </b>
        <small className="mt-0.5 truncate text-[11.5px] font-semibold text-muted">{d.note || "—"}</small>
        <div className="mt-2 flex items-center gap-2">
          <span className="text-[17px] font-extrabold">₹{d.price}</span>
          <span className="ml-auto flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11.5px] font-bold text-ink-text/60">
            <Clock className="size-3" /> {d.prep} min
          </span>
        </div>
        <div className="mt-2.5 flex items-center border-t border-line pt-2 text-[12px] font-bold text-ink-text/70">
          Sold out today
          <Switch
            on={soldOut}
            red
            label={`${d.name} sold out today`}
            disabled={busy}
            onChange={async (on) => {
              setBusy(true);
              await onSoldOut(on);
              setBusy(false);
            }}
          />
        </div>
      </div>
    </div>
  );
}

/** Shrinks a photo to at most 1200 px wide and saves it as JPEG before uploading. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read that photo"))), "image/jpeg", 0.85));
}

function Editor({ v, dish, initial, post, onSaved, onCancelNew, onPhotoError }: {
  v: View;
  dish: Dish | null;
  initial: Draft;
  post: (p: Record<string, unknown>, done?: string) => Promise<View | null>;
  onSaved: (id: string | null) => void;
  onCancelNew: () => void;
  onPhotoError: (msg: string) => void;
}) {
  const [d, setD] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Draft>(k: K, value: Draft[K]) => setD((x) => ({ ...x, [k]: value }));
  const isNew = !dish;
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const catName = v.categories.find((c) => c.id === d.categoryId)?.name ?? "";
  const ok = d.name.trim().length >= 2 && Number.isInteger(d.price) && d.price >= 1;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const blob = await shrink(file);
      const res = await fetch("/api/counter/menu/photo", { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? "Couldn't upload the photo");
      set("image", json.url);
    } catch (e) {
      onPhotoError(e instanceof Error ? e.message : "Couldn't upload the photo");
    } finally {
      setUploading(false);
    }
  };

  // a picture from a link (Google Drive, a website): the server downloads and keeps a copy
  const applyLink = async () => {
    if (!link.trim() || uploading) return;
    setUploading(true);
    try {
      const res = await fetch("/api/counter/menu/photo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ link: link.trim() }) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? "Couldn't use that link");
      set("image", json.url);
      setLink("");
      setLinkOpen(false);
    } catch (e) {
      onPhotoError(e instanceof Error ? e.message : "Couldn't use that link");
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setBusy(true);
    const dishInput = { ...d, name: d.name.trim(), note: d.note.trim() };
    const res = isNew
      ? await post({ action: "add-dish", dish: dishInput }, `${dishInput.name} added to ${catName} — guests can order it now`)
      : await post({ action: "edit-dish", id: dish.id, dish: dishInput }, `${dishInput.name} saved`);
    setBusy(false);
    if (res) onSaved(isNew ? (res.id ?? null) : dish.id);
  };

  const field = "h-[42px] w-full rounded-[14px] bg-surface px-3.5 text-[14px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-leaf-500";
  const label = "mb-1 block text-[11.5px] font-bold text-muted";

  return (
    <form
      className="flex min-h-0 animate-[rise_.45s_backwards] flex-col rounded-3xl bg-white shadow-soft"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy && !uploading) void save();
      }}
    >
      <h2 className="flex items-baseline px-5 pt-[18px] text-[17px] font-extrabold">
        {isNew ? "New dish" : "Edit dish"}
        <small className="ml-auto text-[12px] font-bold text-muted">
          {catName}
          {isNew ? "" : d.hidden ? " · hidden" : " · on the menu"}
        </small>
      </h2>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-2">
        <div className="relative mt-3 aspect-[16/6] overflow-hidden rounded-[20px] bg-leaf-50">
          <Image src={d.image} alt={d.name ? `Photo of ${d.name}` : "Dish photo"} fill sizes="380px" unoptimized={d.image.startsWith("/api/")} className="object-cover" />
          {uploading && (
            <span className="absolute inset-0 grid place-items-center bg-white/60">
              <Loader2 className="size-6 animate-spin" />
            </span>
          )}
          <div className="absolute right-2.5 bottom-2.5 flex gap-1.5">
            <button type="button" onClick={() => camera.current?.click()} className="flex h-8 items-center gap-1.5 rounded-full bg-white/95 px-3 text-[12px] font-extrabold hover:bg-white">
              <Camera className="size-3.5" /> Take photo
            </button>
            <button type="button" onClick={() => upload.current?.click()} className="flex h-8 items-center gap-1.5 rounded-full bg-white/95 px-3 text-[12px] font-extrabold hover:bg-white">
              <Upload className="size-3.5" /> Upload
            </button>
            <button
              type="button"
              onClick={() => setLinkOpen((o) => !o)}
              aria-expanded={linkOpen}
              className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-extrabold ${linkOpen ? "bg-ink text-white" : "bg-white/95 hover:bg-white"}`}
            >
              <Link2 className="size-3.5" /> Link
            </button>
          </div>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (void onFile(e.target.files?.[0]), (e.target.value = ""))} />
          <input ref={upload} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => (void onFile(e.target.files?.[0]), (e.target.value = ""))} />
        </div>
        {linkOpen && (
          <div className="mt-2 animate-[rise_.3s_backwards] rounded-[16px] bg-surface p-2.5">
            <div className="flex gap-2">
              <input
                type="url"
                value={link}
                autoFocus
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => {
                  // Enter uses the link instead of saving the whole dish
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void applyLink();
                  }
                }}
                placeholder="Paste any image link, webpage link, or Google Drive link"
                aria-label="Picture link"
                className="h-9 min-w-0 flex-1 rounded-xl bg-white px-3 text-[12.5px] font-semibold outline-none focus:ring-2 focus:ring-leaf-500"
              />
              <button
                type="button"
                onClick={() => void applyLink()}
                disabled={!link.trim() || uploading}
                className="h-9 rounded-xl bg-ink px-3.5 text-[12px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-40"
              >
                Use picture
              </button>
            </div>
            <p className="mt-1.5 text-[11px] font-semibold leading-snug text-muted">Paste any public image link, webpage URL, base64 image link, or Google Drive share link. A copy is saved so the menu always keeps working.</p>
          </div>
        )}

        <label className="mt-2.5 block">
          <span className={label}>Dish name</span>
          <input value={d.name} maxLength={60} autoFocus={isNew} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Masala Puri" className={field} />
        </label>
        <label className="mt-2 block">
          <span className={label}>Short line under the name</span>
          <input value={d.note} maxLength={80} onChange={(e) => set("note", e.target.value)} placeholder="e.g. Crisp puris, spicy peas curry" className={`${field} font-semibold`} />
        </label>
        <div className="mt-2 grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className={label}>Price</span>
            <span className="relative block">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[14px] font-bold">₹</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={d.price || ""}
                onChange={(e) => set("price", Math.round(Number(e.target.value)))}
                placeholder="0"
                className={`${field} pl-8`}
              />
            </span>
          </label>
          <label className="block">
            <span className={label}>Category</span>
            <select value={d.categoryId} onChange={(e) => set("categoryId", e.target.value)} className={`${field} cursor-pointer`}>
              {v.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2.5">
          <div>
            <span className={label}>Veg or non-veg</span>
            <div className="flex h-[42px] rounded-[14px] bg-surface p-1">
              {[true, false].map((veg) => (
                <button
                  key={String(veg)}
                  type="button"
                  aria-pressed={d.isVeg === veg}
                  onClick={() => set("isVeg", veg)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-[10px] text-[12.5px] font-bold ${d.isVeg === veg ? "bg-white text-ink-text shadow-soft" : "text-ink-text/55"}`}
                >
                  <VegMark veg={veg} /> {veg ? "Veg" : "Non-veg"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className={label}>Ready in (countdown)</span>
            <div className="flex h-[42px] items-center justify-between rounded-[14px] bg-surface px-1.5">
              <button type="button" aria-label="One minute less" onClick={() => set("prep", Math.max(1, d.prep - 1))} className="grid size-[30px] place-items-center rounded-full bg-white shadow-soft">
                <Minus className="size-3.5" />
              </button>
              <b className="text-[14px] font-extrabold">{d.prep} min</b>
              <button type="button" aria-label="One minute more" onClick={() => set("prep", Math.min(120, d.prep + 1))} className="grid size-[30px] place-items-center rounded-full bg-white shadow-soft">
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
        <div className="mt-2">
          <span className={label}>Spice</span>
          <div className="flex h-[42px] rounded-[14px] bg-surface p-1">
            {SPICE.map((s, i) => (
              <button
                key={s}
                type="button"
                aria-pressed={d.spice === i}
                onClick={() => set("spice", i)}
                className={`flex-1 rounded-[10px] text-[12.5px] font-bold ${d.spice === i ? "bg-white text-ink-text shadow-soft" : "text-ink-text/55"}`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 flex items-center text-[13px] font-bold">
          Bestseller tag <small className="ml-1.5 text-[11.5px] font-semibold text-muted">shows ★ on the photo</small>
          <Switch on={d.bestseller} label="Bestseller tag" onChange={(on) => set("bestseller", on)} />
        </div>
        <div className="mt-2.5 flex items-center text-[13px] font-bold">
          Show on the menu <small className="ml-1.5 text-[11.5px] font-semibold text-muted">off = hidden from guests</small>
          <Switch on={!d.hidden} label="Show on the menu" onChange={(on) => set("hidden", !on)} />
        </div>
      </div>

      <div className="border-t border-line px-5 pt-3 pb-4">
        {confirmDelete && dish ? (
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-[12.5px] leading-snug font-semibold text-ink-text/75">
              Delete <b className="font-extrabold text-ink-text">{dish.name}</b>? Guests won&apos;t see it; old bills keep it.
            </span>
            <button type="button" onClick={() => setConfirmDelete(false)} className="h-10 rounded-full bg-surface px-4 text-[13px] font-bold">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const res = await post({ action: "delete-dish", id: dish.id }, `${dish.name} deleted`);
                setBusy(false);
                if (res) onSaved(null);
              }}
              className="flex h-10 items-center gap-1.5 rounded-full bg-nonveg px-4 text-[13px] font-extrabold text-white disabled:opacity-60"
            >
              {busy && <Loader2 className="size-3.5 animate-spin" />} Delete
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            {isNew ? (
              <button type="button" onClick={onCancelNew} className="h-[46px] rounded-full px-4 text-[13.5px] font-bold text-ink-text/70 hover:bg-surface">
                Cancel
              </button>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="flex h-[46px] items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-extrabold text-nonveg hover:bg-[#fdecea]">
                <Trash2 className="size-4" /> Delete
              </button>
            )}
            <button
              type="submit"
              disabled={!ok || busy || uploading || (!isNew && !dirty)}
              className="ml-auto flex h-[46px] items-center gap-2 rounded-full bg-leaf-500 px-6 text-[14px] font-extrabold text-white hover:bg-leaf-600 disabled:opacity-50"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : isNew ? <Plus className="size-4" /> : <Check className="size-4" strokeWidth={2.8} />}
              {isNew ? "Add to the menu" : "Save changes"}
            </button>
          </div>
        )}
        {!confirmDelete && <p className="mt-1.5 text-right text-[11.5px] font-semibold text-muted">New prices apply to new orders only.</p>}
      </div>
    </form>
  );
}

/* ---------------------------- dialogs ----------------------------- */

function DialogShell({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-40 grid place-items-center bg-scrim/40 p-6 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div initial={{ scale: 0.96, y: 8 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 8 }} role="dialog" aria-modal="true" className="w-[440px] max-w-full rounded-3xl bg-white p-6 shadow-lift">
        {children}
      </motion.div>
    </motion.div>
  );
}

function CategoryDialog({ v, cat, onSave, onDelete, onCancel }: {
  v: View;
  cat: View["categories"][number] | null;
  onSave: (name: string, station: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(cat?.name ?? "");
  const [station, setStation] = useState<string>(cat?.station ?? v.stations[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const dishes = cat?.items.length ?? 0;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => (e.preventDefault(), name.trim().length >= 2 && run(() => onSave(name.trim(), station)))}>
      <h2 className="text-[20px] font-extrabold tracking-tight">{cat ? `${cat.name} category` : "Add a category"}</h2>
      <p className="mt-1 text-[13px] font-medium text-muted">Guests see categories as the round photos on the menu curve.</p>
      <label className="mt-5 block">
        <span className="text-[12.5px] font-semibold text-muted">Name</span>
        <input
          autoFocus
          value={name}
          maxLength={30}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Rolls & Wraps"
          className="mt-1 h-12 w-full rounded-2xl bg-surface px-4 text-[16px] font-extrabold outline-none focus:ring-2 focus:ring-leaf-500"
        />
      </label>
      {v.stations.length > 1 && (
        <div className="mt-4">
          <span className="text-[12.5px] font-semibold text-muted">Which kitchen section makes it? (sections are on Kitchen setup)</span>
          <div className="mt-1 grid grid-cols-2 gap-1.5">
            {v.stations.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={station === s.id}
                onClick={() => setStation(s.id)}
                className={`h-10 rounded-xl text-[12.5px] font-bold ${station === s.id ? "bg-ink text-white" : "bg-surface text-ink-text/70 hover:bg-line"}`}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-6 flex items-center gap-2.5">
        {cat && (
          <button
            type="button"
            disabled={busy || dishes > 0}
            title={dishes > 0 ? "Move or delete its dishes first" : undefined}
            onClick={() => run(onDelete)}
            className="flex h-11 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-bold text-nonveg hover:bg-[#fdecea] disabled:opacity-40"
          >
            <Trash2 className="size-4" /> Delete
          </button>
        )}
        <span className="ml-auto" />
        <button type="button" onClick={onCancel} className="h-11 rounded-full bg-surface px-5 text-[14px] font-bold hover:bg-line">
          Cancel
        </button>
        <button type="submit" disabled={busy || name.trim().length < 2} className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-50">
          {busy && <Loader2 className="size-4 animate-spin" />} {cat ? "Save" : "Add category"}
        </button>
      </div>
      {cat && dishes > 0 && <p className="mt-2 text-[11.5px] font-semibold text-muted">To delete it, first move or delete its {dishes} {dishes === 1 ? "dish" : "dishes"}.</p>}
    </form>
  );
}

