import { useState, type ReactNode } from "react";

export type Column = { key: string; label: string; align?: "left" | "center" | "right"; numeric?: boolean };

type Props<T> = {
  columns: Column[];
  rows: T[];
  rowKey: (row: T) => string | number;
  cell: (row: T, column: number) => ReactNode;
  actions?: (row: T) => ReactNode;
  actionsLabel?: string;
  empty: ReactNode;
  sortColumn?: number | null;
  sortDirection?: number;
  onSort?: (column: number) => void;
  sortTitle?: string;
  /** Wider tables show these many columns (plus status) until expanded. */
  compact?: number;
  moreLabel?: string;
  lessLabel?: string;
  /** Optional aligned summary cells, indexed by the original column position. */
  footerCells?: ReactNode[];
  footerLabel?: string;
};

/** Shared table: sortable headers, column toggle for wide data, card layout on phones. */
export default function DataTable<T>({ columns, rows, rowKey, cell, actions, actionsLabel = "Actions", empty, sortColumn, sortDirection, onSort, sortTitle, compact = 5, moreLabel = "Show all columns", lessLabel = "Show fewer columns", footerCells, footerLabel = "Total" }: Props<T>) {
  const [all, setAll] = useState(false);
  const wide = columns.length > compact + 1;
  const shown = columns.map((c, i) => ({ ...c, i })).filter(c => all || !wide || c.i < compact || c.key === "STATUS" || c.key === "RESULT" || footerCells?.[c.i] != null && c.i > 0);
  const hasFooter = Boolean(footerCells && footerCells.length);

  return (
    <>
      {wide && <button type="button" className="text-link dt-toggle" aria-pressed={all} onClick={() => setAll(!all)}>{all ? lessLabel : `${moreLabel} (${columns.length})`}</button>}
      <div className="module-table-wrap">
        <table className="module-table dt">
          <thead><tr>
            {shown.map(c => <th key={c.key} scope="col" className={c.numeric || c.align === "right" ? "dt-numeric" : c.align === "center" ? "dt-center" : undefined} aria-sort={onSort && sortColumn === c.i ? (sortDirection === 1 ? "ascending" : "descending") : undefined}>
              {onSort
                ? <button type="button" className="table-sort-button" title={sortTitle ? `${sortTitle}: ${c.label}` : `Sort by ${c.label}`} aria-label={sortTitle ? `${sortTitle}: ${c.label}` : `Sort by ${c.label}`} onClick={() => onSort(c.i)}>{c.label}{sortColumn === c.i ? (sortDirection === 1 ? " ▲" : " ▼") : ""}</button>
                : <span className="table-heading-label">{c.label}</span>}
            </th>)}
            {actions && <th scope="col">{actionsLabel}</th>}
          </tr></thead>
          <tbody>
            {rows.map(row => <tr key={rowKey(row)}>
              {shown.map(c => <td key={c.key} data-label={c.label} className={c.numeric || c.align === "right" ? "dt-numeric" : c.align === "center" ? "dt-center" : undefined}>{cell(row, c.i)}</td>)}
              {actions && <td data-label={actionsLabel}>{actions(row)}</td>}
            </tr>)}
            {rows.length === 0 && <tr><td colSpan={shown.length + (actions ? 1 : 0)} className="module-no-results">{empty}</td></tr>}
          </tbody>
          {hasFooter && rows.length > 0 && <tfoot><tr>
            {shown.map((c, index) => <td key={c.key} data-label={c.label} className={c.numeric || c.align === "right" ? "dt-numeric" : c.align === "center" ? "dt-center" : undefined}>
              {footerCells?.[c.i] ?? (index === 0 ? footerLabel : null)}
            </td>)}
            {actions && <td aria-hidden="true" />}
          </tr></tfoot>}
        </table>
      </div>
    </>
  );
}
