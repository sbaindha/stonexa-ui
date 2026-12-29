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
