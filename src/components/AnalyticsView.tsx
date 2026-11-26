import React, { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { FaultLogEntry, RiskLevel, TelemetryPoint } from '../types/telemetry';
import { TelemetryCharts } from './TelemetryCharts';

interface AnalyticsViewProps {
  history: TelemetryPoint[];
  faultLogs: FaultLogEntry[];
  autoCutoffThresholdMa: number;
  tripCount: number;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  history,
  faultLogs,
  autoCutoffThresholdMa,
  tripCount,
}) => {
  const [tableFilter, setTableFilter] = useState<'All' | RiskLevel>('All');

  const total = history.length || 1;
  const normalCount = history.filter((h) => h.riskLevel === 'Normal').length;
  const warningCount = history.filter((h) => h.riskLevel === 'Warning').length;
  const criticalCount = history.filter((h) => h.riskLevel === 'Critical').length;

  const normalPct = Math.round((normalCount / total) * 100);
  const warningPct = Math.round((warningCount / total) * 100);
  const criticalPct = Math.max(0, 100 - normalPct - warningPct);

  const peakLeakage = history.reduce((max, p) => Math.max(max, p.leakageCurrentMa), 0);
  const avgVoltage =
    history.reduce((sum, p) => sum + p.voltageV, 0) / total;
  const peakMoisture = history.reduce((max, p) => Math.max(max, p.soilMoisturePct), 0);

  const tableRows = history
    .slice()
    .reverse()
    .filter((row) => (tableFilter === 'All' ? true : row.riskLevel === tableFilter))
    .slice(0, 24);

  return (
    <div className="space-y-6">
      {/* Summary Statistics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Peak Earth Leakage</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1">
            {peakLeakage.toFixed(1)} <span className="text-sm font-normal text-slate-500">mA</span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Limit {autoCutoffThresholdMa} mA · {history.length} samples
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Mean Feeder Voltage</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1">
            {avgVoltage.toFixed(1)} <span className="text-sm font-normal text-slate-500">V</span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Nominal window 205–245 V
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Peak Soil Saturation</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1">
            {peakMoisture.toFixed(0)} <span className="text-sm font-normal text-slate-500">%</span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Wet conductivity threshold 70%
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Relay Cutoffs & Faults</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1">
            {tripCount} <span className="text-sm font-normal text-slate-500">trips</span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {faultLogs.length} alerts logged
          </p>
        </div>
      </div>

      {/* Risk Distribution Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              AI Risk Classification Distribution
            </h2>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono-tabular">
            <span className="text-emerald-700 dark:text-emerald-400">Normal: {normalCount} ({normalPct}%)</span>
            <span className="text-amber-700 dark:text-amber-400">Warning: {warningCount} ({warningPct}%)</span>
            <span className="text-red-700 dark:text-red-400">Critical: {criticalCount} ({criticalPct}%)</span>
          </div>
        </div>
        <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
          <div className="bg-emerald-600 dark:bg-emerald-500 transition-all duration-300" style={{ width: `${normalPct}%` }} />
          <div className="bg-amber-500 dark:bg-amber-400 transition-all duration-300" style={{ width: `${warningPct}%` }} />
          <div className="bg-red-600 dark:bg-red-500 transition-all duration-300" style={{ width: `${criticalPct}%` }} />
        </div>
      </section>

      {/* Live Charts */}
      <TelemetryCharts history={history} autoCutoffThresholdMa={autoCutoffThresholdMa} />

      {/* Historical Readings Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Historical Virtual Sensor Readings
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Most recent 24 telemetry ticks from the simulated sensor stream
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['All', 'Normal', 'Warning', 'Critical'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setTableFilter(lvl)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  tableFilter === lvl
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        {tableRows.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
            No telemetry samples match "{tableFilter}" yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Time</th>
                  <th className="py-2.5 px-3 font-medium">Pump State</th>
                  <th className="py-2.5 px-3 font-medium text-right">Leakage (mA)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Voltage (V)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Soil (%)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Load (A)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Temp (°C)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Risk Score</th>
                  <th className="py-2.5 pl-3 font-medium">Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
                {tableRows.map((row, idx) => {
                  const riskColor =
                    row.riskLevel === 'Critical'
                      ? 'text-red-700 dark:text-red-400 font-semibold'
                      : row.riskLevel === 'Warning'
                        ? 'text-amber-700 dark:text-amber-400 font-semibold'
                        : 'text-emerald-700 dark:text-emerald-400 font-medium';
                  return (
                    <tr
                      key={`${row.timestamp}-${idx}`}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400">
                        {new Date(row.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200">
                        {row.pumpStatus}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-900 dark:text-slate-100">
                        {row.leakageCurrentMa.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-900 dark:text-slate-100">
                        {row.voltageV.toFixed(0)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-900 dark:text-slate-100">
                        {row.soilMoisturePct.toFixed(0)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {row.loadCurrentA.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {row.motorTempC.toFixed(0)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-900 dark:text-slate-100">
                        {row.riskScore}
                      </td>
                      <td className={`py-2.5 pl-3 font-sans ${riskColor}`}>
                        {row.riskLevel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
