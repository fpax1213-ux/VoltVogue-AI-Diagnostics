import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  AI_STUDIO_JSON_SCHEMA,
  AI_STUDIO_SYSTEM_INSTRUCTIONS,
  BIKE_PROFILE,
  FsmStateId,
} from '../data/voltVogueData';
import type { ProtocolProfileId } from '../firebase';

interface AiStudioViewProps {
  rawHex: string;
  protocolMode: string;
  protocolProfile: ProtocolProfileId;
  packVoltage: number;
  triggerPhase: FsmStateId;
  throttleVoltage: number;
  hallState: string;
}

export const AiStudioView: React.FC<AiStudioViewProps> = ({
  rawHex,
  protocolMode,
  protocolProfile,
  packVoltage,
  triggerPhase,
  throttleVoltage,
  hallState,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard errors in restricted frames
    }
  };

  const samplePayload = JSON.stringify(
    {
      model: 'gemini-4-hydrogen',
      bike_profile: {
        model: BIKE_PROFILE.model,
        system: BIKE_PROFILE.chassis,
        serial: BIKE_PROFILE.serial,
      },
      telemetry_snapshot: {
        protocol_channel: protocolMode,
        protocol_profile: protocolProfile,
        raw_hex: rawHex,
        pack_voltage_v: packVoltage,
        fsm_trigger_phase: triggerPhase,
        throttle_signal_v: throttleVoltage,
        hall_sensor_bits: hallState,
      },
    },
    null,
    2
  );

  const curlSnippet = `curl -X POST http://localhost:3000/api/diagnose \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify({
    rawHex,
    protocolMode,
    protocolProfile,
    packVoltage,
    triggerPhase,
    throttleVoltage,
    hallState,
  })}'`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Google AI Studio Configuration &amp; Structured Schema
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 max-w-3xl">
          Copy the grounded E0007 &amp; E0003 System Instructions and 4-field Structured Output JSON Schema directly into Google AI Studio, or test the live REST contract with your current Volt Vogue 20 telemetry.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                01. System Instructions (Hardware Grounding)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Serial {BIKE_PROFILE.serial} · FT2040 48V 750W · E0007 &amp; E0003 + Full Catalog
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('sys', AI_STUDIO_SYSTEM_INSTRUCTIONS)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId === 'sys' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedId === 'sys' ? 'Copied' : 'Copy Instructions'}
            </button>
          </div>
          <pre className="mt-4 p-4 bg-slate-900 text-slate-100 rounded-lg text-xs leading-relaxed overflow-x-auto font-mono whitespace-pre-wrap flex-1">
            {AI_STUDIO_SYSTEM_INSTRUCTIONS}
          </pre>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                02. Structured Output JSON Schema
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enforces deterministic fields for your Android app UI
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('schema', AI_STUDIO_JSON_SCHEMA)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId === 'schema' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedId === 'schema' ? 'Copied' : 'Copy Schema'}
            </button>
          </div>
          <pre className="mt-4 p-4 bg-slate-900 text-slate-100 rounded-lg text-xs leading-relaxed overflow-x-auto font-mono flex-1">
            {AI_STUDIO_JSON_SCHEMA}
          </pre>
        </section>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              03. Live Telemetry Request Contract
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generated from your active Diagnostics inputs · Ready for Android OkHttp or cURL testing
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy('curl', curlSnippet)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedId === 'curl' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedId === 'curl' ? 'Copied' : 'Copy cURL'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <div className="text-xs font-medium text-slate-500 mb-2">Structured Request Payload</div>
            <pre className="p-4 bg-slate-50 border border-slate-200 text-slate-800 rounded-lg text-xs leading-relaxed overflow-x-auto font-mono">
              {samplePayload}
            </pre>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 mb-2">Backend Endpoint Test Command</div>
            <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs leading-relaxed overflow-x-auto font-mono whitespace-pre-wrap">
              {curlSnippet}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
};
