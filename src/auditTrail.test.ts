import { describe, expect, it } from "vitest";
import { appendAuditEntry, verifyAuditChain, type AuditEntryLike } from "./auditTrail";

const at = (n: number) => `2026-12-29T10:0${n}:00.000Z`;

function build3(): AuditEntryLike[] {
  const list: AuditEntryLike[] = [];
  list.push(appendAuditEntry(list, "P-1", "created", at(0)));
  list.push(appendAuditEntry(list, "P-1", "payment recorded", at(1)));
  list.push(appendAuditEntry(list, "P-2", "inwarded", at(2)));
  return list;
}

describe("auditTrail hash chain", () => {
  it("chains appended entries and verifies", () => {
    const list = build3();
    expect(list[1].prevHash).toBe(list[0].hash);
    expect(list[2].prevHash).toBe(list[1].hash);
    expect(verifyAuditChain(list)).toEqual({ ok: true, checked: 3, brokenAt: null });
  });

  it("detects a tampered action", () => {
    const list = build3();
    (list[1] as { action: string }).action = "deleted";
    const result = verifyAuditChain(list);
    expect(result.ok).toBe(false);
    expect(result.brokenAt).toBe(1);
  });

  it("detects a deleted middle entry", () => {
    const list = build3();
    list.splice(1, 1);
    const result = verifyAuditChain(list);
    expect(result.ok).toBe(false);
    expect(result.brokenAt).toBe(1);
  });

  it("tolerates legacy unhashed entries and empty list", () => {
    const list: AuditEntryLike[] = [{ entity: "P-0", action: "created", at: at(0) }];
    list.push(appendAuditEntry(list, "P-1", "updated", at(1)));
    expect(verifyAuditChain(list)).toEqual({ ok: true, checked: 1, brokenAt: null });
    expect(verifyAuditChain([])).toEqual({ ok: true, checked: 0, brokenAt: null });
  });
});
