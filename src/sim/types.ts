// Shapes the simulation works with. Every number is a whole number:
// power in kW, stored energy in kW x ticks, frequency in mHz, shares in permille.

export type Country = 'nl' | 'it' | 'fr';

export interface GridRules {
  ticksPerSecond: number;
  nominalMilliHz: number;
  restartMilliHz: number;
  restoreAboveMilliHz: number;
  shedBelowMilliHz: number;
  blackoutBelowMilliHz: number;
  shedEveryTicks: number;
  restoreEveryTicks: number;
  restartTicks: number;
  noSupplyFallMilliHzPerTick: number;
  shortageMilliHzPerTick: number;
  shortageMinLoadKw: number;
  recoveryPermillePerTick: number;
  batteryRejoinPermille: number;
  batteryRestoreLoadsPermille: number;
  pipelineLostFuelPermille: number;
  sunPermille: { day: number; dusk: number; night: number };
}

export interface BuildingType {
  name: string;
  /** Output that never changes. */
  steadyKw?: number;
  /** Output at full sun, per country. */
  solarKw?: Record<Country, number>;
  /** Output at full fuel flow from the outpost. */
  fuelKw?: number;
  /** Priority 0 is never switched off. The highest number is switched off first. */
  load?: { kw: number; priority: number };
  battery?: { dischargeKw: number; chargeKw: number; capacityKwTicks: number; startKwTicks: number };
  /** Stands outside the base and feeds the Gas Plant instead of joining the grid. */
  offGrid?: 'well' | 'pipeline';
}

export interface BaseLayout {
  country: Country;
  buildings: { id: string; type: string }[];
  cables: [string, string][];
}

export interface Rules {
  grid: GridRules;
  buildings: Record<string, BuildingType>;
}
