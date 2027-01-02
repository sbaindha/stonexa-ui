import { describe, expect, it } from "vitest";
import { findCurrentPendingApproval, type ApprovalSnapshot } from "./approvalIntegrity";

const selected: ApprovalSnapshot = {
  id: "APR-1",
  type: "Payment approval",
  entity: "PV-1001",
  detail: "PAYMENT_VOUCHER:{\"sourceId\":\"PV-1001\"}",
  status: "Pending",
};

describe("payment approval freshness", () => {
  it("accepts the unchanged pending approval", () => {
    expect(findCurrentPendingApproval([selected], selected)).toEqual(selected);
  });

  it("rejects an approval already processed in another tab", () => {
    expect(findCurrentPendingApproval([{ ...selected, status: "Rejected" }], selected)).toBeNull();
    expect(findCurrentPendingApproval([{ ...selected, status: "Approved" }], selected)).toBeNull();
  });

  it("rejects missing or changed approval payloads", () => {
    expect(findCurrentPendingApproval([], selected)).toBeNull();
    expect(findCurrentPendingApproval([{ ...selected, detail: "changed payload" }], selected)).toBeNull();
  });
});
