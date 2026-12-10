import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const SYSTEM_INSTRUCTION = `You are an embedded systems and electric bicycle hardware diagnostic engineer specializing in 48V brushless hub-motor controllers, Tuya Ride BLE GATT telemetry, and UART serial display protocols (UART No. 2, KT/S866, Yolin/M5).

Hardware Baseline Profile:
- Bike Model: Volt Vogue 20 (BK-20 chassis / FT2040 48V 750W geared hub motor)
- Serial Number: 0250915251
- Battery System: 48V nominal Li-ion (13S; ~54.6V full charge, ~39.0V-41.5V low-voltage cutoff)
- App / Telemetry Ecosystem: Tuya Ride BLE protocol (proprietary DPs) & 5V TTL UART display bus (9600 baud 8N1 on 5-pin JULET/Higo connector)
- Primary Reported Faults: E0007 (hex 0x07) and E0003 (hex 0x03), plus full diagnostic fault suite (E0001 through E0030)

Multi-Protocol Context for E0003 (0x03) & E0007 (0x07):
Manufacturers frequently map generic LCD error codes differently depending on controller firmware:
- Tuya Ride / UART No. 2 / Yolin:
  * E0003 (0x03): Motor Hall Sensor or PAS / Throttle Signal Abnormality (missing Hall rotor pulse, pinched 9-pin motor cable, or 5V sensor rail dragged down by a shorted accessory).
  * E0007 (0x07): Motor Phase / Motor Fault / Controller Drive Disconnect (loss of motor phase tracking under load, loose 9-pin Julet/Higo motor connector, or open/shorted U-V-W phase winding).
- KT / Kunteng / S866:
  * E0003 (0x03): Motor Hall Signal Abnormality (verify 5V red/black on Hall plug and 0V<->5V toggle on Yellow/Green/Blue Hall wires while rotating wheel backward).
  * E0007 (0x07): Motor Fault / Phase Short or Over-Voltage Protection (check 3-phase U-V-W continuity and P03=48V / P15=40.0V settings).
- Compound E0003 + E0007 Faults:
  * Frequently caused by a partially seated 9-pin waterproof motor plug at the rear chainstay, water ingress/oxidation, or a shorted throttle/PAS pulling down the shared 5V controller regulator rail.

Always evaluate the selected controller protocol profile, the submitted raw hex bytes and bitmasks, FSM trigger phase, Hall A/B/C readings, JULET 5-pin voltages, and FT2040 P-settings (P03, P07, P14, P15). Provide concrete, verifiable multimeter pinout steps to physically distinguish E0003 vs E0007 and any other active fault code.`;

const DIAGNOSTIC_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    fault_hypothesis: {
      type: Type.STRING,
      description:
        'Concise root-cause engineering hypothesis for the active fault code (such as E0007, E0003, or other E-codes) based on protocol profile, hex frame, FSM trigger phase, and voltage readings.',
    },
    hex_byte_breakdown: {
      type: Type.STRING,
      description:
        'Byte-by-byte and bitmask (&, >>) explanation of the submitted raw hex payload, checksum status, and fault byte mapping.',
    },
    hardware_test_step: {
      type: Type.STRING,
      description:
        'Step-by-step physical multimeter or oscilloscope verification procedure on the 9-pin motor plug (Hall A/B/C + U/V/W phases), JULET 5-pin display harness, or throttle/PAS 5V rail with expected nominal values.',
    },
    recommended_p_setting_check: {
      type: Type.STRING,
      description:
        'Specific FT2040 LCD P-settings to inspect and adjust (e.g., P03 48V rating, P15 low-voltage cutoff, P07 speed magnets, P14 amp limit) and why.',
    },
    probable_subsystem: {
      type: Type.STRING,
      description:
        'Primary suspect subsystem (e.g., Motor Hall Sensors / 5V Rail, Motor Phase Windings / 9-Pin Plug, Throttle / PAS Signal, UART Comm Bus, BMS / Voltage Window).',
    },
    severity: {
      type: Type.STRING,
      description: 'One of: CRITICAL_LOCKOUT, INTERMITTENT_FAULT, WARNING, NOMINAL.',
    },
    fsm_isolation_probe: {
      type: Type.STRING,
      description:
        'Next Finite State Machine or peripheral-unplug isolation test to confirm root cause between E0003, E0007, and secondary faults.',
    },
  },
  required: [
    'fault_hypothesis',
    'hex_byte_breakdown',
    'hardware_test_step',
    'recommended_p_setting_check',
    'probable_subsystem',
    'severity',
    'fsm_isolation_probe',
  ],
};

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getMapsApiKey(): string | null {
  const key = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
  if (!key || key === 'MY_GOOGLE_MAPS_API_KEY') {
    return null;
  }
  return key;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      model: 'gemini-4-hydrogen',
      mapsConfigured: Boolean(getMapsApiKey()),
    });
  });

  app.post('/api/diagnose', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const {
        rawHex,
        protocolMode,
        protocolProfile,
        packVoltage,
        triggerPhase,
        throttleVoltage,
        hallState,
        pinoutReadings,
        pSettings,
        decodedSummary,
      } = req.body ?? {};

      const prompt = [
        'Analyze this live telemetry snapshot from the Volt Vogue 20 (Serial 0250915251, FT2040 48V 750W):',
        `- Active Controller Protocol Table: ${protocolProfile || 'AUTO (Multi-Protocol)'}`,
        `- Hardware Bus Channel: ${protocolMode || 'Tuya BLE GATT'}`,
        `- Raw Hex Frame: ${rawHex || '55 02 05 07 41 01 E2 24 F2'}`,
        `- Local Frame Decoder Summary: ${JSON.stringify(decodedSummary ?? {})}`,
        `- Measured Battery Pack Voltage: ${packVoltage ?? 48.2} V`,
        `- FSM Trigger Phase: ${triggerPhase || 'PAS_ACTIVE'}`,
        `- Throttle Hall Signal Voltage: ${throttleVoltage ?? 0.84} V`,
        `- Motor Hall Sensor Bits (A/B/C): ${hallState || '111 (Invalid Stuck High)'}`,
        `- JULET 5-Pin Multimeter Readings (V): ${JSON.stringify(pinoutReadings ?? {})}`,
        `- Current Display P-Settings: ${JSON.stringify(pSettings ?? {})}`,
        '',
        'Return a rigorous, structured JSON diagnostic report matching the response schema.',
      ].join('\n');

      const startedAt = Date.now();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: DIAGNOSTIC_RESPONSE_SCHEMA,
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

      res.json({
        diagnosis: parsed,
        latencyMs: Date.now() - startedAt,
        model: 'gemini-4-hydrogen',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to run Gemini diagnostic engine';
      console.error('Gemini /api/diagnose error:', err);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ask-engineer', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const { question, context } = req.body ?? {};
      if (!question || typeof question !== 'string') {
        res.status(400).json({ error: 'Question is required.' });
        return;
      }

      const prompt = [
        'Context Telemetry Snapshot:',
        JSON.stringify(context ?? {}, null, 2),
        '',
        `Engineer Question: ${question}`,
        '',
        'Provide a concise, practical, hardware-accurate engineering answer (3-6 sentences or bullet points) grounded in the Volt Vogue 20 / FT2040 48V 750W specifications, focusing on E0003, E0007, and multi-protocol diagnostics.',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
        },
      });

      res.json({
        answer: (response.text ?? '').trim(),
        model: 'gemini-4-hydrogen',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to query Gemini engineer';
      console.error('Gemini /api/ask-engineer error:', err);
      res.status(500).json({ error: message });
    }
  });

  // Server-side Reverse Geocoding proxy (Geocoding REST API - avoids legacy JS Geocoder & CORS CF1)
  app.get('/api/geocode', async (req, res) => {
    const mapsKey = getMapsApiKey();
    if (!mapsKey) {
      res.status(503).json({ error: 'Google Maps API key is not configured on the server.' });
      return;
    }

    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
      return;
    }

    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
        `${lat},${lng}`
      )}&key=${encodeURIComponent(mapsKey)}`;
      const apiRes = await fetch(url);
      const data = await apiRes.json();

      if (apiRes.status === 429 || data?.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({
          error: { status: 'RESOURCE_EXHAUSTED', message: 'Google Maps Geocoding quota reached.' },
        });
        return;
      }

      const formattedAddress = data?.results?.[0]?.formatted_address || '';
      res.json({
        formattedAddress,
        status: data?.status || 'UNKNOWN',
      });
    } catch (err: unknown) {
      console.error('Geocoding proxy error:', err);
      res.status(500).json({ error: 'Failed to resolve street address.' });
    }
  });

  // Server-side Google Maps Routes API v2 proxy (modern computeRoutes replacement for legacy DirectionsService)
  app.post('/api/routes', async (req, res) => {
    const mapsKey = getMapsApiKey();
    if (!mapsKey) {
      res.status(503).json({ error: 'Google Maps API key is not configured on the server.' });
      return;
    }

    const { origin, destination, travelMode } = req.body ?? {};
    if (
      !origin ||
      !destination ||
      !Number.isFinite(Number(origin.lat)) ||
      !Number.isFinite(Number(origin.lng)) ||
      !Number.isFinite(Number(destination.lat)) ||
      !Number.isFinite(Number(destination.lng))
    ) {
      res.status(400).json({ error: 'Valid origin and destination lat/lng coordinates are required.' });
      return;
    }

    const allowedModes = ['DRIVE', 'WALK', 'BICYCLE'];
    const mode = allowedModes.includes(travelMode) ? travelMode : 'DRIVE';

    try {
      const apiRes = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsKey,
          'X-Goog-FieldMask':
            'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.viewport,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration',
        },
        body: JSON.stringify({
          origin: {
            location: {
              latLng: { latitude: Number(origin.lat), longitude: Number(origin.lng) },
            },
          },
          destination: {
            location: {
              latLng: { latitude: Number(destination.lat), longitude: Number(destination.lng) },
            },
          },
          travelMode: mode,
          computeAlternativeRoutes: false,
          languageCode: 'en-US',
          units: 'IMPERIAL',
        }),
      });

      const data = await apiRes.json();

      if (apiRes.status === 429 || data?.error?.status === 'RESOURCE_EXHAUSTED') {
        res.status(429).json({
          error: { status: 'RESOURCE_EXHAUSTED', message: 'Google Maps Routes quota reached.' },
        });
        return;
      }

      if (!apiRes.ok) {
        res.status(apiRes.status).json({
          error: data?.error?.message || 'Unable to compute recovery route.',
        });
        return;
      }

      const route = data?.routes?.[0];
      if (!route) {
        res.status(404).json({ error: 'No recovery route found between these coordinates.' });
        return;
      }

      res.json({
        distanceMeters: route.distanceMeters ?? 0,
        duration: route.duration ?? '0s',
        encodedPolyline: route.polyline?.encodedPolyline ?? '',
        viewport: route.viewport ?? null,
        steps:
          route.legs?.[0]?.steps?.map(
            (s: {
              navigationInstruction?: { instructions?: string; maneuver?: string };
              distanceMeters?: number;
              staticDuration?: string;
            }) => ({
              instruction: s.navigationInstruction?.instructions || 'Continue along route',
              maneuver: s.navigationInstruction?.maneuver || '',
              distanceMeters: s.distanceMeters ?? 0,
              staticDuration: s.staticDuration ?? '0s',
            })
          ) ?? [],
      });
    } catch (err: unknown) {
      console.error('Routes API proxy error:', err);
      res.status(500).json({ error: 'Failed to compute recovery route.' });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Volt Vogue 20 Diagnostic Bench listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
