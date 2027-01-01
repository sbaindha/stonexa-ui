export type MachineCostProfile = {
  powerUnitsPerHour: number;
  electricityRatePerUnit: number;
  depreciationPerHour: number;
  maintenancePerHour: number;
  consumablesPerHour: number;
};

export type MachineStageInput = { hours: number; profile: MachineCostProfile };
export type MachineStageCost = { hours: number; machineCost: number; electricityUnits: number; electricityCost: number; totalCost: number };
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Machine-only cost excludes electricity and labour. */
export function calculateMachineStageCost(input: MachineStageInput): MachineStageCost {
  const { hours, profile } = input;
  const values = [hours, profile?.powerUnitsPerHour, profile?.electricityRatePerUnit, profile?.depreciationPerHour, profile?.maintenancePerHour, profile?.consumablesPerHour];
  if (!values.every(value => typeof value === "number" && Number.isFinite(value) && value >= 0)) {
    throw new Error("Machine hours and all hourly cost inputs must be finite non-negative numbers.");
  }
  const machineRate = profile.depreciationPerHour + profile.maintenancePerHour + profile.consumablesPerHour;
  const machineCost = money(hours * machineRate);
  const electricityUnits = money(hours * profile.powerUnitsPerHour);
  const electricityCost = money(electricityUnits * profile.electricityRatePerUnit);
  return { hours, machineCost, electricityUnits, electricityCost, totalCost: money(machineCost + electricityCost) };
}

export function calculateProductionMachineCosts(input: { cutting: MachineStageInput; polishing: MachineStageInput }) {
  const cutting = calculateMachineStageCost(input.cutting);
  const polishing = calculateMachineStageCost(input.polishing);
  return { cutting, polishing, machineCost: money(cutting.machineCost + polishing.machineCost),
    electricityUnits: money(cutting.electricityUnits + polishing.electricityUnits),
    electricityCost: money(cutting.electricityCost + polishing.electricityCost),
    totalMachineAndElectricityCost: money(cutting.totalCost + polishing.totalCost) };
}

/** Only active, correctly configured machines for the requested production stage are selectable. */
export function availableMachinesForStage<T extends { category?: string; status?: string; code?: string }>(
  rows: readonly T[],
  stage: "Block Cutting" | "Polishing",
): T[] {
  return rows.filter(row =>
    row &&
    row.category === stage &&
    row.status !== "Inactive" &&
    row.status !== "Maintenance" &&
    typeof row.code === "string" &&
    row.code.trim() !== "",
  );
}
