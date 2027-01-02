import { describe, expect, it } from "vitest";
import { parseMasterRecords } from "./masterStorage";

type Row = { id: number; name: string };
const seeds = { granite: [{ id: 1, name: "Seed Granite" }], parties: [{ id: 1, name: "Seed Party" }] };

describe("master record storage parsing", () => {
  it("uses seed records when no saved payload exists", () => {
    const result = parseMasterRecords<Row, "granite" | "parties">(null, seeds);
    expect(result.corrupt).toBe(false);
    expect(result.records.granite).toEqual(seeds.granite);
  });

  it("preserves intentionally empty master lists", () => {
    const result = parseMasterRecords<Row, "granite" | "parties">(
      JSON.stringify({ granite: [], parties: [{ id: 9, name: "Saved Party" }] }),
      seeds,
    );
    expect(result.corrupt).toBe(false);
    expect(result.records.granite).toEqual([]);
    expect(result.records.parties).toEqual([{ id: 9, name: "Saved Party" }]);
  });

  it("marks malformed JSON as corrupt without using it as records", () => {
    const result = parseMasterRecords<Row, "granite" | "parties">("{not-json", seeds);
    expect(result.corrupt).toBe(true);
    expect(result.records.granite).toEqual(seeds.granite);
  });

  it("marks malformed master lists as corrupt instead of dropping bad rows", () => {
    const result = parseMasterRecords<Row, "granite" | "parties">(
      JSON.stringify({ granite: [{ name: "Missing ID" }] }),
      seeds,
    );
    expect(result.corrupt).toBe(true);
    expect(result.records.granite).toEqual(seeds.granite);
  });

  it("rejects a non-object payload", () => {
    const result = parseMasterRecords<Row, "granite" | "parties">("[]", seeds);
    expect(result.corrupt).toBe(true);
  });
});
