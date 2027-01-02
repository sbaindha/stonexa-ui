import { describe, expect, it } from "vitest";
import { buildCsv, csvCell } from "./csvExport";

describe("safe CSV export", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('ABC, "Stone"')).toBe('"ABC, ""Stone"""');
    expect(csvCell("line 1\nline 2")).toBe('"line 1\nline 2"');
  });
  it.each(["=1+1", "+SUM(A1:A2)", "-cmd|'/C calc'!A0", "@SUM(1,2)"])(
    "neutralizes spreadsheet formula text: %s",
    value => expect(csvCell(value).startsWith('"\'')).toBe(true),
  );
  it("does not rewrite numeric values and emits CRLF-separated rows", () => {
    expect(csvCell(-125)).toBe('"-125"');
    expect(buildCsv([["Name", "Amount"], ["ABC", 125]])).toBe('"Name","Amount"\r\n"ABC","125"');
  });
});
