import React, { useState } from 'react';
import { Cloud, Code2, Send, Wrench } from 'lucide-react';
import {
  BIKE_PROFILE,
  DecodedFrameResult,
  FsmStateId,
  PROTOCOL_PROFILES,
  TELEMETRY_PRESETS,
  TelemetryPreset,
} from '../data/voltVogueData';
import type { CloudDiagnosticLog, ProtocolProfileId } from '../firebase';
import { HardwareImage } from './HardwareImage';

export interface DiagnosisResult {
  fault_hypothesis: string;
  hex_byte_breakdown: string;
  hardware_test_step: string;
  recommended_p_setting_check: string;
  probable_subsystem: string;
  severity: string;
  fsm_isolation_probe: string;
}

interface DiagnosticsViewProps {
  rawHex: string;
  onChangeRawHex: (val: string) => void;
  protocolMode: 'Tuya BLE GATT' | 'UART 9600 5V TTL';
  onChangeProtocolMode: (val: 'Tuya BLE GATT' | 'UART 9600 5V TTL') => void;
  protocolProfile: ProtocolProfileId;
  onChangeProtocolProfile: (val: ProtocolProfileId) => void;
  packVoltage: number;
  onChangePackVoltage: (val: number) => void;
  triggerPhase: FsmStateId;
  onChangeTriggerPhase: (val: FsmStateId) => void;
  throttleVoltage: number;
  onChangeThrottleVoltage: (val: number) => void;
  hallState: string;
  onChangeHallState: (val: string) => void;
  decoded: DecodedFrameResult;
  onApplyPreset: (preset: TelemetryPreset) => void;
  diagnosis: DiagnosisResult | null;
  diagnosisLatencyMs: number | null;
  diagnosisError: string | null;
  isDiagnosing: boolean;
  onRunDiagnosis: () => void;
  savedLogs: CloudDiagnosticLog[];
  isSignedIn: boolean;
  onSignInGmail: () => Promise<void>;
}

export const DiagnosticsView: React.FC<DiagnosticsViewProps> = ({
  rawHex,
  onChangeRawHex,
  protocolMode,
  onChangeProtocolMode,
  protocolProfile,
  onChangeProtocolProfile,
  packVoltage,
  onChangePackVoltage,
  triggerPhase,
  onChangeTriggerPhase,
  throttleVoltage,
  onChangeThrottleVoltage,
  hallState,
  onChangeHallState,
  decoded,
  onApplyPreset,
  diagnosis,
  diagnosisLatencyMs,
  diagnosisError,
  isDiagnosing,
  onRunDiagnosis,
  savedLogs,
  isSignedIn,
  onSignInGmail,
}) => {
  const [showRawJson, setShowRawJson] = useState(false);
  const [followUpQuestion, setFollowUpQuestion] = useState('');
  const [followUpAnswer, setFollowUpAnswer] = useState<string | null>(null);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);

  const activeProtocolMeta =
    PROTOCOL_PROFILES.find((p) => p.id === protocolProfile) ?? PROTOCOL_PROFILES[0];

  const handleFixChecksum = () => {
    const tokens = rawHex
      .trim()
      .replace(/0x/gi, '')
      .split(/[\s,;:-]+/)
      .filter(Boolean);
    if (tokens.length < 2) return;
    const nums = tokens.map((t) => parseInt(t, 16));
    if (nums.some((n) => Number.isNaN(n))) return;
    let xor = 0;
    for (let i = 0; i < nums.length - 1; i++) {
      xor ^= nums[i] & 0xff;
    }
    nums[nums.length - 1] = xor;
    onChangeRawHex(nums.map((n) => n.toString(16).toUpperCase().padStart(2, '0')).join(' '));
  };

  const handleAskEngineer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpQuestion.trim() || isAsking) return;

    setIsAsking(true);
    setFollowUpError(null);
    try {
      const res = await fetch('/api/ask-engineer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: followUpQuestion.trim(),
          context: {
            rawHex,
            protocolMode,
            protocolProfile,
            packVoltage,
            triggerPhase,
            throttleVoltage,
            hallState,
            decodedSummary: {
              errorCodeFormatted: decoded.errorCodeFormatted,
              errorCodeHex: decoded.errorCodeHex,
              faultMeaning: decoded.faultMeaning,
              checksumValid: decoded.checksumValid,
              decodedVoltageV: decoded.decodedVoltageV,
              decodedCurrentA: decoded.decodedCurrentA,
            },
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setFollowUpAnswer(data.answer);
    } catch (err: unknown) {
      setFollowUpError(err instanceof Error ? err.message : 'Failed to ask engineer');
    } finally {
      setIsAsking(false);
    }
  };

  const renderSeverityLabel = (severity: string) => {
    if (severity === 'CRITICAL_LOCKOUT') {
      return <span className="text-xs font-semibold text-rose-700">✖ Critical Lockout</span>;
    }
    if (severity === 'INTERMITTENT_FAULT' || severity === 'WARNING') {
      return <span className="text-xs font-semibold text-amber-700">▲ {severity.replace('_', ' ')}</span>;
    }
    return <span className="text-xs font-semibold text-emerald-700">● {severity}</span>;
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 text-balance">
            E0007 &amp; E0003 Multi-Protocol Telemetry Decoder
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {BIKE_PROFILE.model} · {BIKE_PROFILE.chassis} · Serial {BIKE_PROFILE.serial} · Full Diagnostic Suite
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
          Decoded Fault:{' '}
          <span
            className={
              decoded.errorCodeDecimal !== 0
                ? 'text-rose-700 font-semibold'
                : 'text-emerald-700 font-semibold'
            }
          >
            {decoded.errorCodeDecimal !== 0
              ? `✖ ${decoded.errorCodeFormatted} (${decoded.errorCodeHex})`
              : '● Nominal (E0000)'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Protocol Profile + Telemetry Controls + Hardware Visual */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                01. Protocol Profile &amp; Telemetry Inputs
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare E0007 &amp; E0003 across controller protocols or paste any captured BLE / UART frame.
              </p>
            </div>

            <div>
              <label htmlFor="protocol-profile" className="block text-xs font-medium text-slate-700 mb-1.5">
                Controller Fault Table Protocol
              </label>
              <select
                id="protocol-profile"
                value={protocolProfile}
                onChange={(e) => onChangeProtocolProfile(e.target.value as ProtocolProfileId)}
                className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {PROTOCOL_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                <div>
                  <span className="font-mono font-semibold text-slate-900">E0007:</span>{' '}
                  {activeProtocolMeta.e0007Summary}
                </div>
                <div>
                  <span className="font-mono font-semibold text-slate-900">E0003:</span>{' '}
                  {activeProtocolMeta.e0003Summary}
                </div>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Active Fault Scenarios (E0007, E0003 &amp; System Checks)
              </span>
              <div className="grid grid-cols-1 gap-2">
                {TELEMETRY_PRESETS.map((preset) => {
                  const active = preset.rawHex === rawHex;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onApplyPreset(preset)}
                      className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-slate-900 font-medium'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">{preset.label}</span>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0">
                          {preset.code}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                        {preset.rawHex}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Hardware Bus Channel
              </span>
              <div className="inline-flex p-1 bg-slate-100 rounded-lg w-full">
                {(['Tuya BLE GATT', 'UART 9600 5V TTL'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeProtocolMode(mode)}
                    className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      protocolMode === mode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="raw-hex-input" className="text-xs font-medium text-slate-700">
                  Raw Hex Frame ([Hdr][Cmd][Len][Err][Stat][V_MSB][V_LSB][Cur][XOR])
                </label>
                {!decoded.checksumValid && decoded.validFormat && (
                  <button
                    type="button"
                    onClick={handleFixChecksum}
                    className="text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    Fix XOR ({decoded.expectedChecksumHex})
                  </button>
                )}
              </div>
              <input
                id="raw-hex-input"
                type="text"
                value={rawHex}
                onChange={(e) => onChangeRawHex(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                placeholder="55 02 05 07 41 01 D8 24 ED"
              />
              {decoded.parseError && (
                <p className="mt-1.5 text-xs text-rose-600">{decoded.parseError}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4 pt-1 border-t border-slate-100">
              <div>
                <label htmlFor="pack-voltage" className="block text-xs font-medium text-slate-700 mb-1">
                  Measured Pack (V)
                </label>
                <input
                  id="pack-voltage"
                  type="number"
                  step="0.1"
                  value={packVoltage}
                  onChange={(e) => onChangePackVoltage(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="throttle-voltage" className="block text-xs font-medium text-slate-700 mb-1">
                  Throttle Signal (V)
                </label>
                <input
                  id="throttle-voltage"
                  type="number"
                  step="0.02"
                  value={throttleVoltage}
                  onChange={(e) => onChangeThrottleVoltage(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="trigger-phase" className="block text-xs font-medium text-slate-700 mb-1">
                  FSM Trigger Phase
                </label>
                <select
                  id="trigger-phase"
                  value={triggerPhase}
                  onChange={(e) => onChangeTriggerPhase(e.target.value as FsmStateId)}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="BOOT_CHECK">BOOT_CHECK (Power-On)</option>
                  <option value="IDLE">IDLE (Armed)</option>
                  <option value="PAS_ACTIVE">PAS_ACTIVE (Under Load)</option>
                  <option value="THROTTLE_OVERRIDE">THROTTLE_OVERRIDE</option>
                  <option value="FAULT_LOCKOUT">FAULT_LOCKOUT</option>
                </select>
              </div>
              <div>
                <label htmlFor="hall-state" className="block text-xs font-medium text-slate-700 mb-1">
                  Hall Sensors (A/B/C)
                </label>
                <select
                  id="hall-state"
                  value={hallState}
                  onChange={(e) => onChangeHallState(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="101 (Valid 120°)">101 (Valid 120°)</option>
                  <option value="010 (Valid 120°)">010 (Valid 120°)</option>
                  <option value="100 (Valid 120°)">100 (Valid 120°)</option>
                  <option value="111 (Invalid Stuck High)">111 (Invalid Stuck High)</option>
                  <option value="000 (Invalid Open/5V Loss)">000 (Invalid Open/5V Loss)</option>
                </select>
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <HardwareImage
              src="/src/assets/images/volt_vogue_bench_1794593867931.jpg"
              alt="Volt Vogue 20 FT2040 48V 750W geared hub motor, aluminum controller, and display harness"
              fallbackTitle="Volt Vogue 20 / FT2040 48V 750W Hardware Assembly"
              aspectClass="aspect-video"
            />
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>FT2040 48V 750W Hub · Controller · Display</span>
              <span className="font-mono tabular-nums">SN {BIKE_PROFILE.serial}</span>
            </div>
          </section>
        </div>

        {/* Right Column: Bitmask Decoder + Gemini Diagnosis + Cloud Saved Logs */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  02. Byte-Level Framing &amp; Bitmasking
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {decoded.headerLabel} · Cmd {decoded.commandHex} · {decoded.faultMeaning}
                </p>
              </div>
              <div className="flex items-center gap-5 text-xs font-mono tabular-nums">
                <div>
                  <span className="text-slate-500">Voltage: </span>
                  <span className="font-semibold text-slate-900">
                    {decoded.decodedVoltageV !== null ? `${decoded.decodedVoltageV.toFixed(1)} V` : '--'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Current: </span>
                  <span className="font-semibold text-slate-900">
                    {decoded.decodedCurrentA !== null ? `${decoded.decodedCurrentA.toFixed(1)} A` : '--'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">XOR CRC: </span>
                  <span
                    className={
                      decoded.checksumValid
                        ? 'text-emerald-700 font-semibold'
                        : 'text-amber-700 font-semibold'
                    }
                  >
                    {decoded.checksumValid
                      ? `● Valid (${decoded.actualChecksumHex})`
                      : `▲ Mismatch (exp ${decoded.expectedChecksumHex})`}
                  </span>
                </div>
              </div>
            </div>

            {decoded.validFormat ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-2 pr-3">Byte</th>
                        <th className="py-2 pr-3">Field</th>
                        <th className="py-2 pr-3">Hex</th>
                        <th className="py-2 pr-3 text-right">Dec</th>
                        <th className="py-2 pr-3">Binary</th>
                        <th className="py-2">Interpretation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {decoded.bytes.map((b) => (
                        <tr
                          key={b.index}
                          className={b.isFaultByte ? 'bg-rose-50/70' : 'hover:bg-slate-50'}
                        >
                          <td className="py-2 pr-3 font-mono tabular-nums text-slate-500">
                            [{b.index}]
                          </td>
                          <td className="py-2 pr-3 font-medium text-slate-900 whitespace-nowrap">
                            {b.field}
                          </td>
                          <td className="py-2 pr-3 font-mono tabular-nums font-semibold text-slate-900">
                            {b.hex}
                          </td>
                          <td className="py-2 pr-3 font-mono tabular-nums text-right text-slate-700">
                            {b.decimal}
                          </td>
                          <td className="py-2 pr-3 font-mono tabular-nums text-slate-600">
                            {b.binary}
                          </td>
                          <td
                            className={`py-2 ${
                              b.isFaultByte ? 'text-rose-700 font-medium' : 'text-slate-600'
                            }`}
                          >
                            {b.interpretation}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-700 mb-2.5">
                    Status Byte Bitmask Breakdown ({decoded.statusByteHex})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {decoded.statusFlags.map((flag) => (
                      <div
                        key={flag.bit}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs ${
                          flag.active
                            ? 'bg-amber-50/70 border-amber-200 text-slate-900'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        <div className="truncate pr-2">
                          <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                            B{flag.bit}
                          </span>
                          <span className={flag.active ? 'font-medium text-slate-900' : ''}>
                            {flag.label}
                          </span>
                        </div>
                        <span
                          className={`font-mono tabular-nums font-semibold shrink-0 ${
                            flag.active ? 'text-amber-700' : 'text-slate-400'
                          }`}
                        >
                          {flag.active ? '1' : '0'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                Provide a valid hex frame to inspect byte-level framing and status bitmasks.
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  03. Gemini Structured Diagnostic Output
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Server-side Gemini 4 Hydrogen analysis · Automatically saved to Firestore when signed in
                </p>
              </div>
              <div className="flex items-center gap-3">
                {diagnosis && (
                  <button
                    type="button"
                    onClick={() => setShowRawJson((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    {showRawJson ? 'Formatted View' : 'Raw JSON'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRunDiagnosis}
                  disabled={isDiagnosing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  {isDiagnosing ? 'Analyzing...' : 'Analyze Snapshot'}
                </button>
              </div>
            </div>

            {diagnosisError && (
              <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                <div className="font-semibold">Diagnostic Engine Error</div>
                <div className="mt-1">{diagnosisError}</div>
              </div>
            )}

            {isDiagnosing && (
              <div className="space-y-3 animate-pulse">
                <div className="h-5 w-1/3 bg-slate-200 rounded" />
                <div className="h-16 w-full bg-slate-100 rounded-lg" />
                <div className="h-16 w-full bg-slate-100 rounded-lg" />
                <div className="h-16 w-full bg-slate-100 rounded-lg" />
              </div>
            )}

            {!isDiagnosing && !diagnosis && !diagnosisError && (
              <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-lg">
                <p className="text-sm font-medium text-slate-700">
                  Ready to diagnose {decoded.errorCodeFormatted} ({decoded.errorCodeHex})
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  Click Analyze Snapshot to evaluate your raw hex frame, Hall sensor bits, multimeter readings, and FT2040 P-settings.
                </p>
              </div>
            )}

            {!isDiagnosing && diagnosis && showRawJson && (
              <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
                {JSON.stringify(diagnosis, null, 2)}
              </pre>
            )}

            {!isDiagnosing && diagnosis && !showRawJson && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    {renderSeverityLabel(diagnosis.severity)}
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-medium text-slate-700">
                      Suspect Subsystem: {diagnosis.probable_subsystem}
                    </span>
                  </div>
                  {diagnosisLatencyMs !== null && (
                    <span className="font-mono tabular-nums text-slate-500">
                      {diagnosisLatencyMs} ms
                    </span>
                  )}
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="text-xs font-semibold text-slate-500 mb-1">
                      fault_hypothesis
                    </div>
                    <p className="text-sm text-slate-900 leading-relaxed">
                      {diagnosis.fault_hypothesis}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-xs font-semibold text-slate-500 mb-1">
                      hex_byte_breakdown
                    </div>
                    <p className="text-sm font-mono text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
                      {diagnosis.hex_byte_breakdown}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <div className="text-xs font-semibold text-slate-500 mb-1">
                        hardware_test_step
                      </div>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {diagnosis.hardware_test_step}
                      </p>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-500 mb-1">
                        recommended_p_setting_check
                      </div>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {diagnosis.recommended_p_setting_check}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-xs font-semibold text-slate-500 mb-1">
                      fsm_isolation_probe
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {diagnosis.fsm_isolation_probe}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleAskEngineer} className="pt-4 border-t border-slate-100 space-y-3">
              <label htmlFor="engineer-followup" className="block text-xs font-medium text-slate-700">
                Follow-Up Hardware Question (Grounded in E0007 / E0003 &amp; Current Telemetry)
              </label>
              <div className="flex gap-2">
                <input
                  id="engineer-followup"
                  type="text"
                  value={followUpQuestion}
                  onChange={(e) => setFollowUpQuestion(e.target.value)}
                  placeholder="e.g., How do I test the 9-pin motor plug Hall wires to confirm E0003 vs E0007?"
                  className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={isAsking || !followUpQuestion.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isAsking ? 'Sending...' : 'Ask'}
                </button>
              </div>
              {followUpError && <p className="text-xs text-rose-600">{followUpError}</p>}
              {followUpAnswer && (
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {followUpAnswer}
                </div>
              )}
            </form>
          </section>

          {/* Cloud Diagnostic History (Firestore) */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-blue-600" />
                  04. Cloud Diagnostic History
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Synced across devices under your Gmail account
                </p>
              </div>
              {!isSignedIn && (
                <button
                  type="button"
                  onClick={onSignInGmail}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Sign in with Gmail
                </button>
              )}
            </div>

            {savedLogs.length > 0 ? (
              <div className="divide-y divide-slate-100 text-xs">
                {savedLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        {log.errorCode} · {log.protocolProfile} · {log.packVoltage.toFixed(1)}V
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeRawHex(log.rawHex)}
                        className="text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
                      >
                        Load Frame
                      </button>
                    </div>
                    <p className="text-slate-600 line-clamp-2">{log.faultHypothesis}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-2">
                {isSignedIn
                  ? 'No diagnostic sessions saved yet. Click Analyze Snapshot above to save your first cloud report.'
                  : 'Sign in with Gmail to persist diagnostic runs across phone and desktop.'}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
