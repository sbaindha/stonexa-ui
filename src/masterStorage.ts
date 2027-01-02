export type MasterRecordLike = { id: unknown };

export function parseMasterRecords<T extends MasterRecordLike, K extends string>(
  raw: string | null,
  seeds: Record<K, T[]>,
): { records: Record<K, T[]>; corrupt: boolean } {
  const fallback = () => Object.fromEntries(
    Object.entries(seeds).map(([key, rows]) => [key, [...(rows as T[])]]),
  ) as Record<K, T[]>;
  if (raw === null) return { records: fallback(), corrupt: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { records: fallback(), corrupt: true };
    }
    const source = parsed as Partial<Record<K, unknown>>;
    const restored = fallback();
    for (const key of Object.keys(seeds) as K[]) {
      const value = source[key];
      if (value === undefined) continue;
      if (!Array.isArray(value) || !value.every(row => !!row && typeof row === "object" && "id" in row)) {
        return { records: fallback(), corrupt: true };
      }
      restored[key] = value as T[];
    }
    return { records: restored, corrupt: false };
  } catch {
    return { records: fallback(), corrupt: true };
  }
}
