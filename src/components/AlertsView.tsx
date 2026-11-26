import React, { useState } from 'react';
import { Bell, Download, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { FaultLogEntry, PumpStatus, RiskAssessment, RiskLevel, SensorReading } from '../types/telemetry';

interface AlertsViewProps {
  risk: RiskAssessment;
  reading: SensorReading;
  pumpStatus: PumpStatus;
  faultLogs: FaultLogEntry[];
  languageMode: 'both' | 'en' | 'te';
  soundEnabled: boolean;
  onToggleSound: () => void;
  onClearLogs: () => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({
  risk,
  reading,
  pumpStatus,
  faultLogs,
  languageMode,
  soundEnabled,
  onToggleSound,
  onClearLogs,
}) => {
  const [filterLevel, setFilterLevel] = useState<'All' | RiskLevel>('All');

  const filteredLogs = faultLogs.filter((entry) =>
    filterLevel === 'All' ? true : entry.level === filterLevel
  );

  const exportCsv = () => {
    const header = 'Timestamp,RiskLevel,FaultCode,Leakage_mA,Voltage_V,SoilMoisture_Pct,Action,Message_EN\n';
    const rows = filteredLogs
      .map((l) => {
        const ts = new Date(l.timestamp).toISOString();
        const msg = l.messageEn.replace(/"/g, '""');
        return `${ts},${l.level},${l.faultCode},${l.leakageCurrentMa.toFixed(1)},${l.voltageV.toFixed(0)},${l.soilMoisturePct.toFixed(0)},"${l.actionTaken}","${msg}"`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `farmlife-safety-logs-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Live Bilingual Farmer SMS / Siren Alert Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Simulated GSM / SMS & Siren Dispatch</span>
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
                Live Farmer Alert Preview
              </h2>
            </div>

            <button
              type="button"
              onClick={onToggleSound}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                soundEnabled
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{soundEnabled ? 'Siren Audio: On' : 'Siren Audio: Muted'}</span>
            </button>
          </div>

          {/* Mobile SMS Dispatch Mock Preview */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                FarmLife GSM Gateway · Pump #04
              </span>
              <span className="font-mono-tabular">
                {new Date(reading.timestamp).toLocaleTimeString()}
              </span>
            </div>

            {(languageMode === 'both' || languageMode === 'en') && (
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    English Alert ({risk.level})
                  </span>
                  <span className="font-mono-tabular text-slate-500">
                    Pump: {pumpStatus}
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {risk.titleEn}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {risk.explanationEn}
                </p>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200 pt-1">
                  {risk.actionEn}
                </p>
              </div>
            )}

            {(languageMode === 'both' || languageMode === 'te') && (
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-1.5 font-telugu">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    తెలుగు హెచ్చరిక ({risk.level === 'Critical' ? 'ప్రమాదం' : risk.level === 'Warning' ? 'హెచ్చరిక' : 'సురక్షితం'})
                  </span>
                  <span className="font-mono-tabular text-slate-500">
                    {pumpStatus === 'TRIPPED' ? 'పంపు ఆఫ్ చేయబడింది' : pumpStatus === 'RUNNING' ? 'పంపు నడుస్తోంది' : 'స్టాండ్‌బై'}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {risk.titleTe}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {risk.explanationTe}
                </p>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200 pt-1">
                  {risk.actionTe}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Safety Threshold Reference Matrix */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              IEC 60479-1 & Agricultural Pump Protection Standard
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
              AI Classification & Auto-Cutoff Rules
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Parameter</th>
                  <th className="py-2.5 px-3 font-medium text-emerald-700 dark:text-emerald-400">Normal</th>
                  <th className="py-2.5 px-3 font-medium text-amber-700 dark:text-amber-400">Warning</th>
                  <th className="py-2.5 pl-3 font-medium text-red-700 dark:text-red-400">Critical / Cutoff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
                <tr>
                  <td className="py-3 pr-4 font-sans font-medium text-slate-800 dark:text-slate-200">
                    Earth Leakage Current
                  </td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">&lt; 10 mA</td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">10 – 29 mA</td>
                  <td className="py-3 pl-3 text-red-700 dark:text-red-400 font-semibold">≥ 30 mA (Auto-Trip)</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans font-medium text-slate-800 dark:text-slate-200">
                    Supply Line Voltage
                  </td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">205 – 245 V</td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">166–204 / 246–267 V</td>
                  <td className="py-3 pl-3 text-red-700 dark:text-red-400 font-semibold">≤ 165 V or ≥ 268 V</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans font-medium text-slate-800 dark:text-slate-200">
                    Soil Moisture & Resistance
                  </td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">&lt; 65% (&gt; 105 Ω)</td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">65 – 81% (75–105 Ω)</td>
                  <td className="py-3 pl-3 text-red-700 dark:text-red-400 font-semibold">≥ 82% + Leakage ≥ 22 mA</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans font-medium text-slate-800 dark:text-slate-200">
                    Stator Temp & Load
                  </td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">&lt; 75 °C · &lt; 9.5 A</td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300">75–89 °C · 9.5–13 A</td>
                  <td className="py-3 pl-3 text-red-700 dark:text-red-400 font-semibold">≥ 90 °C or ≥ 13 A + Surge</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bilingual Alert & Fault Log Feed */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Incident & Notification Ledger</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{filteredLogs.length} events</span>
            </div>
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
              Detected Faults & Emergency Notifications (EN / తెలుగు)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['All', 'Critical', 'Warning', 'Normal'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setFilterLevel(lvl)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filterLevel === lvl
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={exportCsv}
              disabled={filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={onClearLogs}
              disabled={faultLogs.length === 0}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Clear Log
            </button>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
            No alerts match the selected filter yet. Trigger a scenario like Wet Soil, Abnormal Voltage, or Electrical Leakage to generate live bilingual alerts.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredLogs.map((log) => {
              const levelColor =
                log.level === 'Critical'
                  ? 'text-red-700 dark:text-red-400'
                  : log.level === 'Warning'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400';

              return (
                <div key={log.id} className="py-3.5 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className={`font-semibold ${levelColor}`}>{log.level}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400">{log.faultCode}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">{log.actionTaken}</span>
                    </div>
                    <div className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {log.leakageCurrentMa.toFixed(1)} mA · {log.voltageV.toFixed(0)} V · {log.soilMoisturePct.toFixed(0)}% · {new Date(log.timestamp).toLocaleTimeString()}
                    </div>
                  </div>

                  {(languageMode === 'both' || languageMode === 'en') && (
                    <p className="text-sm text-slate-800 dark:text-slate-200">
                      <strong className="font-medium">{log.titleEn}:</strong> {log.messageEn}
                    </p>
                  )}

                  {(languageMode === 'both' || languageMode === 'te') && (
                    <p className="text-sm text-slate-700 dark:text-slate-300 font-telugu">
                      <strong className="font-semibold">{log.titleTe}:</strong> {log.messageTe}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
