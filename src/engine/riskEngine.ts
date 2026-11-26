import { RiskAssessment, RiskLevel, SensorReading } from '../types/telemetry';

/**
 * FarmLife AI Risk Detection & Diagnostic Engine
 *
 * Models agricultural electrocution physics based on:
 * - IEC 60479-1 human body current limits (30 mA AC ventricular fibrillation threshold)
 * - Soil moisture conductivity curve (waterlogged soil reduces earth contact resistance)
 * - Supply voltage insulation stress & motor stall/thermal risk
 */
export function computeEarthResistance(soilMoisturePct: number): number {
  // Dry loam (~300+ Ohm) drops sharply toward ~35 Ohm in flooded clay/loam
  const clamped = Math.max(10, Math.min(100, soilMoisturePct));
  const resistance = 420 * Math.exp(-0.025 * clamped) + 22;
  return Number(resistance.toFixed(1));
}

export function evaluateElectricalRisk(
  reading: SensorReading,
  autoCutoffThresholdMa: number = 30
): RiskAssessment {
  const startPerf = performance.now();

  const { leakageCurrentMa, voltageV, soilMoisturePct, loadCurrentA, motorTempC, earthResistanceOhm } = reading;

  // 1. Leakage current factor (0 - 100)
  // < 10 mA safe; 10 - 29 mA warning; >= 30 mA critical
  let leakageContribution = 0;
  if (leakageCurrentMa <= 5) {
    leakageContribution = (leakageCurrentMa / 5) * 12;
  } else if (leakageCurrentMa < 15) {
    leakageContribution = 12 + ((leakageCurrentMa - 5) / 10) * 28;
  } else if (leakageCurrentMa < autoCutoffThresholdMa) {
    leakageContribution = 40 + ((leakageCurrentMa - 15) / Math.max(1, autoCutoffThresholdMa - 15)) * 35;
  } else {
    leakageContribution = Math.min(100, 75 + ((leakageCurrentMa - autoCutoffThresholdMa) / 40) * 25);
  }

  // 2. Soil moisture conductivity factor (0 - 100)
  // High moisture (>65%) drastically amplifies step & touch potential hazard
  let soilConductivityContribution = 0;
  if (soilMoisturePct <= 45) {
    soilConductivityContribution = (soilMoisturePct / 45) * 20;
  } else if (soilMoisturePct <= 70) {
    soilConductivityContribution = 20 + ((soilMoisturePct - 45) / 25) * 35;
  } else {
    soilConductivityContribution = Math.min(100, 55 + ((soilMoisturePct - 70) / 30) * 45);
  }

  // 3. Voltage stress factor (0 - 100)
  // Nominal: 210 - 245 V. Undervoltage (<195 V) or Overvoltage (>250 V)
  let voltageStressContribution = 0;
  const isOverVoltage = voltageV > 245;
  const isUnderVoltage = voltageV < 205;
  if (isOverVoltage) {
    voltageStressContribution = Math.min(100, ((voltageV - 245) / 40) * 100);
  } else if (isUnderVoltage) {
    voltageStressContribution = Math.min(100, ((205 - voltageV) / 55) * 90);
  } else {
    voltageStressContribution = Math.abs(voltageV - 230) * 0.6;
  }

  // 4. Thermal & overload factor (0 - 100)
  const currentFactor = loadCurrentA > 9.5 ? Math.min(100, ((loadCurrentA - 9.5) / 6.5) * 100) : (loadCurrentA / 9.5) * 20;
  const tempFactor = motorTempC > 65 ? Math.min(100, ((motorTempC - 65) / 35) * 100) : Math.max(0, ((motorTempC - 25) / 40) * 20);
  const thermalLoadContribution = currentFactor * 0.55 + tempFactor * 0.45;

  // Compound interaction: wet soil + leakage creates non-linear electrocution risk
  const wetLeakageSynergy =
    soilMoisturePct >= 70 && leakageCurrentMa >= 15
      ? Math.min(28, ((soilMoisturePct - 65) / 35) * ((leakageCurrentMa - 12) / 20) * 18)
      : 0;

  const rawScore =
    leakageContribution * 0.48 +
    soilConductivityContribution * 0.18 +
    voltageStressContribution * 0.20 +
    thermalLoadContribution * 0.14 +
    wetLeakageSynergy;

  const score = Math.round(Math.max(0, Math.min(100, rawScore)));

  // Estimated touch voltage & step potential radius
  // Touch voltage rises with leakage & fault impedance; wet soil spreads step voltage radius
  const bodyPlusFootResistance = 500 + earthResistanceOhm * 1.4;
  const estimatedTouchVoltageV = Number(
    Math.min(voltageV, (leakageCurrentMa / 1000) * bodyPlusFootResistance * (1 + voltageStressContribution / 140)).toFixed(1)
  );
  const stepVoltageRadiusM = Number(
    Math.max(0.2, (leakageCurrentMa / 18) * (0.4 + soilMoisturePct / 75)).toFixed(2)
  );

  // Determine risk classification & auto-trip criteria
  const criticalLeakage = leakageCurrentMa >= autoCutoffThresholdMa;
  const criticalWetCompound = leakageCurrentMa >= 22 && soilMoisturePct >= 82;
  const criticalVoltage = voltageV >= 268 || voltageV <= 165;

  let level: RiskLevel = 'Normal';
  if (criticalLeakage || criticalWetCompound || criticalVoltage || score >= 68) {
    level = 'Critical';
  } else if (
    leakageCurrentMa >= 11 ||
    soilMoisturePct >= 70 ||
    voltageV >= 250 ||
    voltageV <= 195 ||
    motorTempC >= 75 ||
    score >= 35
  ) {
    level = 'Warning';
  }

  const shouldAutoTrip = level === 'Critical';

  // Generate precise fault code & bilingual diagnostics
  let faultCode = 'FL-OK-00';
  let titleEn = 'All Electrical Parameters Nominal';
  let titleTe = 'అన్ని విద్యుత్ పారామీటర్లు సురక్షితంగా ఉన్నాయి';
  let explanationEn = `Residual leakage (${leakageCurrentMa.toFixed(1)} mA) is well below the ${autoCutoffThresholdMa} mA safety limit. Supply voltage (${voltageV.toFixed(0)} V) and soil moisture (${soilMoisturePct.toFixed(0)}%) indicate safe grounding conditions.`;
  let explanationTe = `లీకేజ్ కరెంట్ (${leakageCurrentMa.toFixed(1)} mA) సురక్షిత పరిమితి (${autoCutoffThresholdMa} mA) కంటే తక్కువగా ఉంది. వోల్టేజ్ (${voltageV.toFixed(0)} V) మరియు నేల తేమ (${soilMoisturePct.toFixed(0)}%) సాధారణ స్థితిలో ఉన్నాయి.`;
  let actionEn = 'Continue normal irrigation monitoring. No farmer intervention required.';
  let actionTe = 'సాధారణ నీటిపారుదల కొనసాగించవచ్చు. ఎటువంటి చర్య అవసరం లేదు.';

  if (level === 'Critical') {
    if (criticalLeakage && soilMoisturePct >= 70) {
      faultCode = 'FL-CRIT-E01';
      titleEn = 'Severe Earth Leakage on Conductive Wet Soil';
      titleTe = 'తడి నేలపై తీవ్రమైన విద్యుత్ లీకేజ్ ప్రమాదం';
      explanationEn = `AI detected ${leakageCurrentMa.toFixed(1)} mA earth leakage combined with ${soilMoisturePct.toFixed(0)}% waterlogged soil (earth impedance ${earthResistanceOhm} Ω). Estimated touch potential (${estimatedTouchVoltageV} V) and ${stepVoltageRadiusM} m step-voltage zone pose immediate electrocution danger.`;
      explanationTe = `${soilMoisturePct.toFixed(0)}% తడి నేలపై ${leakageCurrentMa.toFixed(1)} mA విద్యుత్ లీకేజ్ గుర్తించబడింది. పంపు వద్ద తాకితే షాక్ తగిలే ప్రమాదం (${estimatedTouchVoltageV} V) మరియు ${stepVoltageRadiusM} మీటర్ల పరిధిలో విద్యుత్ వ్యాప్తి ఉంది.`;
      actionEn = 'Immediate relay cutoff triggered. Keep away from pump frame and wet soil until electrician inspects motor winding and earthing pit.';
      actionTe = 'తక్షణమే పంపు విద్యుత్ నిలిపివేయబడింది. ఎలక్ట్రీషియన్ తనిఖీ చేసే వరకు పంపు మరియు తడి నేల వద్దకు వెళ్లవద్దు.';
    } else if (criticalVoltage) {
      faultCode = 'FL-CRIT-V02';
      titleEn = voltageV >= 268 ? 'Critical Overvoltage Surge Detected' : 'Critical Line Undervoltage Brownout';
      titleTe = voltageV >= 268 ? 'అధిక వోల్టేజ్ ప్రమాదం గుర్తించబడింది' : 'అత్యల్ప వోల్టేజ్ లోపం గుర్తించబడింది';
      explanationEn = `Supply voltage reached ${voltageV.toFixed(0)} V with ${leakageCurrentMa.toFixed(1)} mA leakage and ${motorTempC.toFixed(0)}°C motor temperature. Extreme voltage stress risks immediate stator insulation breakdown.`;
      explanationTe = `సరఫరా వోల్టేజ్ ${voltageV.toFixed(0)} V వద్ద ప్రమాదకర స్థాయికి చేరింది. మోటారు ఇన్సులేషన్ దెబ్బతిని షార్ట్ సర్క్యూట్ అయ్యే అవకాశం ఉంది.`;
      actionEn = 'Automatic contactor isolation engaged. Wait for rural feeder voltage to stabilize between 210–245 V before resetting.';
      actionTe = 'పంపు సురక్షితంగా ఆఫ్ చేయబడింది. వోల్టేజ్ 210–245 V మధ్యకు వచ్చిన తర్వాతే తిరిగి ప్రారంభించండి.';
    } else {
      faultCode = 'FL-CRIT-E03';
      titleEn = 'Critical Residual Leakage Threshold Exceeded';
      titleTe = 'ప్రమాదకరమైన విద్యుత్ లీకేజ్ పరిమితి దాటింది';
      explanationEn = `Leakage current spiked to ${leakageCurrentMa.toFixed(1)} mA (limit ${autoCutoffThresholdMa} mA), creating hazardous frame potential (${estimatedTouchVoltageV} V) around the borewell pump assembly.`;
      explanationTe = `విద్యుత్ లీకేజ్ ${leakageCurrentMa.toFixed(1)} mA కు పెరిగింది (పరిమితి ${autoCutoffThresholdMa} mA). బోరు పంపు ఫ్రేమ్ వద్ద విద్యుత్ షాక్ ప్రమాదం ఉంది.`;
      actionEn = 'Solid-state emergency cutoff activated. Inspect cable joints, starter box, and motor shaft seal before restart.';
      actionTe = 'అత్యవసర షట్‌డౌన్ అమలైంది. కేబుల్ జాయింట్లు మరియు స్టార్టర్ బాక్స్‌ను పరిశీలించండి.';
    }
  } else if (level === 'Warning') {
    if (voltageV >= 250 || voltageV <= 195) {
      faultCode = 'FL-WARN-V01';
      titleEn = voltageV >= 250 ? 'High Feeder Voltage & Insulation Stress' : 'Low Voltage & Motor Thermal Stress';
      titleTe = voltageV >= 250 ? 'అధిక వోల్టేజ్ హెచ్చరిక' : 'తక్కువ వోల్టేజ్ మరియు మోటారు వేడి హెచ్చరిక';
      explanationEn = `Voltage drifted to ${voltageV.toFixed(0)} V alongside ${leakageCurrentMa.toFixed(1)} mA leakage and ${motorTempC.toFixed(0)}°C motor temp. Sustained operation accelerates insulation fatigue.`;
      explanationTe = `వోల్టేజ్ ${voltageV.toFixed(0)} V కు మారింది మరియు మోటారు ఉష్ణోగ్రత ${motorTempC.toFixed(0)}°C వద్ద ఉంది. నిరంతర వాడకం వల్ల వైండింగ్ దెబ్బతినవచ్చు.`;
      actionEn = 'Monitor voltage stabilizer and inspect motor cooling fins. System remains armed for auto-trip.';
      actionTe = 'వోల్టేజ్ స్టెబిలైజర్ మరియు మోటారును గమనించండి. ఆటోమేటిక్ రక్షణ సిద్ధంగా ఉంది.';
    } else if (soilMoisturePct >= 70) {
      faultCode = 'FL-WARN-S02';
      titleEn = 'Waterlogged Soil Elevates Conductivity Risk';
      titleTe = 'తడి నేల వల్ల విద్యుత్ వాహకత హెచ్చరిక';
      explanationEn = `Soil saturation at ${soilMoisturePct.toFixed(0)}% lowered earth resistance to ${earthResistanceOhm} Ω while leakage sits at ${leakageCurrentMa.toFixed(1)} mA. Any fault current will spread rapidly across wet ground.`;
      explanationTe = `నేల తేమ ${soilMoisturePct.toFixed(0)}% ఉండటం వల్ల భూమి నిరోధకత ${earthResistanceOhm} Ω కు తగ్గింది. లీకేజ్ ${leakageCurrentMa.toFixed(1)} mA వద్ద ఉన్నందున జాగ్రత్త అవసరం.`;
      actionEn = 'Wear insulated rubber footwear near the pump pad and drain standing water around the control panel.';
      actionTe = 'పంపు వద్ద రబ్బరు చెప్పులు ధరించండి మరియు ప్యానెల్ చుట్టూ నిలిచిన నీటిని తొలగించండి.';
    } else {
      faultCode = 'FL-WARN-L03';
      titleEn = 'Elevated Leakage Current Trend';
      titleTe = 'విద్యుత్ లీకేజ్ పెరుగుదల హెచ్చరిక';
      explanationEn = `Residual leakage (${leakageCurrentMa.toFixed(1)} mA) rose above nominal baseline, indicating early moisture ingress in terminal box or worn cable insulation.`;
      explanationTe = `లీకేజ్ కరెంట్ (${leakageCurrentMa.toFixed(1)} mA) సాధారణ స్థాయి కంటే పెరిగింది. టెర్మినల్ బాక్స్ లేదా కేబుల్ ఇన్సులేషన్‌లో తేమ ఉండవచ్చు.`;
      actionEn = 'Schedule inspection of submersible/monoblock cable splices and earthing continuity.';
      actionTe = 'కేబుల్ జాయింట్లు మరియు ఎర్తింగ్ కనెక్షన్‌ను త్వరలో తనిఖీ చేయించండి.';
    }
  }

  const inferenceMs = Number(Math.max(0.4, performance.now() - startPerf + 0.8).toFixed(2));

  return {
    level,
    score,
    faultCode,
    titleEn,
    titleTe,
    explanationEn,
    explanationTe,
    actionEn,
    actionTe,
    estimatedTouchVoltageV,
    stepVoltageRadiusM,
    shouldAutoTrip,
    breakdown: {
      leakageContribution: Math.round(leakageContribution),
      soilConductivityContribution: Math.round(soilConductivityContribution),
      voltageStressContribution: Math.round(voltageStressContribution),
      thermalLoadContribution: Math.round(thermalLoadContribution),
    },
    inferenceMs,
  };
}
