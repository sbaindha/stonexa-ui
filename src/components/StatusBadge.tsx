/** One quiet, consistent status treatment across all Stonexa workspaces. */
export default function StatusBadge({ value }: { value: string }) {
  const normalized = value.trim().toLocaleLowerCase();
  const tone = /not received|reject|cancel|overdue|failed|mismatch|unbalanced|blocked|error|expired/.test(normalized) ? "is-negative"
    : /received|inwarded|available|approved|passed|completed|paid|dispatched|matched|active|posted/.test(normalized) ? "is-positive"
    : /pending|transit|reserved|progress|rework|draft|partial|waiting|hold/.test(normalized) ? "is-progress" : "";
  return <span className={`module-status-pill ${tone}`} role="status">{value}</span>;
}
