import { useState, type ReactNode } from "react";

export type Column = { key: string; label: string };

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
};

/** Shared table: sortable headers, column toggle for wide data, card layout on phones. */
export default function DataTable<T>({ columns, rows, rowKey, cell, actions, actionsLabel = "Actions", empty, sortColumn, sortDirection, onSort, sortTitle, compact = 5, moreLabel = "Show all columns", lessLabel = "Show fewer columns" }: Props<T>) {
  const [all, setAll] = useState(false);
  const wide = columns.length > compact + 1;
  const shown = columns.map((c, i) => ({ ...c, i })).filter(c => all || !wide || c.i < compact || c.key === "STATUS" || c.key === "RESULT");
  return (
    <>
      {wide && <button type="button" className="text-link dt-toggle" aria-pressed={all} onClick={() => setAll(!all)}>{all ? lessLabel : `${moreLabel} (${columns.length})`}</button>}
      <div className="module-table-wrap">
        <table className="module-table dt">
          <thead><tr>
            {shown.map(c => <th key={c.key} scope="col" aria-sort={onSort && sortColumn === c.i ? (sortDirection === 1 ? "ascending" : "descending") : undefined}>
              {onSort
                ? <button type="button" className="table-sort-button" title={sortTitle ? `${sortTitle}: ${c.label}` : `Sort by ${c.label}`} aria-label={sortTitle ? `${sortTitle}: ${c.label}` : `Sort by ${c.label}`} onClick={() => onSort(c.i)}>{c.label}{sortColumn === c.i ? (sortDirection === 1 ? " ▲" : " ▼") : ""}</button>
                : <span className="table-heading-label">{c.label}</span>}
            </th>)}
            {actions && <th scope="col">{actionsLabel}</th>}
          </tr></thead>
          <tbody>
            {rows.map(row => <tr key={rowKey(row)}>
              {shown.map(c => <td key={c.key} data-label={c.label}>{cell(row, c.i)}</td>)}
              {actions && <td data-label={actionsLabel}>{actions(row)}</td>}
            </tr>)}
            {rows.length === 0 && <tr><td colSpan={shown.length + (actions ? 1 : 0)} className="module-no-results">{empty}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
