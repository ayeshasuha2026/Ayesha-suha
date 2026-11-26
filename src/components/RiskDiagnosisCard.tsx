import React from 'react';
import { AlertTriangle, CheckCircle2, Cpu, ShieldAlert } from 'lucide-react';
import { PumpStatus, RiskAssessment, SensorReading } from '../types/telemetry';

interface RiskDiagnosisCardProps {
  risk: RiskAssessment;
  reading: SensorReading;
  pumpStatus: PumpStatus;
  languageMode: 'both' | 'en' | 'te';
}

export const RiskDiagnosisCard: React.FC<RiskDiagnosisCardProps> = ({
  risk,
  reading,
  pumpStatus,
  languageMode,
}) => {
  const statusStyles =
    risk.level === 'Critical'
      ? {
          text: 'text-red-700 dark:text-red-400',
          bar: 'bg-red-600 dark:bg-red-500',
          surface: 'bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-900/60',
          Icon: ShieldAlert,
        }
      : risk.level === 'Warning'
        ? {
            text: 'text-amber-700 dark:text-amber-400',
            bar: 'bg-amber-500 dark:bg-amber-400',
            surface: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60',
            Icon: AlertTriangle,
          }
        : {
            text: 'text-emerald-700 dark:text-emerald-400',
            bar: 'bg-emerald-600 dark:bg-emerald-500',
            surface: 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50',
            Icon: CheckCircle2,
          };

  const StatusIcon = statusStyles.Icon;

  const factors = [
    { label: 'Earth Leakage', value: risk.breakdown.leakageContribution },
    { label: 'Wet Soil Conductivity', value: risk.breakdown.soilConductivityContribution },
    { label: 'Voltage Stress', value: risk.breakdown.voltageStressContribution },
    { label: 'Thermal & Load', value: risk.breakdown.thermalLoadContribution },
  ];

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
            <span>AI Risk Detection Engine</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{risk.faultCode}</span>
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
            Safety Classification & Diagnosis
          </h2>
        </div>

        <div className="text-right shrink-0">
          <div className={`inline-flex items-center gap-1.5 font-display text-sm font-semibold ${statusStyles.text}`}>
            <StatusIcon className="w-4 h-4" aria-hidden="true" />
            <span>{risk.level}</span>
          </div>
          <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 mt-0.5">
            Score {risk.score}/100 · {risk.inferenceMs} ms
          </p>
        </div>
      </div>

      {/* Diagnostic Alert Box (No border-l-4, clean all-around hairline) */}
      <div className={`rounded-lg border p-3.5 space-y-2 ${statusStyles.surface}`}>
        {(languageMode === 'both' || languageMode === 'en') && (
          <div>
            <p className={`text-sm font-semibold ${statusStyles.text}`}>{risk.titleEn}</p>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed mt-1">
              {risk.explanationEn}
            </p>
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 mt-1.5">
              Action: {risk.actionEn}
            </p>
          </div>
        )}

        {languageMode === 'both' && (
          <div className="border-t border-slate-200/80 dark:border-slate-700/60 pt-2" />
        )}

        {(languageMode === 'both' || languageMode === 'te') && (
          <div className="font-telugu">
            <p className={`text-sm font-semibold ${statusStyles.text}`}>{risk.titleTe}</p>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed mt-1">
              {risk.explanationTe}
            </p>
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 mt-1.5">
              సూచన: {risk.actionTe}
            </p>
          </div>
        )}
      </div>

      {/* Derived Physics Metrics */}
      <div className="grid grid-cols-3 gap-3 py-2 border-y border-slate-100 dark:border-slate-800 text-xs">
        <div>
          <span className="text-slate-500 dark:text-slate-400 block">Touch Potential</span>
          <span className="font-mono-tabular text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pumpStatus === 'TRIPPED' ? '0.0 V (Isolated)' : `${risk.estimatedTouchVoltageV.toFixed(1)} V`}
          </span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400 block">Step-Voltage Zone</span>
          <span className="font-mono-tabular text-sm font-semibold text-slate-900 dark:text-slate-100">
            {pumpStatus === 'TRIPPED' ? '0.00 m' : `${risk.stepVoltageRadiusM.toFixed(2)} m`}
          </span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400 block">Earth Resistance</span>
          <span className="font-mono-tabular text-sm font-semibold text-slate-900 dark:text-slate-100">
            {reading.earthResistanceOhm.toFixed(1)} Ω
          </span>
        </div>
      </div>

      {/* Feature Attribution Breakdown */}
      <div className="space-y-2.5">
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
          AI Feature Risk Attribution
        </p>
        {factors.map((f) => {
          const barColor =
            f.value >= 70
              ? 'bg-red-600 dark:bg-red-500'
              : f.value >= 38
                ? 'bg-amber-500 dark:bg-amber-400'
                : 'bg-emerald-600 dark:bg-emerald-500';
          return (
            <div key={f.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">{f.label}</span>
                <span className="font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                  {f.value}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${barColor}`}
                  style={{ width: `${Math.min(100, f.value)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
