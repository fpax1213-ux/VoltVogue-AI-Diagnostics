import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Terminal, Usb } from 'lucide-react';
import {
  generateKotlinBleScanner,
  generateKotlinGeminiClient,
  generateKotlinRemoteSecurityService,
  generateKotlinUartParser,
  parseTelemetryFrame,
} from '../data/voltVogueData';
import type { ProtocolProfileId } from '../firebase';

interface AndroidBridgeViewProps {
  rawHex: string;
  protocolProfile: ProtocolProfileId;
  onLoadHexToDiagnostics: (hex: string) => void;
}

type KotlinFileId = 'ble' | 'parser' | 'security' | 'gemini' | 'manifest';

interface CapturedPacket {
  id: number;
  timestamp: string;
  source: 'Web Serial' | 'Simulated UART' | 'BLE Sniffer';
  rawHex: string;
  errorCodeFormatted: string;
  errorHex: string;
  hasFault: boolean;
  voltageV: number | null;
  checksumValid: boolean;
}

const MANIFEST_XML = `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.voltvogue.diag">

    <!-- Android 12+ (API 31+) Bluetooth LE permissions -->
    <uses-permission android:name="android.permission.BLUETOOTH_SCAN" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />

    <!-- Location permission for BLE Last-Seen coordinates & Find-My-Bike recovery -->
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />

    <!-- Audio alarm permission for Find-My-Phone style remote speaker ring -->
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />

    <!-- USB-OTG Host Mode for direct 9600 baud 5V TTL UART cable -->
    <uses-feature android:name="android.hardware.usb.host" android:required="false" />
    <uses-permission android:name="android.permission.INTERNET" />

</manifest>`;

export const AndroidBridgeView: React.FC<AndroidBridgeViewProps> = ({
  rawHex,
  protocolProfile,
  onLoadHexToDiagnostics,
}) => {
  const [selectedFile, setSelectedFile] = useState<KotlinFileId>('ble');
  const [copied, setCopied] = useState(false);
  const [serialStatus, setSerialStatus] = useState<string>('Disconnected');
  const [serialError, setSerialError] = useState<string | null>(null);
  const [manualPacket, setManualPacket] = useState(rawHex);
  const [packetLog, setPacketLog] = useState<CapturedPacket[]>(() => {
    const initial = parseTelemetryFrame(rawHex, protocolProfile);
    return [
      {
        id: 1,
        timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
        source: 'BLE Sniffer',
        rawHex,
        errorCodeFormatted: initial.errorCodeFormatted,
        errorHex: initial.errorCodeHex,
        hasFault: initial.errorCodeDecimal !== 0,
        voltageV: initial.decodedVoltageV,
        checksumValid: initial.checksumValid,
      },
    ];
  });

  const fileMap = useMemo(
    () => ({
      ble: {
        filename: 'TuyaBleScanner.kt',
        subtitle: 'Android BluetoothGatt scanner, Tuya DP notifier & BLE immobilizer writer',
        content: generateKotlinBleScanner(),
      },
      parser: {
        filename: 'UartFrameParser.kt',
        subtitle: 'Bitmask (&, >>) & XOR checksum decoder for E0007 (0x07), E0003 (0x03) & full catalog',
        content: generateKotlinUartParser(rawHex),
      },
      security: {
        filename: 'RemoteSecurityService.kt',
        subtitle: 'Gmail Firestore listener for Find-My-Phone max-volume speaker ring & remote motor lock',
        content: generateKotlinRemoteSecurityService(),
      },
      gemini: {
        filename: 'GeminiDiagnosticClient.kt',
        subtitle: 'OkHttp client sending decoded telemetry to your structured output backend',
        content: generateKotlinGeminiClient(),
      },
      manifest: {
        filename: 'AndroidManifest.xml',
        subtitle: 'Required BLE Scan/Connect, GPS Location, Alarm Audio & USB-OTG permissions',
        content: MANIFEST_XML,
      },
    }),
    [rawHex]
  );

  const activeFile = fileMap[selectedFile];

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadCode = () => {
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const appendPacket = (hex: string, source: CapturedPacket['source']) => {
    const parsed = parseTelemetryFrame(hex, protocolProfile);
    setPacketLog((prev) => [
      {
        id: Date.now() + Math.floor(Math.random() * 1000),
        timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
        source,
        rawHex: hex,
        errorCodeFormatted: parsed.errorCodeFormatted,
        errorHex: parsed.errorCodeHex,
        hasFault: parsed.errorCodeDecimal !== 0,
        voltageV: parsed.decodedVoltageV,
        checksumValid: parsed.checksumValid,
      },
      ...prev.slice(0, 14),
    ]);
  };

  const handleConnectWebSerial = async () => {
    setSerialError(null);
    const nav = navigator as Navigator & {
      serial?: {
        requestPort: () => Promise<{
          open: (opts: { baudRate: number }) => Promise<void>;
          readable: ReadableStream<Uint8Array> | null;
        }>;
      };
    };

    if (!nav.serial) {
      setSerialError(
        'Web Serial API is unavailable in this browser or embedded iframe. Use Chrome desktop directly or inject packets below.'
      );
      return;
    }

    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 9600 });
      setSerialStatus('Connected (9600 baud 8N1)');
      const reader = port.readable?.getReader();
      if (!reader) return;

      const buffer: number[] = [];
      const readLoop = async () => {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            for (const b of value) {
              buffer.push(b);
            }
            if (buffer.length >= 9) {
              const slice = buffer.splice(0, 9);
              const hex = slice.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
              appendPacket(hex, 'Web Serial');
            }
          }
        }
      };
      readLoop().catch(() => {
        setSerialStatus('Disconnected');
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Serial connection canceled';
      setSerialError(msg);
      setSerialStatus('Disconnected');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Android Kotlin Bridge &amp; Remote Security Service
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 max-w-3xl">
          Production Kotlin modules for Tuya Ride BLE telemetry capture, 9600 baud UART frame parsing (E0007 / E0003), and Gmail-synced remote motor lock + Find-My-Phone speaker alarm.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'ble', label: 'TuyaBleScanner.kt' },
                  { id: 'parser', label: 'UartFrameParser.kt' },
                  { id: 'security', label: 'RemoteSecurity.kt' },
                  { id: 'gemini', label: 'GeminiClient.kt' },
                  { id: 'manifest', label: 'Manifest.xml' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedFile(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedFile === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownloadCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>

          <div className="mt-3 text-xs text-slate-500">
            {activeFile.filename} · {activeFile.subtitle}
          </div>

          <pre className="mt-3 p-4 bg-slate-900 text-slate-100 rounded-lg text-xs leading-relaxed overflow-x-auto max-h-[540px] font-mono">
            {activeFile.content}
          </pre>
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                UART / BLE Packet Stream Log
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Port state: {serialStatus}
              </p>
            </div>
            <button
              type="button"
              onClick={handleConnectWebSerial}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Usb className="w-3.5 h-3.5" />
              Connect USB-TTL
            </button>
          </div>

          {serialError && (
            <div className="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              {serialError}
            </div>
          )}

          <div className="mt-4">
            <label htmlFor="uart-inject" className="block text-xs font-medium text-slate-700 mb-1.5">
              Inject UART / BLE Hex Frame into Capture Log
            </label>
            <div className="flex gap-2">
              <input
                id="uart-inject"
                type="text"
                value={manualPacket}
                onChange={(e) => setManualPacket(e.target.value)}
                className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                placeholder="55 02 05 07 41 01 D8 24 ED"
              />
              <button
                type="button"
                onClick={() => appendPacket(manualPacket, 'Simulated UART')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5" />
                Capture
              </button>
            </div>
          </div>

          <div className="mt-5 flex-1 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Frame Bytes</th>
                  <th className="py-2 pr-3 text-right">Fault</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {packetLog.map((pkt) => (
                  <tr key={pkt.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {pkt.timestamp}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-900">
                      <div className="truncate max-w-[180px]" title={pkt.rawHex}>
                        {pkt.rawHex}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {pkt.source} · {pkt.voltageV !== null ? `${pkt.voltageV}V` : '--'} ·{' '}
                        {pkt.checksumValid ? 'CRC OK' : 'CRC Bad'}
                      </div>
                    </td>
                    <td
                      className={`py-2.5 pr-3 font-mono tabular-nums text-right font-medium whitespace-nowrap ${
                        pkt.hasFault ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {pkt.errorCodeFormatted} ({pkt.errorHex})
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onLoadHexToDiagnostics(pkt.rawHex)}
                        className="text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
