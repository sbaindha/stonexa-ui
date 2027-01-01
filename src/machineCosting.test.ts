import { describe, expect, it } from "vitest";
import { calculateMachineCost, calculateProductionMachineCosts, type MachineCostConfig } from "./machineCosting";

const cutting: MachineCostConfig = {
  code: "CUT-01", name: "Block Cutter 01", category: "Cutting",
  powerUnitsPerHour: 18, electricityRatePerUnit: 8, depreciationPerHour: 120,
  maintenancePerHour: 35, consumablesPerHour: 75, labourIncluded: false,
};
const polishing: MachineCostConfig = {
  code: "POL-01", name: "Polishing Line 01", category: "Polishing",
  powerUnitsPerHour: 12, electricityRatePerUnit: 8, depreciationPerHour: 90,
  maintenancePerHour: 25, consumablesPerHour: 110, labourIncluded: false,
};

describe("separate cutting and polishing machine costing", () => {
  it("calculates power, electricity and machine-only costs for one stage", () => {
    expect(calculateMachineCost(cutting, 2)).toEqual({
      runningHours: 2, powerUnits: 36, electricity: 288,
      depreciation: 240, maintenance: 70, consumables: 150, machineCost: 460,
    });
  });
  it("keeps cutting and polishing totals separate and sums them without labour double count", () => {
    const result = calculateProductionMachineCosts({ config: cutting, hours: 2 }, { config: polishing, hours: 3 });
    expect(result.cutting.machineCost).toBe(460);
    expect(result.polishing.machineCost).toBe(675);
    expect(result.totalMachineCost).toBe(1135);
    expect(result.totalPowerUnits).toBe(72);
    expect(result.totalElectricity).toBe(576);
  });
  it("rejects swapped stage machine selections", () => {
    expect(() => calculateProductionMachineCosts({ config: polishing, hours: 1 }, { config: cutting, hours: 1 })).toThrow(/separate Polishing machine/);
  });
  it("rejects negative or invalid hours and rates", () => {
    expect(() => calculateMachineCost(cutting, -1)).toThrow(/non-negative/);
    expect(() => calculateMachineCost({ ...cutting, maintenancePerHour: Number.NaN }, 1)).toThrow(/non-negative/);
  });
});
