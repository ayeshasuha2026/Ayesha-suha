import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Moon,
  Pause,
  Play,
  Power,
  RotateCcw,
  ShieldAlert,
  Sun,
  Zap,
} from 'lucide-react';
import { AlertsView } from './components/AlertsView';
import { AnalyticsView } from './components/AnalyticsView';
import { FarmScene3D } from './components/FarmScene3D';
import { RiskDiagnosisCard } from './components/RiskDiagnosisCard';
import { SensorControlPanel } from './components/SensorControlPanel';
import { TelemetryCharts } from './components/TelemetryCharts';
import { computeEarthResistance, evaluateElectricalRisk } from './engine/riskEngine';
import { SCENARIO_LIST, SCENARIOS } from './engine/scenarios';
import {
  AssetFocusId,
  CameraPresetId,
  FaultLogEntry,
  PumpStatus,
  ScenarioId,
  SensorReading,
  TelemetryPoint,
  WorkspaceTab,
} from './types/telemetry';
import { playRelayRestoreSound, playRelayTripSound } from './utils/safetyAudio';

function createInitialReading(scenarioId: ScenarioId = 'normal'): SensorReading {
  const s = SCENARIOS[scenarioId];
  return {
    timestamp: Date.now(),
    leakageCurrentMa: s.targets.leakageCurrentMa,
    voltageV: s.targets.voltageV,
    soilMoisturePct: s.targets.soilMoisturePct,
    loadCurrentA: s.targets.loadCurrentA,
    motorTempC: s.targets.motorTempC,
    earthResistanceOhm: computeEarthResistance(s.targets.soilMoisturePct),
  };
}

function seedInitialHistory(): TelemetryPoint[] {
  const now = Date.now();
  const points: TelemetryPoint[] = [];
  for (let i = 18; i >= 1; i--) {
    const leakage = Number((3.1 + Math.sin(i * 0.6) * 0.5).toFixed(1));
    const voltage = Number((231 + Math.cos(i * 0.4) * 2.1).toFixed(1));
    const moisture = Number((34 + Math.sin(i * 0.3) * 1.2).toFixed(0));
    const r: SensorReading = {
      timestamp: now - i * 1000,
      leakageCurrentMa: leakage,
      voltageV: voltage,
      soilMoisturePct: moisture,
      loadCurrentA: 6.8,
      motorTempC: 45,
      earthResistanceOhm: computeEarthResistance(moisture),
    };
    const rk = evaluateElectricalRisk(r, 30);
    points.push({
      ...r,
      riskScore: rk.score,
      riskLevel: rk.level,
      pumpStatus: 'RUNNING',
    });
  }
  return points;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [languageMode, setLanguageMode] = useState<'both' | 'en' | 'te'>('both');
  const [scenario, setScenario] = useState<ScenarioId>('normal');
  const [manualOverride, setManualOverride] = useState(false);
  const [streamActive, setStreamActive] = useState(true);
  const [autoCutoffEnabled, setAutoCutoffEnabled] = useState(true);
  const [autoCutoffThresholdMa, setAutoCutoffThresholdMa] = useState(30);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const [reading, setReading] = useState<SensorReading>(() => createInitialReading('normal'));
  const [pumpStatus, setPumpStatus] = useState<PumpStatus>('RUNNING');
  const [history, setHistory] = useState<TelemetryPoint[]>(() => seedInitialHistory());
  const [faultLogs, setFaultLogs] = useState<FaultLogEntry[]>([]);
  const [tripCount, setTripCount] = useState(0);

  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [selectedAsset, setSelectedAsset] = useState<AssetFocusId>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Evaluate AI Risk synchronously on current reading
  const risk = useMemo(
    () => evaluateElectricalRisk(reading, autoCutoffThresholdMa),
    [reading, autoCutoffThresholdMa]
  );

  // Keep refs for simulation tick interval without tearing down interval
  const simRef = useRef({
    scenario,
    manualOverride,
    streamActive,
    autoCutoffEnabled,
    autoCutoffThresholdMa,
    pumpStatus,
    soundEnabled,
    lastFaultCode: 'FL-OK-00',
  });
  simRef.current = {
    scenario,
    manualOverride,
    streamActive,
    autoCutoffEnabled,
    autoCutoffThresholdMa,
    pumpStatus,
    soundEnabled,
    lastFaultCode: simRef.current.lastFaultCode,
  };

  const appendFaultLog = useCallback(
    (entry: Omit<FaultLogEntry, 'id'>) => {
      setFaultLogs((prev) => [
        { ...entry, id: `${entry.timestamp}-${Math.random().toString(36).slice(2, 7)}` },
        ...prev.slice(0, 79),
      ]);
    },
    []
  );

  // Simulation sensor tick (every 950ms)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const cfg = simRef.current;
      if (!cfg.streamActive) return;

      const scen = SCENARIOS[cfg.scenario];

      setReading((prev) => {
        let nextLeakage = prev.leakageCurrentMa;
        let nextVoltage = prev.voltageV;
        let nextMoisture = prev.soilMoisturePct;
        let nextLoad = prev.loadCurrentA;
        let nextTemp = prev.motorTempC;

        if (!cfg.manualOverride) {
          const blend = 0.42;
          const rand = (amp: number) => (Math.random() - 0.5) * 2 * amp;

          nextLeakage = Math.max(
            0.5,
            Math.min(
              110,
              prev.leakageCurrentMa + (scen.targets.leakageCurrentMa - prev.leakageCurrentMa) * blend + rand(scen.jitter.leakage)
            )
          );
          nextVoltage = Math.max(
            140,
            Math.min(
              290,
              prev.voltageV + (scen.targets.voltageV - prev.voltageV) * blend + rand(scen.jitter.voltage)
            )
          );
          nextMoisture = Math.max(
            10,
            Math.min(
              100,
              prev.soilMoisturePct + (scen.targets.soilMoisturePct - prev.soilMoisturePct) * blend + rand(scen.jitter.moisture)
            )
          );
          const targetLoad = cfg.pumpStatus === 'TRIPPED' ? 0 : scen.targets.loadCurrentA;
          nextLoad = Math.max(
            0,
            Math.min(
              18,
              prev.loadCurrentA + (targetLoad - prev.loadCurrentA) * 0.5 + (cfg.pumpStatus === 'TRIPPED' ? 0 : rand(scen.jitter.current))
            )
          );
          const targetTemp = cfg.pumpStatus === 'TRIPPED' ? Math.max(32, prev.motorTempC - 1.5) : scen.targets.motorTempC;
          nextTemp = Math.max(
            25,
            Math.min(
              110,
              prev.motorTempC + (targetTemp - prev.motorTempC) * 0.25 + rand(scen.jitter.temp)
            )
          );
        } else {
          // Small realistic sensor noise around manual values
          const jitter = (val: number, amt: number, min: number, max: number) =>
            Math.max(min, Math.min(max, val + (Math.random() - 0.5) * amt));
          nextLeakage = jitter(prev.leakageCurrentMa, 0.4, 0, 110);
          nextVoltage = jitter(prev.voltageV, 0.8, 140, 290);
          nextLoad = cfg.pumpStatus === 'TRIPPED' ? 0 : prev.loadCurrentA;
        }

        const nextReading: SensorReading = {
          timestamp: Date.now(),
          leakageCurrentMa: Number(nextLeakage.toFixed(1)),
          voltageV: Number(nextVoltage.toFixed(1)),
          soilMoisturePct: Number(nextMoisture.toFixed(0)),
          loadCurrentA: Number(nextLoad.toFixed(1)),
          motorTempC: Number(nextTemp.toFixed(0)),
          earthResistanceOhm: computeEarthResistance(nextMoisture),
        };

        const assessed = evaluateElectricalRisk(nextReading, cfg.autoCutoffThresholdMa);

        let nextStatus: PumpStatus = cfg.pumpStatus;
        if (cfg.autoCutoffEnabled && assessed.shouldAutoTrip && cfg.pumpStatus !== 'TRIPPED') {
          nextStatus = 'TRIPPED';
          setPumpStatus('TRIPPED');
          setTripCount((c) => c + 1);
          if (cfg.soundEnabled) playRelayTripSound();
          appendFaultLog({
            timestamp: nextReading.timestamp,
            scenario: cfg.scenario,
            level: assessed.level,
            faultCode: assessed.faultCode,
            leakageCurrentMa: nextReading.leakageCurrentMa,
            voltageV: nextReading.voltageV,
            soilMoisturePct: nextReading.soilMoisturePct,
            actionTaken: 'Auto Emergency Cutoff',
            titleEn: assessed.titleEn,
            titleTe: assessed.titleTe,
            messageEn: assessed.explanationEn,
            messageTe: assessed.explanationTe,
          });
          simRef.current.lastFaultCode = assessed.faultCode;
        } else if (assessed.level !== 'Normal' && assessed.faultCode !== simRef.current.lastFaultCode) {
          appendFaultLog({
            timestamp: nextReading.timestamp,
            scenario: cfg.scenario,
            level: assessed.level,
            faultCode: assessed.faultCode,
            leakageCurrentMa: nextReading.leakageCurrentMa,
            voltageV: nextReading.voltageV,
            soilMoisturePct: nextReading.soilMoisturePct,
            actionTaken: nextStatus === 'TRIPPED' ? 'Isolated (Relay Open)' : 'Farmer Alert Dispatched',
            titleEn: assessed.titleEn,
            titleTe: assessed.titleTe,
            messageEn: assessed.explanationEn,
            messageTe: assessed.explanationTe,
          });
          simRef.current.lastFaultCode = assessed.faultCode;
        } else if (assessed.level === 'Normal') {
          simRef.current.lastFaultCode = 'FL-OK-00';
        }

        setHistory((h) => [
          ...h.slice(-89),
          {
            ...nextReading,
            riskScore: assessed.score,
            riskLevel: assessed.level,
            pumpStatus: nextStatus,
          },
        ]);

        return nextReading;
      });
    }, 950);

    return () => window.clearInterval(timer);
  }, [appendFaultLog]);

  // Immediate scenario switch handler
  const handleSelectScenario = (id: ScenarioId) => {
    setManualOverride(false);
    setScenario(id);
    const scen = SCENARIOS[id];
    const nextReading: SensorReading = {
      timestamp: Date.now(),
      leakageCurrentMa: scen.targets.leakageCurrentMa,
      voltageV: scen.targets.voltageV,
      soilMoisturePct: scen.targets.soilMoisturePct,
      loadCurrentA: scen.forceShutdown ? 0 : scen.targets.loadCurrentA,
      motorTempC: scen.targets.motorTempC,
      earthResistanceOhm: computeEarthResistance(scen.targets.soilMoisturePct),
    };
    const assessed = evaluateElectricalRisk(nextReading, autoCutoffThresholdMa);
    setReading(nextReading);

    let nextStatus: PumpStatus = pumpStatus;
    if (scen.forceShutdown || (autoCutoffEnabled && assessed.shouldAutoTrip)) {
      nextStatus = 'TRIPPED';
      setPumpStatus('TRIPPED');
      setTripCount((c) => c + 1);
      if (soundEnabled) playRelayTripSound();
    } else if (id === 'normal' && pumpStatus === 'TRIPPED') {
      nextStatus = 'RUNNING';
      setPumpStatus('RUNNING');
      if (soundEnabled) playRelayRestoreSound();
    } else if (id === 'wet_soil' || id === 'abnormal_voltage') {
      nextStatus = 'RUNNING';
      setPumpStatus('RUNNING');
    }

    if (assessed.level !== 'Normal' || scen.forceShutdown) {
      appendFaultLog({
        timestamp: nextReading.timestamp,
        scenario: id,
        level: assessed.level,
        faultCode: assessed.faultCode,
        leakageCurrentMa: nextReading.leakageCurrentMa,
        voltageV: nextReading.voltageV,
        soilMoisturePct: nextReading.soilMoisturePct,
        actionTaken: nextStatus === 'TRIPPED' ? 'Auto Emergency Cutoff' : `Scenario: ${scen.label}`,
        titleEn: assessed.titleEn,
        titleTe: assessed.titleTe,
        messageEn: assessed.explanationEn,
        messageTe: assessed.explanationTe,
      });
      simRef.current.lastFaultCode = assessed.faultCode;
    }

    setHistory((h) => [
      ...h.slice(-89),
      {
        ...nextReading,
        riskScore: assessed.score,
        riskLevel: assessed.level,
        pumpStatus: nextStatus,
      },
    ]);
  };

  const handleManualSensorChange = (field: keyof SensorReading, value: number) => {
    setManualOverride(true);
    setReading((prev) => {
      const updated: SensorReading = {
        ...prev,
        timestamp: Date.now(),
        [field]: value,
      };
      if (field === 'soilMoisturePct') {
        updated.earthResistanceOhm = computeEarthResistance(value);
      }
      const assessed = evaluateElectricalRisk(updated, autoCutoffThresholdMa);
      if (autoCutoffEnabled && assessed.shouldAutoTrip && pumpStatus !== 'TRIPPED') {
        setPumpStatus('TRIPPED');
        setTripCount((c) => c + 1);
        if (soundEnabled) playRelayTripSound();
        appendFaultLog({
          timestamp: updated.timestamp,
          scenario,
          level: assessed.level,
          faultCode: assessed.faultCode,
          leakageCurrentMa: updated.leakageCurrentMa,
          voltageV: updated.voltageV,
          soilMoisturePct: updated.soilMoisturePct,
          actionTaken: 'Auto Emergency Cutoff',
          titleEn: assessed.titleEn,
          titleTe: assessed.titleTe,
          messageEn: assessed.explanationEn,
          messageTe: assessed.explanationTe,
        });
      }
      return updated;
    });
  };

  const handleEmergencyTrip = () => {
    setPumpStatus('TRIPPED');
    setTripCount((c) => c + 1);
    setReading((prev) => ({ ...prev, loadCurrentA: 0, timestamp: Date.now() }));
    if (soundEnabled) playRelayTripSound();
    appendFaultLog({
      timestamp: Date.now(),
      scenario,
      level: risk.level === 'Normal' ? 'Warning' : risk.level,
      faultCode: 'FL-MAN-TRIP',
      leakageCurrentMa: reading.leakageCurrentMa,
      voltageV: reading.voltageV,
      soilMoisturePct: reading.soilMoisturePct,
      actionTaken: 'Manual Emergency Cutoff',
      titleEn: 'Manual Emergency Pump Disconnection',
      titleTe: 'మాన్యువల్ అత్యవసర పంపు నిలిపివేత',
      messageEn: 'Operator triggered immediate relay isolation from FarmLife safety console.',
      messageTe: 'ఆపరేటర్ ఫార్మ్‌లైఫ్ కన్సోల్ నుండి పంపు విద్యుత్‌ను తక్షణమే నిలిపివేశారు.',
    });
  };

  const handleRestorePump = () => {
    setManualOverride(false);
    setScenario('normal');
    const safeReading = createInitialReading('normal');
    setReading(safeReading);
    setPumpStatus('RUNNING');
    if (soundEnabled) playRelayRestoreSound();
    simRef.current.lastFaultCode = 'FL-OK-00';
  };

  // Status color helpers (paired with explicit labels & icons)
  const riskColorClass =
    risk.level === 'Critical'
      ? 'text-red-700 dark:text-red-400'
      : risk.level === 'Warning'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-emerald-700 dark:text-emerald-400';

  const pumpStatusColor =
    pumpStatus === 'TRIPPED'
      ? 'text-red-700 dark:text-red-400'
      : pumpStatus === 'STANDBY'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-emerald-700 dark:text-emerald-400';

  const assetInspectionDetails: Record<Exclude<AssetFocusId, null>, { title: string; detail: string }> = {
    pump: {
      title: 'Centrifugal Irrigation Pump (5 HP)',
      detail: `Status: ${pumpStatus} · Load: ${reading.loadCurrentA.toFixed(1)} A · Stator Temp: ${reading.motorTempC.toFixed(0)}°C · Frame Leakage: ${reading.leakageCurrentMa.toFixed(1)} mA`,
    },
    panel: {
      title: 'FarmLife Smart SSR Control Panel',
      detail: `Line Voltage: ${reading.voltageV.toFixed(0)} V · RCD Limit: ${autoCutoffThresholdMa} mA · Contactor: ${pumpStatus === 'TRIPPED' ? 'OPEN (ISOLATED)' : 'CLOSED (ENERGIZED)'}`,
    },
    grounding: {
      title: 'Copper Earthing Pit & Surrounding Soil',
      detail: `Soil Moisture: ${reading.soilMoisturePct.toFixed(0)}% · Earth Resistance: ${reading.earthResistanceOhm.toFixed(1)} Ω · Step-Voltage Zone: ${pumpStatus === 'TRIPPED' ? '0.00 m' : `${risk.stepVoltageRadiusM.toFixed(2)} m`}`,
    },
    water: {
      title: 'Borewell Sump & Irrigation Channel',
      detail: `Discharge Flow: ${pumpStatus === 'RUNNING' ? 'Active (145 L/min simulated)' : 'Stopped (0 L/min)'} · Water Conductivity Factor: ${reading.soilMoisturePct >= 70 ? 'Elevated' : 'Moderate'}`,
    },
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: Exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
          >
            FarmLife
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav className="flex items-center gap-4 sm:gap-6 overflow-x-auto" aria-label="Primary Navigation">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'twin', label: '3D Farm Twin' },
                { id: 'analytics', label: 'Analytics' },
                { id: 'alerts', label: 'Alerts & Log' },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-slate-900 dark:text-white border-emerald-600 dark:border-emerald-400'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            {pumpStatus === 'TRIPPED' ? (
              <button
                type="button"
                onClick={handleRestorePump}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Restore Power</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleEmergencyTrip}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Power className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Emergency Cutoff</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Workspace Toolbar: Data Source Distinction, Scenario Presets, Theme & Language */}
      <div className="bg-white dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Explicit Simulated Data Distinction */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-900 dark:text-slate-200">
              Virtual IoT Simulation
            </span>
            <span aria-hidden="true">·</span>
            <span>Synthetic Sensor Stream (No Hardware Connected)</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {SCENARIOS[scenario].label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Stream Play / Pause */}
            <button
              type="button"
              onClick={() => setStreamActive((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {streamActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{streamActive ? 'Pause Stream' : 'Resume Stream'}</span>
            </button>

            {/* Language Switch */}
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
              {(
                [
                  { id: 'both', label: 'EN + తెలుగు' },
                  { id: 'en', label: 'English' },
                  { id: 'te', label: 'తెలుగు' },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setLanguageMode(lang.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    languageMode === lang.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Bilingual Emergency / Warning Banner (Active whenever Warning, Critical, or Tripped) */}
        {(risk.level !== 'Normal' || pumpStatus === 'TRIPPED') && (
          <div
            role="alert"
            className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
              risk.level === 'Critical' || pumpStatus === 'TRIPPED'
                ? 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900/70'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/70'
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                {risk.level === 'Critical' || pumpStatus === 'TRIPPED' ? (
                  <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                )}
                <span
                  className={
                    risk.level === 'Critical' || pumpStatus === 'TRIPPED'
                      ? 'text-red-700 dark:text-red-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }
                >
                  {pumpStatus === 'TRIPPED'
                    ? 'EMERGENCY SHUTDOWN ACTIVE · PUMP DISCONNECTED'
                    : `${risk.level.toUpperCase()} SAFETY ALERT`}
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                  {risk.faultCode}
                </span>
              </div>

              {(languageMode === 'both' || languageMode === 'en') && (
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {risk.titleEn} — <span className="font-normal text-slate-700 dark:text-slate-300">{risk.actionEn}</span>
                </p>
              )}

              {(languageMode === 'both' || languageMode === 'te') && (
                <p className="text-sm font-semibold font-telugu text-slate-900 dark:text-slate-100">
                  {risk.titleTe} — <span className="font-normal text-slate-700 dark:text-slate-300">{risk.actionTe}</span>
                </p>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {pumpStatus === 'TRIPPED' ? (
                <button
                  type="button"
                  onClick={handleRestorePump}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                >
                  Clear Fault & Restore Pump
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleEmergencyTrip}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Cut Power Now
                </button>
              )}
            </div>
          </div>
        )}

        {/* VIEW 1: SMART OVERVIEW DASHBOARD */}
        {activeTab === 'overview' && (
          <>
            {/* Scenario Quick Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Agricultural Pump Electrical Safety Console
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                  Real-time earth leakage detection, soil conductivity modeling, and automated contactor isolation.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                {SCENARIO_LIST.map((sc) => {
                  const isSelected = scenario === sc.id && !manualOverride;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => handleSelectScenario(sc.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {sc.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5-Metric Primary Telemetry Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {/* Pump Status */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Pump Relay State</span>
                  <Power className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <p className={`font-display text-2xl font-bold mt-1.5 ${pumpStatusColor}`}>
                  {pumpStatus}
                </p>
                <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 mt-1">
                  Load {reading.loadCurrentA.toFixed(1)} A · {reading.motorTempC.toFixed(0)} °C
                </p>
              </div>

              {/* Leakage Current */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Leakage Current</span>
                  <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <p
                  className={`font-mono-tabular text-2xl font-bold mt-1.5 ${
                    reading.leakageCurrentMa >= autoCutoffThresholdMa
                      ? 'text-red-700 dark:text-red-400'
                      : reading.leakageCurrentMa >= 11
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {reading.leakageCurrentMa.toFixed(1)}{' '}
                  <span className="text-sm font-normal text-slate-500">mA</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Auto-trip ≥ {autoCutoffThresholdMa} mA (IEC limit)
                </p>
              </div>

              {/* Supply Voltage */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Supply Voltage</span>
                  <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <p
                  className={`font-mono-tabular text-2xl font-bold mt-1.5 ${
                    reading.voltageV >= 268 || reading.voltageV <= 165
                      ? 'text-red-700 dark:text-red-400'
                      : reading.voltageV >= 250 || reading.voltageV <= 195
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {reading.voltageV.toFixed(0)}{' '}
                  <span className="text-sm font-normal text-slate-500">V</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Nominal 205–245 V AC
                </p>
              </div>

              {/* Soil Moisture */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Soil Moisture</span>
                  <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <p
                  className={`font-mono-tabular text-2xl font-bold mt-1.5 ${
                    reading.soilMoisturePct >= 82
                      ? 'text-red-700 dark:text-red-400'
                      : reading.soilMoisturePct >= 70
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {reading.soilMoisturePct.toFixed(0)}{' '}
                  <span className="text-sm font-normal text-slate-500">%</span>
                </p>
                <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 mt-1">
                  Ground impedance {reading.earthResistanceOhm.toFixed(1)} Ω
                </p>
              </div>

              {/* Overall AI Risk Level */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Overall Risk Level</span>
                  {risk.level === 'Critical' ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                  ) : risk.level === 'Warning' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  )}
                </div>
                <p className={`font-display text-2xl font-bold mt-1.5 ${riskColorClass}`}>
                  {risk.level}
                </p>
                <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 mt-1">
                  AI Score {risk.score}/100 · {risk.faultCode}
                </p>
              </div>
            </div>

            {/* Primary 2-Column Split: 3D Farm Environment + AI & Virtual IoT Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 7 Cols: Interactive 3D Agricultural Simulation */}
              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      3D Agricultural Pump & Grounding Twin
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Drag to orbit · Scroll to zoom · Click pump, panel, water sump, or earthing rod to inspect
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    {(
                      [
                        { id: 'overview', label: 'Overview' },
                        { id: 'pump', label: 'Pump' },
                        { id: 'panel', label: 'Panel' },
                        { id: 'grounding', label: 'Earthing' },
                      ] as const
                    ).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => setCameraPreset(cam.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          cameraPreset === cam.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="h-[460px] lg:h-[540px] w-full relative">
                  <FarmScene3D
                    reading={reading}
                    risk={risk}
                    pumpStatus={pumpStatus}
                    theme={theme}
                    cameraPreset={cameraPreset}
                    selectedAsset={selectedAsset}
                    onSelectAsset={setSelectedAsset}
                    onCameraPresetChange={setCameraPreset}
                  />
                </div>

                {/* Selected 3D Asset Inspection Strip */}
                <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {selectedAsset ? (
                    <>
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {assetInspectionDetails[selectedAsset].title}:
                        </span>{' '}
                        <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                          {assetInspectionDetails[selectedAsset].detail}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAsset(null);
                          setCameraPreset('overview');
                        }}
                        className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 underline whitespace-nowrap shrink-0"
                      >
                        Reset View
                      </button>
                    </>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">
                      Tip: Click any 3D component (Pump Motor, Control Panel, Earthing Pit, or Water Sump) to inspect live asset telemetry.
                    </span>
                  )}
                </div>
              </div>

              {/* Right 5 Cols: AI Risk Engine + Virtual IoT Controls */}
              <div className="lg:col-span-5 flex flex-col gap-6">
                <RiskDiagnosisCard
                  risk={risk}
                  reading={reading}
                  pumpStatus={pumpStatus}
                  languageMode={languageMode}
                />

                <SensorControlPanel
                  reading={reading}
                  scenario={scenario}
                  manualOverride={manualOverride}
                  pumpStatus={pumpStatus}
                  autoCutoffEnabled={autoCutoffEnabled}
                  autoCutoffThresholdMa={autoCutoffThresholdMa}
                  onSelectScenario={handleSelectScenario}
                  onManualChange={handleManualSensorChange}
                  onToggleManualOverride={setManualOverride}
                  onToggleAutoCutoff={setAutoCutoffEnabled}
                  onChangeTripThreshold={setAutoCutoffThresholdMa}
                  onEmergencyTrip={handleEmergencyTrip}
                  onRestorePump={handleRestorePump}
                />
              </div>
            </div>

            {/* Live Charts Section below fold */}
            <TelemetryCharts
              history={history}
              autoCutoffThresholdMa={autoCutoffThresholdMa}
            />
          </>
        )}

        {/* VIEW 2: FULL-FOCUS 3D FARM TWIN WITH COLLAPSIBLE BOTTOM DOCK */}
        {activeTab === 'twin' && (
          <div className="relative h-[calc(100vh-195px)] min-h-[540px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
            <FarmScene3D
              reading={reading}
              risk={risk}
              pumpStatus={pumpStatus}
              theme={theme}
              cameraPreset={cameraPreset}
              selectedAsset={selectedAsset}
              onSelectAsset={setSelectedAsset}
              onCameraPresetChange={setCameraPreset}
            />

            {/* Minimal Top-Left Spec Overlay (No backdrop-blur over WebGL) */}
            <div className="absolute top-4 left-4 z-10 pointer-events-auto bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 max-w-sm">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Interactive 3D Twin</span>
                <span aria-hidden="true">·</span>
                <span className={`font-semibold ${riskColorClass}`}>{risk.level}</span>
                <span aria-hidden="true">·</span>
                <span className={`font-mono-tabular font-semibold ${pumpStatusColor}`}>{pumpStatus}</span>
              </div>
              <p className="font-mono-tabular text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                {reading.leakageCurrentMa.toFixed(1)} mA · {reading.voltageV.toFixed(0)} V · {reading.soilMoisturePct.toFixed(0)}% Soil
              </p>
              {selectedAsset && (
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 pt-1.5 border-t border-slate-200 dark:border-slate-800">
                  <strong className="text-slate-900 dark:text-slate-100">{assetInspectionDetails[selectedAsset].title}:</strong>{' '}
                  {assetInspectionDetails[selectedAsset].detail}
                </p>
              )}
            </div>

            {/* Unified Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
            <div
              className={`absolute left-1/2 -translate-x-1/2 bottom-4 z-10 w-[min(940px,94%)] transition-transform duration-200 ${
                dockCollapsed ? 'translate-y-[calc(100%-36px)]' : 'translate-y-0'
              }`}
            >
              <div className="flex justify-center mb-1.5">
                <button
                  type="button"
                  onClick={() => setDockCollapsed((c) => !c)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-t-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                >
                  {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  <span>{dockCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
                </button>
              </div>

              <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Camera Presets */}
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    {(
                      [
                        { id: 'overview', label: 'Overview' },
                        { id: 'pump', label: 'Pump Motor' },
                        { id: 'panel', label: 'Control Panel' },
                        { id: 'grounding', label: 'Earthing Pit' },
                      ] as const
                    ).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => setCameraPreset(cam.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          cameraPreset === cam.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>

                  {/* Scenario Quick Presets */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SCENARIO_LIST.map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => handleSelectScenario(sc.id)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          scenario === sc.id && !manualOverride
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {sc.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Quick Sliders */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-600 dark:text-slate-400">Leakage Current</span>
                      <span className="font-mono-tabular font-semibold">{reading.leakageCurrentMa.toFixed(1)} mA</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={0.5}
                      value={reading.leakageCurrentMa}
                      onChange={(e) => handleManualSensorChange('leakageCurrentMa', parseFloat(e.target.value))}
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-600 dark:text-slate-400">Supply Voltage</span>
                      <span className="font-mono-tabular font-semibold">{reading.voltageV.toFixed(0)} V</span>
                    </div>
                    <input
                      type="range"
                      min={140}
                      max={290}
                      step={1}
                      value={reading.voltageV}
                      onChange={(e) => handleManualSensorChange('voltageV', parseFloat(e.target.value))}
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-600 dark:text-slate-400">Soil Moisture</span>
                      <span className="font-mono-tabular font-semibold">{reading.soilMoisturePct.toFixed(0)}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={1}
                      value={reading.soilMoisturePct}
                      onChange={(e) => handleManualSensorChange('soilMoisturePct', parseFloat(e.target.value))}
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 3: ANALYTICS */}
        {activeTab === 'analytics' && (
          <AnalyticsView
            history={history}
            faultLogs={faultLogs}
            autoCutoffThresholdMa={autoCutoffThresholdMa}
            tripCount={tripCount}
          />
        )}

        {/* VIEW 4: FARMER ALERTS (ENGLISH & TELUGU) */}
        {activeTab === 'alerts' && (
          <AlertsView
            risk={risk}
            reading={reading}
            pumpStatus={pumpStatus}
            faultLogs={faultLogs}
            languageMode={languageMode}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((s) => !s)}
            onClearLogs={() => setFaultLogs([])}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>FarmLife · AI-Powered Agricultural Electrical Safety System</span>
          <span>All sensor readings shown are simulated for safety demonstration</span>
        </div>
      </footer>
    </div>
  );
}
