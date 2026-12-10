import React, { useState } from 'react';
import {
  FSM_STATES,
  FsmStateId,
  JULET_5PIN_SPECS,
  MOTOR_9PIN_CHECKS,
  PSettingSpec,
} from '../data/voltVogueData';
import { HardwareImage } from './HardwareImage';

interface IsolationViewProps {
  pinReadings: Record<number, string>;
  onChangePinReading: (pin: number, value: string) => void;
  pSettings: PSettingSpec[];
  onChangePSetting: (code: string, value: string) => void;
  activeFsmState: FsmStateId;
  onSelectFsmState: (state: FsmStateId) => void;
  onFeedToDiagnosis: () => void;
}

export const IsolationView: React.FC<IsolationViewProps> = ({
  pinReadings,
  onChangePinReading,
  pSettings,
  onChangePSetting,
  activeFsmState,
  onSelectFsmState,
  onFeedToDiagnosis,
}) => {
  const [selectedPin, setSelectedPin] = useState<number>(4);
  const [verifiedMotorChecks, setVerifiedMotorChecks] = useState<Record<string, boolean>>({});
  const [lastTransitionNote, setLastTransitionNote] = useState<string>(
    'Select a controller state or inject a fault trigger to observe how E0003 (0x03) and E0007 (0x07) latch.'
  );

  const activeStateSpec = FSM_STATES.find((s) => s.id === activeFsmState) ?? FSM_STATES[0];

  const triggerSimulation = (target: FsmStateId, note: string) => {
    onSelectFsmState(target);
    setLastTransitionNote(note);
  };

  const evaluatePinStatus = (pinNumber: number, rawVal: string) => {
    const spec = JULET_5PIN_SPECS.find((p) => p.pin === pinNumber);
    if (!spec) return { valid: false, label: 'Unknown' };
    const num = parseFloat(rawVal);
    if (Number.isNaN(num)) return { valid: false, label: '▲ Invalid' };
    if (num >= spec.expectedMinV && num <= spec.expectedMaxV) {
      return { valid: true, label: '● Nominal' };
    }
    return { valid: false, label: '▲ Out of Spec' };
  };

  const activePinSpec = JULET_5PIN_SPECS.find((p) => p.pin === selectedPin) ?? JULET_5PIN_SPECS[0];

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            E0007 &amp; E0003 Hardware Isolation Workbench
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-3xl">
            Separate E0003 (Hall / 5V sensor rail) from E0007 (motor phase / 9-pin connector) using FSM timing, 9-pin rear motor multimeter tests, JULET 5-pin UART voltages, and FT2040 48V P-settings.
          </p>
        </div>
        <button
          type="button"
          onClick={onFeedToDiagnosis}
          className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Send Readings to Gemini Diagnosis
        </button>
      </div>

      {/* 01. Finite State Machine */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              01. Controller Finite State Machine (FSM)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any state node or simulate an E0003 / E0007 fault trigger to isolate boot vs. load lockouts.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                triggerSimulation(
                  'BOOT_CHECK',
                  'BOOT_CHECK -> E0003 (0x03): Immediate fault at power-on points to 5V sensor rail pull-down or unplugged 9-pin Hall harness.'
                )
              }
              className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer"
            >
              Inject E0003 Boot Fault
            </button>
            <button
              type="button"
              onClick={() =>
                triggerSimulation(
                  'PAS_ACTIVE',
                  'PAS_ACTIVE -> E0007 (0x07): Fault tripping under 18A-22A motor load indicates oxidized 9-pin motor plug, phase open, or Hall dropout during rotation.'
                )
              }
              className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
            >
              Inject E0007 Load Fault
            </button>
            <button
              type="button"
              onClick={() =>
                triggerSimulation(
                  'IDLE',
                  'Controller reset to IDLE: 5V rail nominal, Hall bits valid, awaiting PAS or throttle.'
                )
              }
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              Power-Cycle Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {FSM_STATES.map((state) => {
            const isCurrent = state.id === activeFsmState;
            const isFault = state.id === 'FAULT_LOCKOUT';
            return (
              <button
                key={state.id}
                type="button"
                onClick={() => {
                  onSelectFsmState(state.id);
                  setLastTransitionNote(`Inspecting FSM state: ${state.title}`);
                }}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  isCurrent
                    ? isFault
                      ? 'border-rose-500 bg-rose-50/70'
                      : 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-mono text-slate-500">{state.id}</div>
                <div className="text-sm font-semibold text-slate-900 mt-1">{state.title}</div>
                <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">{state.summary}</p>
              </button>
            );
          })}
        </div>

        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="font-semibold text-slate-500 mb-1">Active Transition Log</div>
            <div className="text-slate-900 leading-relaxed">{lastTransitionNote}</div>
          </div>
          <div>
            <div className="font-semibold text-slate-500 mb-1">Entry Condition</div>
            <div className="text-slate-800 leading-relaxed">{activeStateSpec.entryCondition}</div>
          </div>
          <div>
            <div className="font-semibold text-slate-500 mb-1">E0003 / E0007 Signature</div>
            <div className="text-slate-900 leading-relaxed">{activeStateSpec.faultSignature}</div>
          </div>
        </div>
      </section>

      {/* 02. 9-Pin Rear Hub Motor Connector Multimeter Matrix (E0007 vs E0003) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              02. FT2040 9-Pin Rear Motor Plug Multimeter Checklist (E0007 vs. E0003)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Unplug the waterproof 9-pin Julet connector along the rear chainstay and inspect for pushed pins, moisture, or melted phase sockets before testing.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600">
            {Object.values(verifiedMotorChecks).filter(Boolean).length}/{MOTOR_9PIN_CHECKS.length} verified
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 pr-3">Done</th>
                <th className="py-2.5 pr-3">Connector Pins</th>
                <th className="py-2.5 pr-3">Signal &amp; Fault Link</th>
                <th className="py-2.5 pr-3">Expected Spec</th>
                <th className="py-2.5">Multimeter Procedure</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {MOTOR_9PIN_CHECKS.map((check) => {
                const isDone = Boolean(verifiedMotorChecks[check.pin]);
                return (
                  <tr key={check.pin} className={isDone ? 'bg-emerald-50/40' : 'hover:bg-slate-50'}>
                    <td className="py-3 pr-3 align-top">
                      <input
                        type="checkbox"
                        checked={isDone}
                        aria-label={`Mark ${check.signal} verified`}
                        onChange={(e) =>
                          setVerifiedMotorChecks((prev) => ({
                            ...prev,
                            [check.pin]: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 pr-3 align-top whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900">{check.pin}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{check.wireColor}</div>
                    </td>
                    <td className="py-3 pr-3 align-top whitespace-nowrap">
                      <div className="font-medium text-slate-900">{check.signal}</div>
                      <div className="text-[11px] font-mono text-rose-700 mt-0.5">{check.faultLink}</div>
                    </td>
                    <td className="py-3 pr-3 align-top font-mono tabular-nums text-slate-700 max-w-[220px]">
                      {check.expectedSpec}
                    </td>
                    <td className="py-3 align-top text-slate-600 leading-relaxed max-w-md">
                      {check.multimeterProcedure}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 03. JULET / Higo 5-Pin Connector & Multimeter Readings */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            03. JULET / Higo 5-Pin Display &amp; UART Pinout Matrix
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Record multimeter DC voltage readings relative to Pin 3 (Black GND) to detect dead 5V LDO rails or E0010 / E0030 UART communication faults.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center">
              <svg
                viewBox="0 0 240 240"
                className="w-52 h-52"
                role="img"
                aria-label="JULET 5-pin circular connector pinout diagram"
              >
                <circle cx="120" cy="120" r="96" fill="#0F172A" stroke="#334155" strokeWidth="4" />
                <circle cx="120" cy="120" r="78" fill="#1E293B" />
                <rect x="112" y="190" width="16" height="14" rx="2" fill="#94A3B8" />
                {[
                  { pin: 1, x: 120, y: 66, color: '#DC2626', label: '1 B+' },
                  { pin: 2, x: 170, y: 102, color: '#2563EB', label: '2 K' },
                  { pin: 3, x: 152, y: 158, color: '#0F172A', label: '3 GND' },
                  { pin: 4, x: 88, y: 158, color: '#16A34A', label: '4 TX' },
                  { pin: 5, x: 70, y: 102, color: '#D97706', label: '5 RX' },
                ].map((pt) => {
                  const isSel = selectedPin === pt.pin;
                  return (
                    <g
                      key={pt.pin}
                      onClick={() => setSelectedPin(pt.pin)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isSel ? 18 : 15}
                        fill={pt.color}
                        stroke={isSel ? '#FFFFFF' : '#CBD5E1'}
                        strokeWidth={isSel ? 3 : 1.5}
                      />
                      <text
                        x={pt.x}
                        y={pt.y + 4}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="700"
                      >
                        {pt.pin}
                      </text>
                    </g>
                  );
                })}
              </svg>
              <div className="mt-3 text-center">
                <div className="text-xs font-semibold text-slate-900">
                  Pin {activePinSpec.pin} · {activePinSpec.wireColor} ({activePinSpec.signal})
                </div>
                <p className="text-xs text-slate-600 mt-1 max-w-xs">{activePinSpec.testNote}</p>
              </div>
            </div>

            <HardwareImage
              src="/src/assets/images/julet_uart_harness_1794593868776.jpg"
              alt="5-pin waterproof JULET Higo connector next to USB-TTL UART adapter"
              fallbackTitle="JULET 5-Pin & USB-TTL UART Adapter"
              aspectClass="aspect-[4/3]"
            />
          </div>

          <div className="lg:col-span-7 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Pin</th>
                  <th className="py-2.5 pr-3">Signal</th>
                  <th className="py-2.5 pr-3">Expected Range</th>
                  <th className="py-2.5 pr-3">Measured (V)</th>
                  <th className="py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {JULET_5PIN_SPECS.map((spec) => {
                  const val = pinReadings[spec.pin] ?? spec.defaultMeasuredV;
                  const status = evaluatePinStatus(spec.pin, val);
                  return (
                    <tr
                      key={spec.pin}
                      onClick={() => setSelectedPin(spec.pin)}
                      className={`cursor-pointer transition-colors ${
                        selectedPin === spec.pin ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        P{spec.pin} ({spec.wireColor})
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-900">{spec.signal}</div>
                        <div className="text-[11px] text-slate-500">{spec.role}</div>
                      </td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {spec.expectedMinV.toFixed(1)}–{spec.expectedMaxV.toFixed(1)} V
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          type="text"
                          aria-label={`Measured voltage for Pin ${spec.pin}`}
                          value={val}
                          onChange={(e) => onChangePinReading(spec.pin, e.target.value)}
                          className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                        />
                      </td>
                      <td
                        className={`py-3 text-right font-medium whitespace-nowrap ${
                          status.valid ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {status.label}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 04. FT2040 48V P-Settings Audit */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            04. FT2040 48V Display P-Settings Audit
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Enter your handlebar LCD P-settings to verify voltage profile (P03), drive mode (P10), current limit (P14), and cutoff (P15) alignment.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 pr-3">Code</th>
                <th className="py-2.5 pr-3">Parameter &amp; Notes</th>
                <th className="py-2.5 pr-3">48V Spec</th>
                <th className="py-2.5 pr-3">Current Setting</th>
                <th className="py-2.5 pr-3">Fault Risk</th>
                <th className="py-2.5 text-right">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {pSettings.map((item) => {
                const aligned = item.currentMeasured.trim() === item.recommended48V;
                return (
                  <tr key={item.code} className="hover:bg-slate-50">
                    <td className="py-3 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {item.code}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-slate-500 max-w-lg">{item.description}</div>
                    </td>
                    <td className="py-3 pr-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {item.recommended48V}
                    </td>
                    <td className="py-3 pr-3">
                      <input
                        type="text"
                        aria-label={`Current setting for ${item.code}`}
                        value={item.currentMeasured}
                        onChange={(e) => onChangePSetting(item.code, e.target.value)}
                        className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                      />
                    </td>
                    <td
                      className={`py-3 pr-3 font-medium whitespace-nowrap ${
                        item.faultImpact === 'HIGH'
                          ? 'text-rose-700'
                          : item.faultImpact === 'MEDIUM'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {item.faultImpact}
                    </td>
                    <td
                      className={`py-3 text-right font-medium whitespace-nowrap ${
                        aligned ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {aligned ? '● Aligned' : '▲ Mismatch'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
