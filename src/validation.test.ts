import { describe, expect, it } from "vitest";
import {
  isPercent,
  isPincode,
  isTenDigitMobile,
  isValidEmail,
  isValidGSTIN,
  isValidMoney,
  isValidVehicleNo,
  parseMoneyValue,
} from "./validation";
import { sanitizeText } from "./security";

describe("isTenDigitMobile", () => {
  it("accepts any 6-9 series 10-digit Indian mobile", () => {
    expect(isTenDigitMobile("9876543210")).toBe(true);
    expect(isTenDigitMobile("8765432109")).toBe(true);
    expect(isTenDigitMobile("7654321098")).toBe(true);
    expect(isTenDigitMobile("6543210987")).toBe(true);
    expect(isTenDigitMobile(" 9876543210 ")).toBe(true);
  });

  it("rejects zero-start, low-series, repeated-digit and wrong-length numbers", () => {
    expect(isTenDigitMobile("0000000000")).toBe(false);
    expect(isTenDigitMobile("1234567890")).toBe(false);
    expect(isTenDigitMobile("9999999999")).toBe(false);
    expect(isTenDigitMobile("6666666666")).toBe(false);
    expect(isTenDigitMobile("987654321")).toBe(false);
    expect(isTenDigitMobile("")).toBe(false);
  });
});

describe("isValidGSTIN", () => {
  it("accepts well-formed GSTINs regardless of case", () => {
    expect(isValidGSTIN("08ABCDE1234F1Z5")).toBe(true);
    expect(isValidGSTIN("08abcde1234f1z5")).toBe(true);
  });

  it("rejects malformed values", () => {
    expect(isValidGSTIN("123")).toBe(false);
    expect(isValidGSTIN("")).toBe(false);
    expect(isValidGSTIN("08ABCDE1234F1Z55")).toBe(false);
  });
});

describe("isValidVehicleNo", () => {
  it("accepts standard Indian plates with or without spaces", () => {
    expect(isValidVehicleNo("RJ08TX4412")).toBe(true);
    expect(isValidVehicleNo("RJ08 TX 4412")).toBe(true);
    expect(isValidVehicleNo("rj-08-tx-4412")).toBe(true);
  });

  it("rejects short or blank values", () => {
    expect(isValidVehicleNo("123")).toBe(false);
    expect(isValidVehicleNo("")).toBe(false);
  });
});

describe("money helpers", () => {
  it("parseMoneyValue strips rupee sign, commas and spaces", () => {
    expect(parseMoneyValue("₹1,000")).toBe(1000);
    expect(parseMoneyValue("₹ 2,45,000")).toBe(245000);
  });

  it("isValidMoney accepts zero and positive amounts only", () => {
    expect(isValidMoney("₹1,000")).toBe(true);
    expect(isValidMoney("0")).toBe(true);
    expect(isValidMoney("-5")).toBe(false);
    expect(isValidMoney("")).toBe(false);
    expect(isValidMoney("—")).toBe(false);
    expect(isValidMoney("abc")).toBe(false);
  });
});

describe("isPercent", () => {
  it("accepts 0-100 inclusive and rejects outside", () => {
    expect(isPercent(0)).toBe(true);
    expect(isPercent(100)).toBe(true);
    expect(isPercent("80")).toBe(true);
    expect(isPercent(100.01)).toBe(false);
    expect(isPercent(-1)).toBe(false);
    expect(isPercent("101")).toBe(false);
  });
});

describe("isPincode", () => {
  it("accepts exactly 6 digits", () => {
    expect(isPincode("302001")).toBe(true);
    expect(isPincode("30201")).toBe(false);
    expect(isPincode("3020011")).toBe(false);
    expect(isPincode("ABCDEF")).toBe(false);
  });
});

describe("isValidEmail", () => {
  it("accepts simple valid emails and rejects malformed ones", () => {
    expect(isValidEmail("a@b.co")).toBe(true);
    expect(isValidEmail("x.y@stonexa.in")).toBe(true);
    expect(isValidEmail("a@b")).toBe(false);
    expect(isValidEmail("a b@c.in")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });
});

describe("sanitizeText", () => {
  it("strips angle brackets and control chars, then trims", () => {
    expect(sanitizeText("<b>Test</b>")).toBe("bTest/b");
    expect(sanitizeText("  hi there ")).toBe("hi there");
    expect(sanitizeText("Shree Granite Suppliers")).toBe("Shree Granite Suppliers");
  });
});
