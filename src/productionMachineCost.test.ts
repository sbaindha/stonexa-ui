import { describe, expect, it } from "vitest";
import { availableMachinesForStage, calculateMachineStageCost, calculateProductionMachineCosts, type MachineCostProfile } from "./productionMachineCost";

const cutting: MachineCostProfile = { powerUnitsPerHour: 30, electricityRatePerUnit: 8, depreciationPerHour: 200, maintenancePerHour: 50, consumablesPerHour: 100 };
const polishing: MachineCostProfile = { powerUnitsPerHour: 18, electricityRatePerUnit: 8, depreciationPerHour: 120, maintenancePerHour: 30, consumablesPerHour: 80 };

describe("production machine availability", () => {
  const rows = [
    { code: "CUT-1", category: "Block Cutting", status: "Active" },
    { code: "CUT-2", category: "Block Cutting", status: "Inactive" },
    { code: "POL-1", category: "Polishing", status: "Active" },
    { code: "CUT-3", category: "Block Cutting", status: "Maintenance" },
    { code: "CUT-4", category: "Block Cutting" },
    { code: "CUT-5", category: "Block Cutting", status: "Unknown" },
    { code: "", category: "Block Cutting", status: "Active" },
  ];
  it("returns only active coded machines for the requested stage", () => {
    expect(availableMachinesForStage(rows, "Block Cutting").map(row => row.code)).toEqual(["CUT-1"]);
    expect(availableMachinesForStage(rows, "Polishing").map(row => row.code)).toEqual(["POL-1"]);
    expect(availableMachinesForStage(rows, "Block Cutting").map(row => row.code)).not.toContain("CUT-4");
    expect(availableMachinesForStage(rows, "Block Cutting").map(row => row.code)).not.toContain("CUT-5");
  });
  it("does not silently substitute demo machines when every configured machine is unavailable", () => {
    expect(availableMachinesForStage(rows.filter(row => row.category === "Block Cutting" && row.status !== "Active"), "Block Cutting")).toEqual([]);
  });
});

describe("production machine hourly costing", () => {
  it("separates machine-only cost from electricity", () => {
    expect(calculateMachineStageCost({ hours: 2, profile: cutting })).toEqual({ hours: 2, machineCost: 700, electricityUnits: 60, electricityCost: 480, totalCost: 1180 });
  });
  it("calculates cutting and polishing machines independently", () => {
    expect(calculateProductionMachineCosts({ cutting: { hours: 2, profile: cutting }, polishing: { hours: 3, profile: polishing } })).toEqual({
      cutting: { hours: 2, machineCost: 700, electricityUnits: 60, electricityCost: 480, totalCost: 1180 },
      polishing: { hours: 3, machineCost: 690, electricityUnits: 54, electricityCost: 432, totalCost: 1122 },
      machineCost: 1390, electricityUnits: 114, electricityCost: 912, totalMachineAndElectricityCost: 2302 });
  });
  it("returns zero cost for zero running hours", () => {
    expect(calculateMachineStageCost({ hours: 0, profile: cutting })).toEqual({ hours: 0, machineCost: 0, electricityUnits: 0, electricityCost: 0, totalCost: 0 });
  });
  it("rejects negative, NaN and infinite cost inputs", () => {
    expect(() => calculateMachineStageCost({ hours: -1, profile: cutting })).toThrow(/non-negative/);
    expect(() => calculateMachineStageCost({ hours: 1, profile: { ...cutting, powerUnitsPerHour: Number.NaN } })).toThrow(/non-negative/);
    expect(() => calculateMachineStageCost({ hours: 1, profile: { ...cutting, maintenancePerHour: Number.POSITIVE_INFINITY } })).toThrow(/non-negative/);
  });
});