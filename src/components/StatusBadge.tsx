/** One colour rule for every status in the app. */
export default function StatusBadge({ value }: { value: string }) {
  const tone = /received|available|approved|passed|completed|paid|dispatched/i.test(value) ? "is-positive"
    : /pending|transit|reserved|progress|rework/i.test(value) ? "is-progress"
    : /reject|cancel|overdue|failed/i.test(value) ? "is-negative" : "";
  return <span className={`module-status-pill ${tone}`}>{value}</span>;
}
