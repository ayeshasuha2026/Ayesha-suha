import React from 'react';
import { TelemetryPoint } from '../types/telemetry';

interface TelemetryChartsProps {
  history: TelemetryPoint[];
  autoCutoffThresholdMa: number;
}

function buildPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  return points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}

function buildAreaPath(points: Array<{ x: number; y: number }>, baseY: number): string {
  if (points.length === 0) return '';
  const line = buildPath(points);
  const last = points[points.length - 1];
  const first = points[0];
  return `${line} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`;
}

export const TelemetryCharts: React.FC<TelemetryChartsProps> = ({
  history,
  autoCutoffThresholdMa,
}) => {
  const width = 620;
  const height = 210;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const recent = history.slice(-45);
  const count = recent.length;

  const xForIndex = (i: number) =>
    count <= 1 ? padL : padL + (i / (count - 1)) * plotW;

  // Chart 1: Leakage Current (0 - 100 mA) & AI Risk Score (0 - 100)
  const leakageMax = 100;
  const leakagePoints = recent.map((pt, i) => ({
    x: xForIndex(i),
    y: padT + plotH - (Math.min(leakageMax, pt.leakageCurrentMa) / leakageMax) * plotH,
  }));
  const riskPoints = recent.map((pt, i) => ({
    x: xForIndex(i),
    y: padT + plotH - (Math.min(100, pt.riskScore) / 100) * plotH,
  }));
  const tripY = padT + plotH - (Math.min(leakageMax, autoCutoffThresholdMa) / leakageMax) * plotH;

  // Chart 2: Supply Voltage (140 - 300 V) & Soil Moisture (0 - 100 %)
  const vMin = 140;
  const vMax = 300;
  const voltagePoints = recent.map((pt, i) => ({
    x: xForIndex(i),
    y: padT + plotH - ((Math.max(vMin, Math.min(vMax, pt.voltageV)) - vMin) / (vMax - vMin)) * plotH,
  }));
  const moisturePoints = recent.map((pt, i) => ({
    x: xForIndex(i),
    y: padT + plotH - (Math.min(100, pt.soilMoisturePct) / 100) * plotH,
  }));
  const safeHighY = padT + plotH - ((245 - vMin) / (vMax - vMin)) * plotH;
  const safeLowY = padT + plotH - ((205 - vMin) / (vMax - vMin)) * plotH;

  const latest = recent[recent.length - 1];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {/* Chart 1: Leakage Current & AI Risk Score */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Earth Leakage & AI Risk Score
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rolling 45-sample window · Auto-trip limit at {autoCutoffThresholdMa} mA
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono-tabular">
            <span className="text-rose-600 dark:text-rose-400 font-medium">
              Leakage: {latest ? latest.leakageCurrentMa.toFixed(1) : '0.0'} mA
            </span>
            <span className="text-amber-600 dark:text-amber-400 font-medium">
              Risk: {latest ? latest.riskScore : 0}/100
            </span>
          </div>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-52 overflow-visible" role="img" aria-label="Earth Leakage and AI Risk Score Chart">
          {/* Y grid lines */}
          {[0, 25, 50, 75, 100].map((val) => {
            const y = padT + plotH - (val / 100) * plotH;
            return (
              <g key={val}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono-tabular"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* Trip Threshold Line */}
          <line
            x1={padL}
            y1={tripY}
            x2={width - padR}
            y2={tripY}
            stroke="#dc2626"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
          <text
            x={width - padR - 4}
            y={tripY - 5}
            textAnchor="end"
            className="fill-red-600 dark:fill-red-400 text-[10px] font-mono-tabular"
          >
            Trip {autoCutoffThresholdMa} mA
          </text>

          {/* Risk area + line */}
          {recent.length > 1 && (
            <>
              <path
                d={buildAreaPath(riskPoints, padT + plotH)}
                className="fill-amber-500/10 dark:fill-amber-400/10"
              />
              <path
                d={buildPath(riskPoints)}
                fill="none"
                stroke="#d97706"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
              <path
                d={buildAreaPath(leakagePoints, padT + plotH)}
                className="fill-rose-500/12 dark:fill-rose-500/15"
              />
              <path
                d={buildPath(leakagePoints)}
                fill="none"
                stroke="#e11d48"
                strokeWidth="2.25"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* X-axis baseline */}
          <line
            x1={padL}
            y1={padT + plotH}
            x2={width - padR}
            y2={padT + plotH}
            className="stroke-slate-300 dark:stroke-slate-700"
            strokeWidth="1"
          />
          <text x={padL} y={height - 6} className="fill-slate-400 text-[10px]">
            -45 ticks
          </text>
          <text x={width - padR} y={height - 6} textAnchor="end" className="fill-slate-400 text-[10px]">
            Live
          </text>
        </svg>
      </div>

      {/* Chart 2: Supply Voltage & Soil Moisture */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Line Voltage & Soil Moisture
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Safe AC window 205–245 V · Ground conductivity moisture %
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono-tabular">
            <span className="text-sky-600 dark:text-sky-400 font-medium">
              Voltage: {latest ? latest.voltageV.toFixed(0) : '230'} V
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
              Moisture: {latest ? latest.soilMoisturePct.toFixed(0) : '34'}%
            </span>
          </div>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-52 overflow-visible" role="img" aria-label="Line Voltage and Soil Moisture Chart">
          {/* Safe Voltage Band */}
          <rect
            x={padL}
            y={safeHighY}
            width={plotW}
            height={safeLowY - safeHighY}
            className="fill-emerald-500/8 dark:fill-emerald-400/10"
          />

          {[140, 180, 220, 260, 300].map((v) => {
            const y = padT + plotH - ((v - vMin) / (vMax - vMin)) * plotH;
            return (
              <g key={v}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono-tabular"
                >
                  {v}V
                </text>
              </g>
            );
          })}

          {recent.length > 1 && (
            <>
              <path
                d={buildAreaPath(moisturePoints, padT + plotH)}
                className="fill-emerald-500/10 dark:fill-emerald-400/10"
              />
              <path
                d={buildPath(moisturePoints)}
                fill="none"
                stroke="#16a34a"
                strokeWidth="1.75"
                strokeDasharray="3 2"
              />
              <path
                d={buildPath(voltagePoints)}
                fill="none"
                stroke="#0284c7"
                strokeWidth="2.25"
                strokeLinejoin="round"
              />
            </>
          )}

          <line
            x1={padL}
            y1={padT + plotH}
            x2={width - padR}
            y2={padT + plotH}
            className="stroke-slate-300 dark:stroke-slate-700"
            strokeWidth="1"
          />
          <text x={padL} y={height - 6} className="fill-slate-400 text-[10px]">
            Nominal Band 205–245 V (shaded)
          </text>
          <text x={width - padR} y={height - 6} textAnchor="end" className="fill-slate-400 text-[10px]">
            Dashed: Soil Moisture %
          </text>
        </svg>
      </div>
    </div>
  );
};
