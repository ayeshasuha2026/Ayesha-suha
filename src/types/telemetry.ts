export type RiskLevel = 'Normal' | 'Warning' | 'Critical';

export type PumpStatus = 'RUNNING' | 'STANDBY' | 'TRIPPED';

export type ScenarioId =
  | 'normal'
  | 'wet_soil'
  | 'abnormal_voltage'
  | 'electrical_leakage'
  | 'emergency_shutdown';

export type WorkspaceTab = 'overview' | 'twin' | 'analytics' | 'alerts';

export type CameraPresetId = 'overview' | 'pump' | 'panel' | 'grounding';

export type AssetFocusId = 'pump' | 'panel' | 'grounding' | 'water' | null;

export interface SensorReading {
  timestamp: number;
  leakageCurrentMa: number; // 0 - 120 mA
  voltageV: number;         // 140 - 290 V
  soilMoisturePct: number;  // 10 - 100 %
  loadCurrentA: number;     // 0 - 18 A
  motorTempC: number;       // 25 - 110 °C
  earthResistanceOhm: number; // Calculated from soil moisture & grounding state
}

export interface RiskFactorBreakdown {
  leakageContribution: number;          // 0 - 100 weight
  soilConductivityContribution: number; // 0 - 100 weight
  voltageStressContribution: number;    // 0 - 100 weight
  thermalLoadContribution: number;      // 0 - 100 weight
}

export interface RiskAssessment {
  level: RiskLevel;
  score: number; // 0 - 100
  faultCode: string;
  titleEn: string;
  titleTe: string;
  explanationEn: string;
  explanationTe: string;
  actionEn: string;
  actionTe: string;
  estimatedTouchVoltageV: number;
  stepVoltageRadiusM: number;
  shouldAutoTrip: boolean;
  breakdown: RiskFactorBreakdown;
  inferenceMs: number;
}

export interface TelemetryPoint extends SensorReading {
  riskScore: number;
  riskLevel: RiskLevel;
  pumpStatus: PumpStatus;
}

export interface FaultLogEntry {
  id: string;
  timestamp: number;
  scenario: ScenarioId;
  level: RiskLevel;
  faultCode: string;
  leakageCurrentMa: number;
  voltageV: number;
  soilMoisturePct: number;
  actionTaken: string;
  titleEn: string;
  titleTe: string;
  messageEn: string;
  messageTe: string;
}

export interface ScenarioDefinition {
  id: ScenarioId;
  label: string;
  shortLabel: string;
  description: string;
  expectedRisk: RiskLevel;
  targets: {
    leakageCurrentMa: number;
    voltageV: number;
    soilMoisturePct: number;
    loadCurrentA: number;
    motorTempC: number;
  };
  jitter: {
    leakage: number;
    voltage: number;
    moisture: number;
    current: number;
    temp: number;
  };
  forceShutdown?: boolean;
}
