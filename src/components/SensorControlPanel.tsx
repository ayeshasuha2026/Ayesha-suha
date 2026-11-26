import React from 'react';
import { Power, RotateCcw, Sliders } from 'lucide-react';
import { PumpStatus, ScenarioId, SensorReading } from '../types/telemetry';
import { SCENARIO_LIST } from '../engine/scenarios';

interface SensorControlPanelProps {
  reading: SensorReading;
  scenario: ScenarioId;
  manualOverride: boolean;
  pumpStatus: PumpStatus;
  autoCutoffEnabled: boolean;
  autoCutoffThresholdMa: number;
  onSelectScenario: (id: ScenarioId) => void;
  onManualChange: (field: keyof SensorReading, value: number) => void;
  onToggleManualOverride: (enabled: boolean) => void;
  onToggleAutoCutoff: (enabled: boolean) => void;
  onChangeTripThreshold: (ma: number) => void;
  onEmergencyTrip: () => void;
  onRestorePump: () => void;
}

export const SensorControlPanel: React.FC<SensorControlPanelProps> = ({
  reading,
  scenario,
  manualOverride,
  pumpStatus,
  autoCutoffEnabled,
  autoCutoffThresholdMa,
  onSelectScenario,
  onManualChange,
  onToggleManualOverride,
  onToggleAutoCutoff,
  onChangeTripThreshold,
  onEmergencyTrip,
  onRestorePump,
}) => {
  const sliders: Array<{
    key: keyof SensorReading;
    label: string;
    unit: string;
    min: number;
    max: number;
    step: number;
    value: number;
    warnHint: string;
  }> = [
    {
      key: 'leakageCurrentMa',
      label: 'Earth Leakage Current',
      unit: 'mA',
      min: 0,
      max: 100,
      step: 0.5,
      value: reading.leakageCurrentMa,
      warnHint: `Trip ≥ ${autoCutoffThresholdMa} mA`,
    },
    {
      key: 'voltageV',
      label: 'Supply Line Voltage',
      unit: 'V',
      min: 140,
      max: 290,
      step: 1,
      value: reading.voltageV,
      warnHint: 'Safe 205–245 V',
    },
    {
      key: 'soilMoisturePct',
      label: 'Soil Moisture Level',
      unit: '%',
      min: 10,
      max: 100,
      step: 1,
      value: reading.soilMoisturePct,
      warnHint: 'Wet ≥ 70%',
    },
    {
      key: 'loadCurrentA',
      label: 'Pump Motor Load',
      unit: 'A',
      min: 0,
      max: 18,
      step: 0.2,
      value: reading.loadCurrentA,
      warnHint: 'Nominal 5–9 A',
    },
    {
      key: 'motorTempC',
      label: 'Stator Temperature',
      unit: '°C',
      min: 25,
      max: 110,
      step: 1,
      value: reading.motorTempC,
      warnHint: 'Warn ≥ 75 °C',
    },
  ];

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Virtual IoT Sensor Lab</span>
            <span aria-hidden="true">·</span>
            <span>Simulated Stream</span>
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
            Interactive Fault & Sensor Injection
          </h2>
        </div>

        <button
          type="button"
          onClick={() => onToggleManualOverride(!manualOverride)}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            manualOverride
              ? 'bg-sky-600 text-white border-sky-600'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
          }`}
        >
          {manualOverride ? 'Manual Override: On' : 'Auto Drift: On'}
        </button>
      </div>

      {/* Scenario Quick Switcher */}
      <div>
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
          Test Scenario Presets
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {SCENARIO_LIST.map((item) => {
            const active = scenario === item.id && !manualOverride;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectScenario(item.id)}
                className={`px-2.5 py-2 text-xs font-medium rounded-lg border text-left transition-colors truncate ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title={item.description}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sensor Sliders */}
      <div className="space-y-3 pt-1">
        {sliders.map((s) => (
          <div key={s.key} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor={`slider-${s.key}`}
                className="font-medium text-slate-700 dark:text-slate-200"
              >
                {s.label}
              </label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  {s.warnHint}
                </span>
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 min-w-[62px] text-right">
                  {s.step < 1 ? s.value.toFixed(1) : Math.round(s.value)} {s.unit}
                </span>
              </div>
            </div>
            <input
              id={`slider-${s.key}`}
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={s.value}
              onChange={(e) => onManualChange(s.key, parseFloat(e.target.value))}
              className="w-full accent-emerald-600 dark:accent-emerald-500 cursor-pointer h-2 rounded-lg bg-slate-200 dark:bg-slate-800"
            />
          </div>
        ))}
      </div>

      {/* Relay Protection & Cutoff Settings */}
      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoCutoffEnabled}
              onChange={(e) => onToggleAutoCutoff(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 accent-emerald-600 w-4 h-4"
            />
            <span>Auto-Trip Relay on Critical Fault</span>
          </label>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">RCD Limit:</span>
            <select
              value={autoCutoffThresholdMa}
              onChange={(e) => onChangeTripThreshold(Number(e.target.value))}
              aria-label="RCD Trip Threshold"
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-mono-tabular text-slate-900 dark:text-slate-100"
            >
              <option value={20}>20 mA (High Sensitivity)</option>
              <option value={30}>30 mA (IEC Standard)</option>
              <option value={50}>50 mA (Delayed)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onEmergencyTrip}
            disabled={pumpStatus === 'TRIPPED'}
            className={`flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              pumpStatus === 'TRIPPED'
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                : 'bg-red-600 hover:bg-red-700 text-white'
            }`}
          >
            <Power className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Emergency Cutoff</span>
          </button>

          <button
            type="button"
            onClick={onRestorePump}
            className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{pumpStatus === 'TRIPPED' ? 'Reset & Restore' : 'Reset to Normal'}</span>
          </button>
        </div>
      </div>
    </section>
  );
};
