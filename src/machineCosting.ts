export type MachineCostConfig = {
  code: string;
  name: string;
  category: "Cutting" | "Polishing";
  powerUnitsPerHour: number;
  electricityRatePerUnit: number;
  depreciationPerHour: number;
  maintenancePerHour: number;
  consumablesPerHour: number;
  labourIncluded: boolean;
};

export type MachineCostResult = {
  runningHours: number;
  powerUnits: number;
  electricity: number;
  depreciation: number;
  maintenance: number;
  consumables: number;
  machineCost: number;
};

/** Calculates a machine-stage cost without silently including separately captured labour. */
export function calculateMachineCost(config: MachineCostConfig, runningHours: number): MachineCostResult {
  const values = [runningHours, config.powerUnitsPerHour, config.electricityRatePerUnit, config.depreciationPerHour, config.maintenancePerHour, config.consumablesPerHour];
  if (values.some(value => !Number.isFinite(value) || value < 0)) {
    throw new Error("Machine hours and machine cost rates must be valid non-negative numbers.");
  }
  const powerUnits = runningHours * config.powerUnitsPerHour;
  const electricity = powerUnits * config.electricityRatePerUnit;
  const depreciation = runningHours * config.depreciationPerHour;
  const maintenance = runningHours * config.maintenancePerHour;
  const consumables = runningHours * config.consumablesPerHour;
  const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  return {
    runningHours: round(runningHours),
    powerUnits: round(powerUnits),
    electricity: round(electricity),
    depreciation: round(depreciation),
    maintenance: round(maintenance),
    consumables: round(consumables),
    machineCost: round(depreciation + maintenance + consumables),
  };
}

/** Separates stage totals so cutting and polishing rates can never be mixed. */
export function calculateProductionMachineCosts(
  cutting: { config: MachineCostConfig; hours: number },
  polishing: { config: MachineCostConfig; hours: number },
) {
  if (cutting.config.category !== "Cutting" || polishing.config.category !== "Polishing") {
    throw new Error("Select a Cutting machine and a separate Polishing machine.");
  }
  const cuttingCost = calculateMachineCost(cutting.config, cutting.hours);
  const polishingCost = calculateMachineCost(polishing.config, polishing.hours);
  return {
    cutting: cuttingCost,
    polishing: polishingCost,
    totalMachineCost: Math.round((cuttingCost.machineCost + polishingCost.machineCost + Number.EPSILON) * 100) / 100,
    totalPowerUnits: Math.round((cuttingCost.powerUnits + polishingCost.powerUnits + Number.EPSILON) * 100) / 100,
    totalElectricity: Math.round((cuttingCost.electricity + polishingCost.electricity + Number.EPSILON) * 100) / 100,
  };
}
