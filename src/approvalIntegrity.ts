export type ApprovalSnapshot = {
  id: string;
  type: string;
  entity: string;
  detail: string;
  status: string;
};

/** Reject stale approval cards before any linked accounting transaction is posted. */
export function findCurrentPendingApproval<T extends ApprovalSnapshot>(
  rows: T[],
  selected: ApprovalSnapshot,
): T | null {
  const current = rows.find(row => row.id === selected.id);
  if (!current || current.status !== "Pending") return null;
  if (current.type !== selected.type || current.entity !== selected.entity || current.detail !== selected.detail) return null;
  return current;
}
