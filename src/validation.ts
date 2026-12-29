// Shared field-validation primitives — one rule, one place. Pure functions, no UI copy.

export function isBlank(v: string): boolean {
  return v.trim() === "";
}

/** Blank or non-numeric input becomes NaN (never 0), so checks fail safely. */
export function toFiniteNumber(v: string | number): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  const t = v.trim();
  if (t === "") return NaN;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

export function isFiniteNumber(v: string | number): boolean {
  return !Number.isNaN(toFiniteNumber(v));
}

export function isPositiveNumber(v: string | number): boolean {
  return toFiniteNumber(v) > 0;
}

export function isNonNegativeNumber(v: string | number): boolean {
  return toFiniteNumber(v) >= 0;
}

/** Inclusive range check. */
export function isNumberInRange(v: string | number, min: number, max: number): boolean {
  const n = toFiniteNumber(v);
  return n >= min && n <= max;
}

export function isNumberBelow(v: string | number, max: number): boolean {
  return toFiniteNumber(v) < max;
}

export function isTenDigitMobile(v: string): boolean {
  const d = v.trim();
  return /^[6-9]\d{9}$/.test(d) && !/^(\d)\1{9}$/.test(d);
}

/** "₹4,80,000" / "₹ 1,000" -> 480000 / 1000 (NaN when not numeric). */
export function parseMoneyValue(v: string): number {
  return toFiniteNumber(v.replace(/[₹,\s]/g, ""));
}

export function isValidMoney(v: string): boolean {
  if (v.replace(/[₹,\s]/g, "") === "") return false;
  const n = parseMoneyValue(v);
  return n >= 0;
}

/** Accepts display dates like "27 Dec 2026" as well as ISO strings. */
export function isParseableDate(v: string): boolean {
  return Number.isFinite(Date.parse(v));
}

/** Local calendar date as yyyy-mm-dd (same logic the purchase form used). */
export function todayISO(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function isFutureDate(v: string): boolean {
  return v > todayISO();
}

/** Case-insensitive duplicate check over trimmed values. */
export function hasDuplicateValue(value: string, existing: string[]): boolean {
  const target = value.trim().toLowerCase();
  return existing.some(item => item.trim().toLowerCase() === target);
}

export function isPincode(v: string): boolean {
  return /^\d{6}$/.test(v.trim());
}

export function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

/** Format-only check (state + PAN pattern + entity + Z + check char); no checksum. */
export function isValidGSTIN(v: string): boolean {
  return /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.trim().toUpperCase());
}

export function isValidPAN(v: string): boolean {
  return /^[A-Z]{5}\d{4}[A-Z]$/.test(v.trim().toUpperCase());
}

/** "RJ08 TX 4412" / "RJ-08-TX-4412" -> true (spaces/hyphens ignored). */
export function isValidVehicleNo(v: string): boolean {
  return /^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{3,4}$/.test(v.replace(/[\s-]/g, "").toUpperCase());
}

export function isPercent(v: string | number): boolean {
  return isNumberInRange(v, 0, 100);
}

/** yyyy-mm-dd string compare; either side blank counts as valid (open-ended). */
export function isDateRangeValid(from: string, to: string): boolean {
  return !from || !to || from <= to;
}

export function isValidIFSC(v: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.trim().toUpperCase());
}

export function isValidBankAccount(v: string): boolean {
  return /^\d{9,18}$/.test(v.replace(/\s/g, ""));
}

export function isValidUpiId(v: string): boolean {
  return /^[\w.\-]{2,}@[a-zA-Z]{2,}\w*$/.test(v.trim());
}

export function withinMaxLength(v: string, max: number): boolean {
  return v.trim().length <= max;
}

export function flagInvalid(el: HTMLElement | null | undefined): void { if (!el) return; el.classList.add("field-invalid"); el.setAttribute("aria-invalid", "true"); el.style.setProperty("border-color", "#dc2626", "important"); el.style.setProperty("box-shadow", "0 0 0 3px rgba(220,38,38,.15)", "important"); el.focus(); }

export function fieldByLabel(scope: ParentNode, ...needles: string[]): HTMLElement | null { const n = needles.map(x => x.toLowerCase()); for (const label of Array.from(scope.querySelectorAll("label"))) { const t = label.textContent?.toLowerCase() ?? ""; if (n.some(x => t.includes(x))) return label.querySelector("input,textarea,select") as HTMLElement | null; } return null; }

export function firstField(scope: ParentNode): HTMLElement | null { return scope.querySelector("input,textarea,select") as HTMLElement | null; }

export function fieldAt(scope: ParentNode, idx: number): HTMLElement | null { return (scope.querySelectorAll("input,textarea,select")[idx] ?? null) as HTMLElement | null; }
