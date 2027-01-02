import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

/* Shared page header: eyebrow + title + subtitle on the left, primary action on the right. */
export function PageHeading({ icon, eyebrow, title, subtitle, children }: { icon: ReactNode; eyebrow: ReactNode; title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{icon} {eyebrow}</div>
        <h1>{title}</h1>
        {subtitle != null && <p>{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export type StatTone = "blue" | "green" | "amber" | "violet";

/* Shared KPI card used by Dashboard, Modules, Ledger and Purchase reports. */
export function StatCard({ label, value, foot, icon, tone = "blue" }: { label: ReactNode; value: ReactNode; foot?: ReactNode; icon?: ReactNode; tone?: StatTone }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        {icon && <div className={`stat-icon ${tone}`}>{icon}</div>}
      </div>
      <div className="stat-value">{value}</div>
      {foot != null && <div className="stat-foot">{foot}</div>}
    </div>
  );
}

const GRANITE_COLORS: Record<string, string> = { "black galaxy": "#26262b", "absolute black": "#0a0a0a", "tan brown": "#8a5a33", "steel grey": "#7a8288", "kashmir white": "#d8d5cc", "ruby red": "#7c2d26" };
const GRANITE_PALETTE = ["#3d4756", "#6b4f35", "#54423a", "#46525e", "#71543a", "#2f3a33"];
export function GraniteSwatch({ name }: { name: string }) {
  const key = name.trim().toLowerCase();
  const bg = GRANITE_COLORS[key] ?? GRANITE_PALETTE[[...key].reduce((s, c) => s + c.charCodeAt(0), 0) % GRANITE_PALETTE.length];
  return <span className="granite-swatch" title={name} aria-hidden="true" style={{ background: bg }} />;
}

export function EmptyState({ title, description, actionLabel, onAction }: { title: string; description?: string; actionLabel?: string; onAction?: () => void }) {
  return <div className="empty-state"><b>{title}</b>{description && <p>{description}</p>}{actionLabel && onAction && <button type="button" className="primary-btn" onClick={onAction}>{actionLabel}</button>}</div>;
}
export function KanbanBoard({ columns, items }: { columns: { id: string; title: string }[]; items: { id: string; title: string; sub?: string; column: string }[] }) {
  return <div className="kanban-board">{columns.map(col => { const colItems = items.filter(i => i.column === col.id); return <div key={col.id} className="kanban-col"><h4>{col.title} <span>{colItems.length}</span></h4>{colItems.length === 0 ? <p className="kanban-empty">—</p> : colItems.map(i => <div key={i.id} className="kanban-card"><b>{i.title}</b>{i.sub && <small>{i.sub}</small>}</div>)}</div>; })}</div>;
}
export function showToast(msg: string) { window.dispatchEvent(new CustomEvent("stonexa-toast", { detail: msg })); }
export function Toast() {
  const [msg, setMsg] = useState("");
  const queueRef = useRef<string[]>([]);
  const timerRef = useRef<number | null>(null);
  const advance = () => {
    if (timerRef.current !== null) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    const next = queueRef.current.shift();
    setMsg(next ?? "");
    if (next) timerRef.current = window.setTimeout(advance, 3000);
  };
  useEffect(() => {
    const on = (e: Event) => { queueRef.current.push((e as CustomEvent<string>).detail); if (timerRef.current === null) advance(); };
    window.addEventListener("stonexa-toast", on);
    return () => { window.removeEventListener("stonexa-toast", on); if (timerRef.current !== null) window.clearTimeout(timerRef.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!msg) return null;
  return <div className="toast" role="status"><span>{msg}</span><button type="button" className="toast-close" aria-label="Dismiss" onClick={advance}>×</button></div>;
}
