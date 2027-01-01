import { describe, expect, it } from "vitest";
import { calculateMachineStageCost, calculateProductionMachineCosts, type MachineCostProfile } from "./productionMachineCost";

const cutting: MachineCostProfile = { powerUnitsPerHour: 30, electricityRatePerUnit: 8, depreciationPerHour: 200, maintenancePerHour: 50, consumablesPerHour: 100 };
const polishing: MachineCostProfile = { powerUnitsPerHour: 18, electricityRatePerUnit: 8, depreciationPerHour: 120, maintenancePerHour: 30, consumablesPerHour: 80 };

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