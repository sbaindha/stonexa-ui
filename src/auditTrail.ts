// Append-only audit entries with a hash chain (tamper-evident).
// shortcut: FNV-1a 32-bit chain kept in browser localStorage — detects casual edits/deletions, but anyone with storage access can rewrite the whole chain. Upgrade path: server-side append-only store with SHA-256 + trusted timestamps.
export type AuditEntry = { entity: string; action: string; at: string; prevHash: string; hash: string };
export type AuditEntryLike = { entity: string; action: string; at: string; prevHash?: unknown; hash?: unknown };

const GENESIS = "00000000";

function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function auditHash(prevHash: string, entity: string, action: string, at: string): string {
  return fnv1a(`${prevHash}|${entity}|${action}|${at}`);
}

export function appendAuditEntry(list: AuditEntryLike[], entity: string, action: string, at: string): AuditEntry {
  const prev = [...list].reverse().find(e => typeof e.hash === "string" && e.hash !== "");
  const prevHash = prev && typeof prev.hash === "string" ? prev.hash : GENESIS;
  return { entity, action, at, prevHash, hash: auditHash(prevHash, entity, action, at) };
}

export function verifyAuditChain(list: AuditEntryLike[]): { ok: boolean; checked: number; brokenAt: number | null } {
  let expectedPrev = GENESIS;
  let checked = 0;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (typeof e.hash !== "string" || e.hash === "") continue; // legacy entries predate chaining
    checked++;
    if (e.prevHash !== expectedPrev || auditHash(expectedPrev, e.entity, e.action, e.at) !== e.hash) {
      return { ok: false, checked, brokenAt: i };
    }
    expectedPrev = e.hash;
  }
  return { ok: true, checked, brokenAt: null };
}
