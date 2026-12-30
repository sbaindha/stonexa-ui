/** Shared display formatters. */
export const money = (value: number) =>
  `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** ISO date (yyyy-mm-dd) -> "30 Dec 2026"; invalid input returned unchanged. */
export function formatDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const date = new Date(`${iso}T00:00:00`);
  const [year, month, day] = iso.split("-").map(Number);
  const valid = !Number.isNaN(date.getTime()) && date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return valid ? date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : iso;
}
