import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import * as D from "@radix-ui/react-dialog";
import { Check, ChevronDown, LoaderCircle } from "lucide-react";
import { norm, toneOf } from "./api";

export type Notify = (message: string, bad?: boolean) => void;
export const Spin = ({ size = 15 }: { size?: number }) => <LoaderCircle className="spin" size={size} />;
export const StatusBadge = ({ status }: { status: string }) => (
  <span className={`badge ${toneOf(status)}`}><span className="dot" />{status || "Nouveau"}</span>
);

export function Modal({ open, onClose, title, note, children }: { open: boolean; onClose: () => void; title: string; note?: string; children: ReactNode }) {
  return (
    <D.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <D.Portal>
        <D.Overlay className="overlay" />
        <D.Content className="modal" {...(note ? {} : { "aria-describedby": undefined })}>
          <D.Title className="modal-title">{title}</D.Title>
          {note && <D.Description className="muted">{note}</D.Description>}
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Field({ label, error, hint, children, className = "" }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`field ${error ? "invalid" : ""} ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error" role="alert">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

type Item = { id: number; name: string };
/** Liste avec recherche : on tape, on choisit. */
export function Picker({ items, value, onChange, placeholder, disabled, loading, seed = "" }: { items: Item[]; value: number | null; onChange: (id: number | null) => void; placeholder: string; disabled?: boolean; loading?: boolean; seed?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = items.find((i) => i.id === value);
  const n = norm(q ?? "");
  const hits = n ? items.filter((i) => norm(i.name).includes(n) || String(i.id) === n) : items;
  useEffect(() => { if (seed) setQ(seed); }, [seed]);
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [at, open]);
  const choose = (i: Item) => { onChange(i.id); setQ(null); setOpen(false); };
  return (
    <div className="picker">
      <input
        role="combobox" aria-expanded={open} aria-controls={id} aria-autocomplete="list" autoComplete="off" disabled={disabled}
        placeholder={loading ? "Chargement..." : placeholder} value={q ?? current?.name ?? ""}
        onFocus={(e) => { e.target.select(); setOpen(true); setAt(0); }}
        onClick={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setAt(0); if (value !== null) onChange(null); }}
        onBlur={() => {
          setOpen(false);
          const exact = q !== null && items.find((i) => norm(i.name) === n || String(i.id) === n);
          if (exact) choose(exact);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setAt((a) => Math.min(a + 1, hits.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && open && hits[at]) { e.preventDefault(); choose(hits[at]); }
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {loading ? <Spin /> : <ChevronDown size={15} />}
      {open && !disabled && !loading && (
        <ul className="picker-list" id={id} role="listbox" ref={list}>
          {hits.map((i, k) => (
            <li key={i.id} role="option" aria-selected={i.id === value} className={k === at ? "at" : ""}
              onMouseDown={(e) => { e.preventDefault(); choose(i); }} onMouseEnter={() => setAt(k)}>
              {i.name}{i.id === value && <Check size={14} />}
            </li>
          ))}
          {!hits.length && <li className="none">Aucun résultat</li>}
        </ul>
      )}
    </div>
  );
}
