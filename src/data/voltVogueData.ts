import type { ProtocolProfileId } from '../firebase';

export type FsmStateId =
  | 'BOOT_CHECK'
  | 'IDLE'
  | 'PAS_ACTIVE'
  | 'THROTTLE_OVERRIDE'
  | 'FAULT_LOCKOUT';

export interface TelemetryPreset {
  id: string;
  code: string;
  label: string;
  protocolMode: 'Tuya BLE GATT' | 'UART 9600 5V TTL';
  rawHex: string;
  packVoltage: number;
  triggerPhase: FsmStateId;
  throttleVoltage: number;
  hallState: string;
  notes: string;
}

export interface FaultCatalogEntry {
  code: string;
  hexByte: string;
  decimalByte: number;
  isPrimaryActive?: boolean;
  category: 'Motor & Hall' | 'Sensor & Input' | 'Power & BMS' | 'Communication';
  severity: 'CRITICAL_LOCKOUT' | 'INTERMITTENT_FAULT' | 'WARNING';
  tuyaUart2Meaning: string;
  ktS866Meaning: string;
  yolinM5Meaning: string;
  multimeterTest: string;
  pSettingCheck: string;
  sampleFrameHex: string;
  sampleTriggerPhase: FsmStateId;
  sampleHallState: string;
}

export interface DecodedByte {
  index: number;
  hex: string;
  decimal: number;
  binary: string;
  field: string;
  interpretation: string;
  isFaultByte?: boolean;
}

export interface StatusFlagBit {
  bit: number;
  mask: string;
  label: string;
  active: boolean;
}

export interface DecodedFrameResult {
  validFormat: boolean;
  bytes: DecodedByte[];
  headerLabel: string;
  commandHex: string;
  payloadLength: number;
  errorCodeDecimal: number;
  errorCodeHex: string;
  errorCodeFormatted: string;
  faultMeaning: string;
  isPrimaryFault: boolean;
  statusByteHex: string;
  statusFlags: StatusFlagBit[];
  decodedVoltageV: number | null;
  decodedCurrentA: number | null;
  expectedChecksumHex: string;
  actualChecksumHex: string;
  checksumValid: boolean;
  parseError?: string;
}

export interface JuletPinSpec {
  pin: number;
  wireColor: string;
  colorHex: string;
  signal: string;
  role: string;
  expectedMinV: number;
  expectedMaxV: number;
  defaultMeasuredV: string;
  testNote: string;
}

export interface MotorPinSpec {
  pin: string;
  wireColor: string;
  signal: string;
  faultLink: 'E0003' | 'E0007' | 'E0003 + E0007';
  expectedSpec: string;
  multimeterProcedure: string;
}

export interface PSettingSpec {
  code: string;
  name: string;
  factoryDefault: string;
  recommended48V: string;
  currentMeasured: string;
  faultImpact: 'HIGH' | 'MEDIUM' | 'LOW';
  description: string;
}

export const BIKE_PROFILE = {
  model: 'Volt Vogue 20',
  chassis: 'BK-20 / FT2040 48V 750W',
  serial: '0250915251',
  protocol: 'Tuya Ride BLE / 9600 Baud 5V TTL UART',
  activeFaults: 'E0007 & E0003',
};

export const PROTOCOL_PROFILES: {
  id: ProtocolProfileId;
  label: string;
  shortLabel: string;
  e0003Summary: string;
  e0007Summary: string;
}[] = [
  {
    id: 'AUTO',
    label: 'Auto / Multi-Protocol (Verify via Multimeter)',
    shortLabel: 'Auto Multi-Protocol',
    e0003Summary: 'Hall Sensor or PAS/Throttle 5V Signal Abnormality',
    e0007Summary: 'Motor Phase / Drive Disconnect or Hall Tracking Loss',
  },
  {
    id: 'TUYA_UART2',
    label: 'Tuya Ride / UART No. 2 Standard',
    shortLabel: 'Tuya / UART No. 2',
    e0003Summary: 'Motor Hall Sensor / PAS Sensor Abnormality',
    e0007Summary: 'Motor Fault / Phase Loss / Controller Disconnect',
  },
  {
    id: 'KT_S866',
    label: 'KT / Kunteng / S866 Display Protocol',
    shortLabel: 'KT / S866',
    e0003Summary: 'Motor Hall Signal Abnormality (Check 5V + A/B/C toggle)',
    e0007Summary: 'Motor Phase Short / Controller Output or Over-Voltage',
  },
  {
    id: 'YOLIN_M5',
    label: 'Yolin / M5 / Generic 4-Digit LCD',
    shortLabel: 'Yolin / M5',
    e0003Summary: 'Controller / Motor Hall Feedback Failure',
    e0007Summary: 'Motor Phase Wire Open or Severed Axle Cable',
  },
];

function computeXorFrame(bytesWithoutChecksum: number[]): string {
  let xor = 0;
  for (const b of bytesWithoutChecksum) {
    xor ^= b & 0xff;
  }
  return [...bytesWithoutChecksum, xor]
    .map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

export const FAULT_CATALOG: FaultCatalogEntry[] = [
  {
    code: 'E0007',
    hexByte: '0x07',
    decimalByte: 7,
    isPrimaryActive: true,
    category: 'Motor & Hall',
    severity: 'CRITICAL_LOCKOUT',
    tuyaUart2Meaning: 'Motor Fault / Phase Drive Loss / Controller-to-Motor Disconnect',
    ktS866Meaning: 'Motor Phase Short / High Current Output Fault',
    yolinM5Meaning: 'Motor Phase Wire Open or Rear Axle Cable Pinch',
    multimeterTest:
      'Power off & unplug 9-pin motor cable. Measure resistance across Yellow-Green, Green-Blue, Blue-Yellow phase pins (expect balanced 0.2-1.2 ohm; open OL or dead short = E0007). Reseat connector aligning arrows firmly.',
    pSettingCheck: 'Verify P14 current limit (18-22A for 750W 48V) and P07 speed sensor magnets (6).',
    sampleFrameHex: computeXorFrame([0x55, 0x02, 0x05, 0x07, 0x41, 0x01, 0xe2, 0x24]),
    sampleTriggerPhase: 'PAS_ACTIVE',
    sampleHallState: '111 (Invalid Stuck High)',
  },
  {
    code: 'E0003',
    hexByte: '0x03',
    decimalByte: 3,
    isPrimaryActive: true,
    category: 'Motor & Hall',
    severity: 'CRITICAL_LOCKOUT',
    tuyaUart2Meaning: 'Motor Hall Sensor or PAS / Throttle Signal Abnormality',
    ktS866Meaning: 'Motor Hall Sensor Feedback Failure',
    yolinM5Meaning: 'Hall Sensor 5V Rail Drop or Pinched Sensor Wire',
    multimeterTest:
      'Power on & probe thin Red (+5V) to Black (GND) on motor Hall plug (expect 4.5-5.0V). Rotate rear wheel slowly backward while probing Yellow, Green, Blue Hall wires — each MUST toggle cleanly between ~0.1V and ~4.8V.',
    pSettingCheck: 'Verify P07 magnet count and unplug throttle/PAS one by one to rule out 5V rail drag.',
    sampleFrameHex: computeXorFrame([0x55, 0x02, 0x05, 0x03, 0x41, 0x01, 0xe4, 0x00]),
    sampleTriggerPhase: 'BOOT_CHECK',
    sampleHallState: '000 (Invalid Open/5V Loss)',
  },
  {
    code: 'E0001',
    hexByte: '0x01',
    decimalByte: 1,
    category: 'Power & BMS',
    severity: 'WARNING',
    tuyaUart2Meaning: 'Controller Current / Phase Over-Current Warning',
    ktS866Meaning: 'Throttle Abnormality at Power-On',
    yolinM5Meaning: 'Current Protection Triggered',
    multimeterTest: 'Check throttle resting output (expect 0.80-0.90V) and battery sag under load.',
    pSettingCheck: 'Check P14 current ceiling (<= 22A).',
    sampleFrameHex: computeXorFrame([0x3a, 0x02, 0x05, 0x01, 0x05, 0x01, 0xd8, 0x2c]),
    sampleTriggerPhase: 'THROTTLE_OVERRIDE',
    sampleHallState: '101 (Valid 120°)',
  },
  {
    code: 'E0002',
    hexByte: '0x02',
    decimalByte: 2,
    category: 'Sensor & Input',
    severity: 'WARNING',
    tuyaUart2Meaning: 'Brake Lever Cutout Stuck Active at Boot',
    ktS866Meaning: 'Brake Sensor Fault',
    yolinM5Meaning: 'E-Brake Switch Engaged During Self-Check',
    multimeterTest: 'Unplug left and right 2-pin Julet brake sensors individually; measure continuity across pins when lever is released.',
    pSettingCheck: 'No P-setting override; clear mechanical lever bind.',
    sampleFrameHex: computeXorFrame([0x3a, 0x02, 0x05, 0x02, 0x21, 0x01, 0xe8, 0x00]),
    sampleTriggerPhase: 'BOOT_CHECK',
    sampleHallState: '100 (Valid 120°)',
  },
  {
    code: 'E0004',
    hexByte: '0x04',
    decimalByte: 4,
    category: 'Sensor & Input',
    severity: 'INTERMITTENT_FAULT',
    tuyaUart2Meaning: 'Throttle Signal Out-of-Range / Not Returned to Zero',
    ktS866Meaning: 'Throttle Hall Sensor Fault',
    yolinM5Meaning: 'Throttle Signal Shorted High (>1.2V at Boot)',
    multimeterTest: 'Probe 3-pin throttle plug: Red-Black = 5.0V; Signal-Black = 0.84V at rest, sweeping smoothly to 4.2V at full twist.',
    pSettingCheck: 'Check P10 drive mode (0=PAS, 1=Throttle, 2=Both).',
    sampleFrameHex: computeXorFrame([0x55, 0x02, 0x05, 0x04, 0x05, 0x01, 0xe6, 0x00]),
    sampleTriggerPhase: 'BOOT_CHECK',
    sampleHallState: '101 (Valid 120°)',
  },
  {
    code: 'E0006',
    hexByte: '0x06',
    decimalByte: 6,
    category: 'Power & BMS',
    severity: 'CRITICAL_LOCKOUT',
    tuyaUart2Meaning: 'Battery Under-Voltage Protection (LVC Trip)',
    ktS866Meaning: 'Motor / Controller Low Voltage Cutoff',
    yolinM5Meaning: 'Battery Voltage Below P15 Threshold',
    multimeterTest: 'Measure B+ to GND on JULET Pin 1 & 3 (48V 13S pack must be >41.0V resting; 54.6V full).',
    pSettingCheck: 'Verify P03 = 48V and P15 = 39.0-40.0V.',
    sampleFrameHex: computeXorFrame([0x55, 0x02, 0x05, 0x06, 0x11, 0x01, 0x86, 0x02]),
    sampleTriggerPhase: 'PAS_ACTIVE',
    sampleHallState: '010 (Valid 120°)',
  },
  {
    code: 'E0008',
    hexByte: '0x08',
    decimalByte: 8,
    category: 'Sensor & Input',
    severity: 'CRITICAL_LOCKOUT',
    tuyaUart2Meaning: 'Throttle / Twist-Grip Hall Failure',
    ktS866Meaning: 'Motor Hall Sensor Failure (Alternate Firmware)',
    yolinM5Meaning: 'Throttle Open Circuit (<0.4V Signal)',
    multimeterTest: 'Unplug throttle connector and reboot bike; if E0008 clears on PAS, replace throttle Hall assembly.',
    pSettingCheck: 'Check P10 = 2 (PAS + Throttle).',
    sampleFrameHex: computeXorFrame([0x55, 0x02, 0x05, 0x08, 0x05, 0x01, 0xe2, 0x00]),
    sampleTriggerPhase: 'THROTTLE_OVERRIDE',
    sampleHallState: '101 (Valid 120°)',
  },
  {
    code: 'E0009',
    hexByte: '0x09',
    decimalByte: 9,
    category: 'Power & BMS',
    severity: 'CRITICAL_LOCKOUT',
    tuyaUart2Meaning: 'Controller Internal MOSFET / Power Stage Fault',
    ktS866Meaning: 'Controller MOSFET Short Circuit',
    yolinM5Meaning: 'Controller Self-Test Failure',
    multimeterTest: 'Disconnect battery; diode-test each phase wire (U/V/W) to controller B+ and GND. Expect 0.4-0.6V drop; 0.0V = blown MOSFET.',
    pSettingCheck: 'Check P03 voltage profile & P14 current limit after controller replacement.',
    sampleFrameHex: computeXorFrame([0x3a, 0x02, 0x05, 0x09, 0x41, 0x01, 0xe0, 0x00]),
    sampleTriggerPhase: 'BOOT_CHECK',
    sampleHallState: '101 (Valid 120°)',
  },
  {
    code: 'E0010',
    hexByte: '0x0A',
    decimalByte: 10,
    category: 'Communication',
    severity: 'CRITICAL_LOCKOUT',
    tuyaUart2Meaning: 'Display UART Receive (RX) Communication Timeout',
    ktS866Meaning: 'Display Receive Failure (Controller -> LCD)',
    yolinM5Meaning: 'Serial Bus RX Line Open / Broken',
    multimeterTest: 'Probe JULET Pin 4 (Green TX) and Pin 5 (Yellow RX) to Pin 3 (Black GND); expect 3.3-5.0V idle pulses.',
    pSettingCheck: 'Check display protocol setting (if exposed in hidden menu) and inspect handlebar stem pinch.',
    sampleFrameHex: computeXorFrame([0x3a, 0x02, 0x05, 0x0a, 0x09, 0x01, 0xe2, 0x00]),
    sampleTriggerPhase: 'IDLE',
    sampleHallState: '100 (Valid 120°)',
  },
  {
    code: 'E0011',
    hexByte: '0x0B',
    decimalByte: 11,
    category: 'Communication',
    severity: 'CRITICAL_LOCKOUT',
    tuyaUart2Meaning: 'Display UART Transmit (TX) Failure',
    ktS866Meaning: 'Controller Temperature Sensor / TX Fault',
    yolinM5Meaning: 'Serial TX Line Shorted to Ground',
    multimeterTest: 'Check JULET Pin 5 (Yellow) continuity from display plug to controller PCB.',
    pSettingCheck: 'Hard power-cycle battery for 15 seconds to reset UART transceiver.',
    sampleFrameHex: computeXorFrame([0x3a, 0x02, 0x05, 0x0b, 0x09, 0x01, 0xe2, 0x00]),
    sampleTriggerPhase: 'IDLE',
    sampleHallState: '100 (Valid 120°)',
  },
  {
    code: 'E0021',
    hexByte: '0x15',
    decimalByte: 21,
    category: 'Sensor & Input',
    severity: 'INTERMITTENT_FAULT',
    tuyaUart2Meaning: 'Speed Sensor / Wheel RPM Signal Missing',
    ktS866Meaning: 'Current Sensor Calibration Offset',
    yolinM5Meaning: 'External / Internal Speed Sensor Signal Dropout',
    multimeterTest: 'Spin rear wheel and inspect white speed sensor wire on 9-pin motor plug for pulsing 0-5V signal.',
    pSettingCheck: 'Verify P06 = 20.0 in and P07 = 1 or 6 speed magnets.',
    sampleFrameHex: computeXorFrame([0x55, 0x02, 0x05, 0x15, 0x03, 0x01, 0xe0, 0x0c]),
    sampleTriggerPhase: 'PAS_ACTIVE',
    sampleHallState: '101 (Valid 120°)',
  },
  {
    code: 'E0024',
    hexByte: '0x18',
    decimalByte: 24,
    category: 'Motor & Hall',
    severity: 'CRITICAL_LOCKOUT',
    tuyaUart2Meaning: 'Motor Hall Signal Dropout Under Load (Bafang/UART2 Alt)',
    ktS866Meaning: 'Motor Hall Wiring Fault',
    yolinM5Meaning: 'Hall Feedback Mismatch with Phase Timing',
    multimeterTest: 'Same 9-pin Hall probe as E0003; also perform wiggle test on rear chainstay cable while rotating wheel.',
    pSettingCheck: 'Verify P07 magnet ratio matches FT2040 geared hub.',
    sampleFrameHex: computeXorFrame([0x55, 0x02, 0x05, 0x18, 0x41, 0x01, 0xdc, 0x18]),
    sampleTriggerPhase: 'PAS_ACTIVE',
    sampleHallState: '111 (Invalid Stuck High)',
  },
  {
    code: 'E0030',
    hexByte: '0x1E',
    decimalByte: 30,
    category: 'Communication',
    severity: 'CRITICAL_LOCKOUT',
    tuyaUart2Meaning: 'Bi-Directional Controller <-> Display / BMS Comm Fault',
    ktS866Meaning: 'UART Handshake Timeout (No Telemetry Frames)',
    yolinM5Meaning: 'Communication Loss Between Display & Controller',
    multimeterTest: 'Verify JULET Pin 1 (48V), Pin 2 (Key 48V), Pin 4/5 (3.3-5.0V TX/RX). Tap TX/RX at 9600 baud with USB-TTL to see which side stopped transmitting.',
    pSettingCheck: 'Verify P03 = 48V; perform 15-second capacitor drain reset.',
    sampleFrameHex: computeXorFrame([0x3a, 0x02, 0x05, 0x1e, 0x09, 0x01, 0xe2, 0x00]),
    sampleTriggerPhase: 'IDLE',
    sampleHallState: '101 (Valid 120°)',
  },
];

export const TELEMETRY_PRESETS: TelemetryPreset[] = [
  {
    id: 'e0007_motor_phase',
    code: 'E0007',
    label: 'E0007 Motor / Phase Tracking Fault (0x07)',
    protocolMode: 'Tuya BLE GATT',
    rawHex: computeXorFrame([0x55, 0x02, 0x05, 0x07, 0x41, 0x01, 0xd8, 0x24]),
    packVoltage: 47.2,
    triggerPhase: 'PAS_ACTIVE',
    throttleVoltage: 0.85,
    hallState: '111 (Invalid Stuck High)',
    notes: 'Primary active fault E0007: trips under 18A motor load; suspect 9-pin motor plug oxidation, phase open, or Hall dropout.',
  },
  {
    id: 'e0003_hall_sensor',
    code: 'E0003',
    label: 'E0003 Hall / Sensor 5V Rail Fault (0x03)',
    protocolMode: 'UART 9600 5V TTL',
    rawHex: computeXorFrame([0x3a, 0x02, 0x05, 0x03, 0x41, 0x01, 0xe4, 0x00]),
    packVoltage: 48.4,
    triggerPhase: 'BOOT_CHECK',
    throttleVoltage: 0.12,
    hallState: '000 (Invalid Open/5V Loss)',
    notes: 'Primary active fault E0003: fires at boot with Hall bits 000 and throttle at 0.12V — strong signature of 5V sensor rail pull-down or pinched Hall wire.',
  },
  {
    id: 'e0007_e0003_compound',
    code: 'E0007',
    label: 'Compound E0007 + E0003 (Loose 9-Pin Plug)',
    protocolMode: 'Tuya BLE GATT',
    rawHex: computeXorFrame([0x55, 0x02, 0x05, 0x07, 0x49, 0x01, 0xe2, 0x04]),
    packVoltage: 48.2,
    triggerPhase: 'THROTTLE_OVERRIDE',
    throttleVoltage: 1.45,
    hallState: '000 (Invalid Open/5V Loss)',
    notes: 'Alternating E0003 and E0007 when applying throttle — classic loose/corroded rear chainstay 9-pin Julet motor connector.',
  },
  {
    id: 'e0030_uart_comm',
    code: 'E0030',
    label: 'E0030 UART / BMS Comm Timeout (0x1E)',
    protocolMode: 'UART 9600 5V TTL',
    rawHex: computeXorFrame([0x3a, 0x02, 0x05, 0x1e, 0x09, 0x01, 0xe2, 0x00]),
    packVoltage: 48.2,
    triggerPhase: 'IDLE',
    throttleVoltage: 0.84,
    hallState: '101 (Valid 120°)',
    notes: 'Display-to-controller serial timeout at 9600 baud; inspect JULET Pin 4 (Green TX) and Pin 5 (Yellow RX).',
  },
  {
    id: 'nominal_idle',
    code: 'E0000',
    label: 'Nominal Idle Heartbeat (0x00)',
    protocolMode: 'UART 9600 5V TTL',
    rawHex: computeXorFrame([0x3a, 0x11, 0x05, 0x00, 0x80, 0x02, 0x10, 0x00]),
    packVoltage: 52.8,
    triggerPhase: 'IDLE',
    throttleVoltage: 0.84,
    hallState: '100 (Valid 120°)',
    notes: 'Healthy controller idle baseline at 52.8V with bit 7 ready flag set and zero active faults.',
  },
];

const STATUS_BIT_LABELS: { bit: number; label: string }[] = [
  { bit: 0, label: 'Fault Lockout Active' },
  { bit: 1, label: 'PAS Cadence Active' },
  { bit: 2, label: 'Throttle Override Active' },
  { bit: 3, label: 'UART / BMS Comm Timeout' },
  { bit: 4, label: 'Voltage Window Threshold Flag' },
  { bit: 5, label: 'Brake Cutout Engaged' },
  { bit: 6, label: 'Motor Hall / Phase Anomaly Flag' },
  { bit: 7, label: 'Controller Ready / Armed' },
];

export function lookupFaultMeaning(errorCodeDecimal: number, profile: ProtocolProfileId): string {
  if (errorCodeDecimal === 0) return 'Nominal — No Active Fault';
  const entry = FAULT_CATALOG.find((f) => f.decimalByte === errorCodeDecimal);
  if (!entry) {
    return `Extended Controller Code E${String(errorCodeDecimal).padStart(4, '0')} (0x${errorCodeDecimal
      .toString(16)
      .toUpperCase()
      .padStart(2, '0')})`;
  }
  if (profile === 'KT_S866') return entry.ktS866Meaning;
  if (profile === 'YOLIN_M5') return entry.yolinM5Meaning;
  if (profile === 'TUYA_UART2') return entry.tuyaUart2Meaning;
  return `${entry.tuyaUart2Meaning} (KT: ${entry.ktS866Meaning})`;
}

export function parseTelemetryFrame(
  rawHex: string,
  protocolProfile: ProtocolProfileId = 'AUTO'
): DecodedFrameResult {
  const tokens = rawHex
    .trim()
    .replace(/0x/gi, '')
    .split(/[\s,;:-]+/)
    .filter(Boolean);

  if (tokens.length < 6) {
    return {
      validFormat: false,
      bytes: [],
      headerLabel: 'Invalid',
      commandHex: '--',
      payloadLength: 0,
      errorCodeDecimal: 0,
      errorCodeHex: '--',
      errorCodeFormatted: '--',
      faultMeaning: 'Incomplete frame',
      isPrimaryFault: false,
      statusByteHex: '--',
      statusFlags: STATUS_BIT_LABELS.map((b) => ({
        bit: b.bit,
        mask: `1 << ${b.bit}`,
        label: b.label,
        active: false,
      })),
      decodedVoltageV: null,
      decodedCurrentA: null,
      expectedChecksumHex: '--',
      actualChecksumHex: '--',
      checksumValid: false,
      parseError: 'Enter at least 6 hex bytes (e.g. 55 02 05 07 41 01 D8 24 ED).',
    };
  }

  const nums: number[] = [];
  for (const tok of tokens) {
    if (!/^[0-9a-fA-F]{1,2}$/.test(tok)) {
      return {
        validFormat: false,
        bytes: [],
        headerLabel: 'Invalid Byte',
        commandHex: '--',
        payloadLength: 0,
        errorCodeDecimal: 0,
        errorCodeHex: '--',
        errorCodeFormatted: '--',
        faultMeaning: 'Parse error',
        isPrimaryFault: false,
        statusByteHex: '--',
        statusFlags: STATUS_BIT_LABELS.map((b) => ({
          bit: b.bit,
          mask: `1 << ${b.bit}`,
          label: b.label,
          active: false,
        })),
        decodedVoltageV: null,
        decodedCurrentA: null,
        expectedChecksumHex: '--',
        actualChecksumHex: '--',
        checksumValid: false,
        parseError: `Invalid hex token "${tok}". Use 2-digit hex bytes separated by spaces.`,
      };
    }
    nums.push(parseInt(tok, 16));
  }

  const toHex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, '0')}`;
  const toBin = (n: number) => n.toString(2).padStart(8, '0');

  const header = nums[0];
  const headerLabel =
    header === 0x55
      ? '0x55 (Tuya DP Frame)'
      : header === 0x3a
        ? '0x3A (UART Controller Frame)'
        : `${toHex(header)} (Custom Header)`;

  const cmd = nums[1];
  const len = nums[2];
  const errCode = nums[3] ?? 0;
  const statusByte = nums[4] ?? 0;
  const errorCodeFormatted = `E${String(errCode).padStart(4, '0')}`;
  const faultMeaning = lookupFaultMeaning(errCode, protocolProfile);

  let decodedVoltageV: number | null = null;
  if (nums.length >= 7) {
    const rawV = ((nums[5] & 0xff) << 8) | (nums[6] & 0xff);
    decodedVoltageV = Number((rawV / 10).toFixed(1));
  }

  let decodedCurrentA: number | null = null;
  if (nums.length >= 8) {
    decodedCurrentA = Number((nums[7] * 0.5).toFixed(1));
  }

  let xorCalc = 0;
  for (let i = 0; i < nums.length - 1; i++) {
    xorCalc ^= nums[i];
  }
  const actualChecksum = nums[nums.length - 1];
  const checksumValid = xorCalc === actualChecksum;

  const statusFlags: StatusFlagBit[] = STATUS_BIT_LABELS.map((item) => ({
    bit: item.bit,
    mask: `(status >> ${item.bit}) & 1`,
    label: item.label,
    active: ((statusByte >> item.bit) & 0x01) === 1,
  }));

  const bytes: DecodedByte[] = nums.map((val, index) => {
    let field = `Payload[${index - 3}]`;
    let interpretation = `Data byte ${val}`;
    let isFaultByte = false;

    if (index === 0) {
      field = 'Header';
      interpretation = headerLabel;
    } else if (index === 1) {
      field = 'Command';
      interpretation =
        cmd === 0x02
          ? 'Telemetry Fault Packet'
          : cmd === 0x03
            ? 'Tuya DP Report'
            : cmd === 0x11
              ? 'Controller Heartbeat'
              : 'Extended Command';
    } else if (index === 2) {
      field = 'Length';
      interpretation = `${val} payload bytes`;
    } else if (index === 3) {
      field = 'Fault Code';
      isFaultByte = val !== 0;
      interpretation =
        val === 0
          ? 'Nominal (E0000)'
          : `${errorCodeFormatted} (${toHex(val)}) — ${faultMeaning}`;
    } else if (index === 4) {
      field = 'Status Mask';
      const activeNames = statusFlags.filter((f) => f.active).map((f) => `B${f.bit}`);
      interpretation = activeNames.length ? `Active bits: ${activeNames.join(', ')}` : 'All status bits 0';
    } else if (index === 5 && nums.length >= 7) {
      field = 'Voltage MSB';
      interpretation = `High byte ((${toHex(val)} << 8) | ${toHex(nums[6])}) / 10`;
    } else if (index === 6 && nums.length >= 7) {
      field = 'Voltage LSB';
      interpretation = `Pack voltage = ${decodedVoltageV} V`;
    } else if (index === 7 && nums.length >= 9) {
      field = 'Current Draw';
      interpretation = `${val} × 0.5A = ${decodedCurrentA} A`;
    } else if (index === nums.length - 1) {
      field = 'XOR Checksum';
      interpretation = checksumValid
        ? `Valid (matches ${toHex(xorCalc)})`
        : `Mismatch (expected ${toHex(xorCalc)})`;
    }

    return {
      index,
      hex: toHex(val),
      decimal: val,
      binary: toBin(val),
      field,
      interpretation,
      isFaultByte,
    };
  });

  return {
    validFormat: true,
    bytes,
    headerLabel,
    commandHex: toHex(cmd),
    payloadLength: len,
    errorCodeDecimal: errCode,
    errorCodeHex: toHex(errCode),
    errorCodeFormatted,
    faultMeaning,
    isPrimaryFault: errCode === 3 || errCode === 7,
    statusByteHex: toHex(statusByte),
    statusFlags,
    decodedVoltageV,
    decodedCurrentA,
    expectedChecksumHex: toHex(xorCalc),
    actualChecksumHex: toHex(actualChecksum),
    checksumValid,
  };
}

export const FSM_STATES: {
  id: FsmStateId;
  title: string;
  summary: string;
  entryCondition: string;
  faultSignature: string;
}[] = [
  {
    id: 'BOOT_CHECK',
    title: '01. Boot Self-Check',
    summary: 'Controller boots 5V rail, samples throttle rest voltage, checks Hall A/B/C pull-ups, and handshakes with display.',
    entryCondition: 'Key-switch / K line reaches 48V pack potential.',
    faultSignature: 'Immediate E0003 at boot strongly indicates 5V sensor rail collapse (shorted throttle/PAS) or disconnected 9-pin Hall plug.',
  },
  {
    id: 'IDLE',
    title: '02. Idle Armed',
    summary: 'Controller ready bit (Bit 7) is high; phase MOSFETs remain inhibited awaiting PAS cadence or throttle.',
    entryCondition: 'Self-check passes within 400ms.',
    faultSignature: 'E0010 / E0030 after 3-10s in IDLE indicates UART RX/TX packet timeout between display and FT2040 controller.',
  },
  {
    id: 'PAS_ACTIVE',
    title: '03. PAS Active',
    summary: 'Pedal Assist cadence pulses drive proportional PWM current to the FT2040 750W geared hub.',
    entryCondition: 'PAS pulse train detected & brake cutout high.',
    faultSignature: 'E0007 firing under PAS torque indicates motor phase dropout, oxidized 9-pin connector, or Hall loss during rotation.',
  },
  {
    id: 'THROTTLE_OVERRIDE',
    title: '04. Throttle Override',
    summary: 'Linear Hall throttle (0.84V-4.20V) commands peak phase current up to controller P14 amp limit.',
    entryCondition: 'Throttle signal rises above 1.15V deadband.',
    faultSignature: 'E0007 or E0003 right on throttle twist points to phase-short overcurrent, pinched axle exit wire, or Hall sensor drop.',
  },
  {
    id: 'FAULT_LOCKOUT',
    title: '05. Fault Lockout',
    summary: 'MOSFET gate drivers latched off; controller broadcasts active fault byte (0x03 / 0x07 / etc.) over UART and Tuya BLE DP.',
    entryCondition: 'Safety invariant violated (motor drive inhibited).',
    faultSignature: 'Perform 15s battery-removed capacitor drain reset after fixing physical harness/sensor fault.',
  },
];

export const JULET_5PIN_SPECS: JuletPinSpec[] = [
  {
    pin: 1,
    wireColor: 'Red',
    colorHex: '#DC2626',
    signal: 'B+ (Main Pack)',
    role: 'Unregulated 48V battery positive feed to display.',
    expectedMinV: 41.0,
    expectedMaxV: 55.2,
    defaultMeasuredV: '48.2',
    testNote: 'Measure to Pin 3 (Black GND). Must match battery terminals within 0.3V.',
  },
  {
    pin: 2,
    wireColor: 'Blue',
    colorHex: '#2563EB',
    signal: 'K / Key Lock',
    role: 'Switched 48V return from display power button to enable controller.',
    expectedMinV: 40.5,
    expectedMaxV: 55.2,
    defaultMeasuredV: '48.0',
    testNote: '0V when display off; ~B+ when powered on. Voltage drop >1.5V indicates corroded switch.',
  },
  {
    pin: 3,
    wireColor: 'Black',
    colorHex: '#0F172A',
    signal: 'GND (Reference)',
    role: 'Common DC ground & UART logic reference.',
    expectedMinV: 0.0,
    expectedMaxV: 0.15,
    defaultMeasuredV: '0.00',
    testNote: 'Reference probe point. Continuity to battery negative must be <0.5 ohm.',
  },
  {
    pin: 4,
    wireColor: 'Green',
    colorHex: '#16A34A',
    signal: 'TX (Controller -> Display)',
    role: '9600 baud 5V TTL serial telemetry carrying E0003/E0007 fault bytes.',
    expectedMinV: 3.1,
    expectedMaxV: 5.1,
    defaultMeasuredV: '4.85',
    testNote: 'Idles high (~3.3V-5.0V) with micro-dips during packet bursts. 0V steady = dead controller 5V LDO.',
  },
  {
    pin: 5,
    wireColor: 'Yellow',
    colorHex: '#D97706',
    signal: 'RX (Display -> Controller)',
    role: '9600 baud 5V TTL command channel sending PAS level & P-settings.',
    expectedMinV: 3.1,
    expectedMaxV: 5.1,
    defaultMeasuredV: '4.78',
    testNote: 'Connect USB-TTL RXD here (with common GND) to sniff display commands.',
  },
];

export const MOTOR_9PIN_CHECKS: MotorPinSpec[] = [
  {
    pin: '3 Large Pins',
    wireColor: 'Yellow / Green / Blue (Thick)',
    signal: 'Phase U / V / W Windings',
    faultLink: 'E0007',
    expectedSpec: '0.2–1.2 Ω balanced across all 3 pairs; OL to motor axle',
    multimeterProcedure:
      'Power OFF, disconnect 9-pin motor plug. Resistance between U-V, V-W, U-W must be equal. Open circuit or short to frame causes E0007.',
  },
  {
    pin: 'Thin Red + Black',
    wireColor: 'Red (+5V) / Black (GND)',
    signal: 'Hall Sensor 5V Power Rail',
    faultLink: 'E0003 + E0007',
    expectedSpec: '4.5–5.0 V DC (powered ON)',
    multimeterProcedure:
      'If <4.2V, unplug throttle and PAS sensors one by one to see if an external accessory is shorting the controller 5V regulator.',
  },
  {
    pin: '3 Thin Signal Pins',
    wireColor: 'Yellow / Green / Blue (Thin)',
    signal: 'Hall Rotor Position A / B / C',
    faultLink: 'E0003',
    expectedSpec: 'Toggles cleanly 0.1V <-> 4.8V as wheel spins backward',
    multimeterProcedure:
      'Power ON, back-probe each thin Hall wire to Black GND while rotating rear wheel slowly backward. Any stuck 0V or 5V line triggers E0003.',
  },
  {
    pin: 'Thin White Pin',
    wireColor: 'White',
    signal: 'Internal Speed Sensor',
    faultLink: 'E0003 + E0007',
    expectedSpec: 'Pulses 0V <-> 5V (1 or 6 pulses/rev)',
    multimeterProcedure:
      'Verify pulsing when coasting backward; flatline triggers E0021 or erroneous speed reading.',
  },
];

export const INITIAL_P_SETTINGS: PSettingSpec[] = [
  {
    code: 'P03',
    name: 'System Voltage Rating',
    factoryDefault: '48',
    recommended48V: '48',
    currentMeasured: '48',
    faultImpact: 'HIGH',
    description: 'Must match 48V 13S battery. Misconfiguration causes E0006/E0007 voltage-window lockouts.',
  },
  {
    code: 'P06',
    name: 'Wheel Diameter (Inches)',
    factoryDefault: '20.0',
    recommended48V: '20.0',
    currentMeasured: '20.0',
    faultImpact: 'LOW',
    description: '20-inch fat tire circumference calibration for Volt Vogue 20 speedometer accuracy.',
  },
  {
    code: 'P07',
    name: 'Speed Magnet Poles',
    factoryDefault: '1',
    recommended48V: '6',
    currentMeasured: '6',
    faultImpact: 'MEDIUM',
    description: 'FT2040 geared hub internal speed sensor ratio (typically 1 or 6). Mismatch causes speed delta faults.',
  },
  {
    code: 'P10',
    name: 'Drive Mode (PAS / Throttle)',
    factoryDefault: '2',
    recommended48V: '2',
    currentMeasured: '2',
    faultImpact: 'MEDIUM',
    description: '0 = PAS only, 1 = Throttle only, 2 = Simultaneous PAS + Throttle. Useful to isolate E0003 throttle faults.',
  },
  {
    code: 'P14',
    name: 'Controller Current Limit (A)',
    factoryDefault: '22',
    recommended48V: '22',
    currentMeasured: '22',
    faultImpact: 'HIGH',
    description: '750W @ 48V requires ~18-22A ceiling. Excessive current setting trips E0007 phase overcurrent.',
  },
  {
    code: 'P15',
    name: 'Low-Voltage Cutoff (V)',
    factoryDefault: '39.0',
    recommended48V: '40.0',
    currentMeasured: '40.0',
    faultImpact: 'HIGH',
    description: 'Controller shutdown floor. Prevents pack over-discharge and false E0006/E0007 under-voltage lockouts.',
  },
];

export const AI_STUDIO_SYSTEM_INSTRUCTIONS = `Role: Embedded Systems & E-Bike Hardware Diagnostic Engineer.

Hardware Profile (Volt Vogue 20):
- Chassis / Motor: Volt Vogue 20 (BK-20) with FT2040 48V 750W geared rear hub motor
- Serial Number: 0250915251
- Battery Spec: 48V nominal Li-ion (13S, 54.6V full, 39.0V-41.5V cutoff)
- Telemetry Interfaces: Tuya Ride BLE GATT Data Points (DPs) and 5V TTL UART (9600 baud, 8N1) on 5-pin JULET/Higo connector

Primary Fault Focus — E0007 (0x07) & E0003 (0x03) + Full Diagnostic Suite:
- E0003 (0x03): Motor Hall sensor abnormality, PAS/throttle signal fault, or 5V sensor rail pull-down.
- E0007 (0x07): Motor phase/drive fault, loose/oxidized 9-pin Julet motor plug, or phase tracking loss under load.
- Full Catalog: Support E0001–E0030 across Tuya Ride / UART No. 2, KT / S866, and Yolin / M5 controller mappings.

Always evaluate the selected protocol profile, raw hex bytes, bitwise status flags, 9-pin motor & 5-pin JULET multimeter readings, and FSM trigger phase, returning clean JSON matching the Structured Output schema.`;

export const AI_STUDIO_JSON_SCHEMA = JSON.stringify(
  {
    type: 'object',
    properties: {
      fault_hypothesis: {
        type: 'string',
        description:
          'Root-cause engineering hypothesis for E0007, E0003, or any active fault grounded in Volt Vogue 20 (FT2040 48V 750W) telemetry and protocol profile.',
      },
      hex_byte_breakdown: {
        type: 'string',
        description:
          'Byte-by-byte framing analysis, bitmask (&, >>) flag extraction, and XOR checksum verification of the raw Tuya BLE or UART hex packet.',
      },
      hardware_test_step: {
        type: 'string',
        description:
          'Step-by-step physical multimeter test on the 9-pin motor plug (Hall A/B/C + U/V/W phases), JULET 5-pin connector, or throttle/PAS 5V rail.',
      },
      recommended_p_setting_check: {
        type: 'string',
        description:
          'Specific FT2040 display P-settings to inspect and verify (P03 48V rating, P15 cutoff, P07 magnet count, P14 current limit, P10 drive mode).',
      },
    },
    required: [
      'fault_hypothesis',
      'hex_byte_breakdown',
      'hardware_test_step',
      'recommended_p_setting_check',
    ],
  },
  null,
  2
);

export function generateKotlinBleScanner(): string {
  return `package com.voltvogue.diag.ble

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.Build
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

/**
 * Tuya Ride BLE BluetoothGatt Scanner, Raw Packet Logger & Last-Seen Disconnect Hook
 * Target Hardware: Volt Vogue 20 (BK-20 / FT2040 48V 750W, Serial: ${BIKE_PROFILE.serial})
 * Primary Active Faults Monitored: E0003 (0x03), E0007 (0x07), and full E0001-E0030 catalog.
 */
class TuyaBleScanner(
    private val context: Context,
    private val onBleLastSeenTrigger: (reason: String) -> Unit = {}
) {

    companion object {
        private const val TAG = "VoltVogueTuyaBLE"
        val TUYA_SERVICE_FD50: UUID = UUID.fromString("0000fd50-0000-1000-8000-00805f9b34fb")
        val TUYA_SERVICE_1910: UUID = UUID.fromString("00001910-0000-1000-8000-00805f9b34fb")
        val TUYA_WRITE_CHAR_UUID: UUID = UUID.fromString("00002b11-0000-1000-8000-00805f9b34fb")
        val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    }

    data class BlePacketLog(
        val timestamp: String,
        val characteristicUuid: String,
        val hexPayload: String,
        val rawBytes: ByteArray
    )

    private val bluetoothManager =
        context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
    private val bluetoothAdapter: BluetoothAdapter? = bluetoothManager.adapter
    private var activeGatt: BluetoothGatt? = null
    private var writeCharacteristic: BluetoothGattCharacteristic? = null
    private var isScanning = false

    private val _connectionState = MutableStateFlow("IDLE")
    val connectionState: StateFlow<String> = _connectionState.asStateFlow()

    private val _packetLogs = MutableStateFlow<List<BlePacketLog>>(emptyList())
    val packetLogs: StateFlow<List<BlePacketLog>> = _packetLogs.asStateFlow()

    private val notifyQueue = ArrayDeque<BluetoothGattCharacteristic>()
    private val timeFormatter = SimpleDateFormat("HH:mm:ss.SSS", Locale.US)

    private val scanCallback = object : ScanCallback() {
        @SuppressLint("MissingPermission")
        override fun onScanResult(callbackType: Int, result: ScanResult) {
            val device = result.device
            val deviceName = device.name ?: result.scanRecord?.deviceName ?: ""
            val serviceUuids = result.scanRecord?.serviceUuids?.map { it.uuid }.orEmpty()

            val matchesTuya = serviceUuids.any { it == TUYA_SERVICE_FD50 || it == TUYA_SERVICE_1910 }
            val matchesName = deviceName.contains("Volt", ignoreCase = true) ||
                deviceName.contains("Tuya", ignoreCase = true) ||
                deviceName.contains("FT2040", ignoreCase = true)

            if (matchesTuya || matchesName) {
                Log.i(TAG, "Discovered Volt Vogue 20 candidate: '$deviceName' [\${device.address}] rssi=\${result.rssi}")
                stopScan()
                connectToDevice(device)
            }
        }
    }

    @SuppressLint("MissingPermission")
    fun startScan() {
        val scanner = bluetoothAdapter?.bluetoothLeScanner ?: return
        if (isScanning) return
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()
        isScanning = true
        _connectionState.value = "SCANNING"
        scanner.startScan(null, settings, scanCallback)
    }

    @SuppressLint("MissingPermission")
    fun stopScan() {
        if (!isScanning) return
        bluetoothAdapter?.bluetoothLeScanner?.stopScan(scanCallback)
        isScanning = false
    }

    @SuppressLint("MissingPermission")
    fun connectToDevice(device: BluetoothDevice) {
        _connectionState.value = "CONNECTING"
        activeGatt = device.connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE)
    }

    @SuppressLint("MissingPermission")
    fun writeControllerCommand(commandBytes: ByteArray): Boolean {
        val gatt = activeGatt ?: return false
        val char = writeCharacteristic ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            gatt.writeCharacteristic(char, commandBytes, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) ==
                BluetoothGatt.GATT_SUCCESS
        } else {
            @Suppress("DEPRECATION")
            char.value = commandBytes
            @Suppress("DEPRECATION")
            gatt.writeCharacteristic(char)
        }
    }

    private val gattCallback = object : BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            when (newState) {
                BluetoothProfile.STATE_CONNECTED -> {
                    _connectionState.value = "CONNECTED"
                    onBleLastSeenTrigger("BLE_CONNECTED")
                    gatt.requestMtu(247)
                    gatt.discoverServices()
                }
                BluetoothProfile.STATE_DISCONNECTED -> {
                    _connectionState.value = "DISCONNECTED"
                    // Record phone GPS immediately so lost/stolen bike last-seen pin updates in Firestore
                    onBleLastSeenTrigger("BLE_DISCONNECTED")
                    gatt.close()
                }
            }
        }

        @SuppressLint("MissingPermission")
        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            if (status != BluetoothGatt.GATT_SUCCESS) return
            notifyQueue.clear()
            for (service in gatt.services) {
                for (c in service.characteristics) {
                    if (c.uuid == TUYA_WRITE_CHAR_UUID ||
                        (c.properties and BluetoothGattCharacteristic.PROPERTY_WRITE) != 0
                    ) {
                        writeCharacteristic = c
                    }
                    if ((c.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 ||
                        (c.properties and BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0
                    ) {
                        notifyQueue.addLast(c)
                    }
                }
            }
            _connectionState.value = "STREAMING"
            enableNextNotification(gatt)
        }

        @SuppressLint("MissingPermission")
        override fun onDescriptorWrite(gatt: BluetoothGatt, d: BluetoothGattDescriptor, status: Int) {
            enableNextNotification(gatt)
        }

        override fun onCharacteristicChanged(gatt: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray) {
            recordRawPacket(c.uuid, value)
        }

        @Deprecated("Deprecated in API 33")
        override fun onCharacteristicChanged(gatt: BluetoothGatt, c: BluetoothGattCharacteristic) {
            c.value?.let { recordRawPacket(c.uuid, it) }
        }
    }

    @SuppressLint("MissingPermission")
    private fun enableNextNotification(gatt: BluetoothGatt) {
        val next = notifyQueue.removeFirstOrNull() ?: return
        gatt.setCharacteristicNotification(next, true)
        val cccd = next.getDescriptor(CCCD_UUID) ?: return enableNextNotification(gatt)
        val payload = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            gatt.writeDescriptor(cccd, payload)
        } else {
            @Suppress("DEPRECATION")
            cccd.value = payload
            @Suppress("DEPRECATION")
            gatt.writeDescriptor(cccd)
        }
    }

    private fun recordRawPacket(charUuid: UUID, bytes: ByteArray) {
        val hex = bytes.joinToString(" ") { "%02X".format(it) }
        val ts = timeFormatter.format(Date())
        Log.i(TAG, "[$ts] RX [$charUuid]: $hex")
        _packetLogs.value = listOf(BlePacketLog(ts, charUuid.toString(), hex, bytes)) + _packetLogs.value.take(99)
    }
}`;
}

export function generateKotlinUartParser(sampleHex: string): string {
  return `package com.voltvogue.diag.protocol

/**
 * Multi-Protocol Fault Decoder (E0003, E0007, and full E0001-E0030 catalog)
 * Supports Tuya Ride BLE / UART No. 2, KT / S866, and Yolin / M5 frames.
 * Active sample frame: ${sampleHex}
 */
data class DecodedTelemetry(
    val header: Int,
    val command: Int,
    val errorCode: Int,
    val formattedCode: String,
    val isE0003: Boolean,
    val isE0007: Boolean,
    val faultLockoutActive: Boolean,
    val commTimeoutFlag: Boolean,
    val voltageWindowFlag: Boolean,
    val hallPhaseAnomaly: Boolean,
    val packVoltageV: Double,
    val currentDrawA: Double,
    val checksumValid: Boolean,
    val rawHex: String
)

object UartFrameParser {

    const val ERROR_E0003_HEX = 0x03
    const val ERROR_E0007_HEX = 0x07

    fun parseFrame(frame: ByteArray): DecodedTelemetry? {
        if (frame.size < 9) return null

        val header = frame[0].toInt() and 0xFF
        val command = frame[1].toInt() and 0xFF
        val errorCode = frame[3].toInt() and 0xFF
        val statusMask = frame[4].toInt() and 0xFF

        val rawVoltage = ((frame[5].toInt() and 0xFF) shl 8) or (frame[6].toInt() and 0xFF)
        val packVoltageV = rawVoltage / 10.0
        val currentDrawA = (frame[7].toInt() and 0xFF) * 0.5

        var computedXor = 0
        for (i in 0 until frame.size - 1) {
            computedXor = computedXor xor (frame[i].toInt() and 0xFF)
        }
        val expectedChecksum = frame.last().toInt() and 0xFF

        return DecodedTelemetry(
            header = header,
            command = command,
            errorCode = errorCode,
            formattedCode = "E%04d".format(errorCode),
            isE0003 = (errorCode == ERROR_E0003_HEX),
            isE0007 = (errorCode == ERROR_E0007_HEX),
            faultLockoutActive = ((statusMask shr 0) and 0x01) == 1,
            commTimeoutFlag = ((statusMask shr 3) and 0x01) == 1,
            voltageWindowFlag = ((statusMask shr 4) and 0x01) == 1,
            hallPhaseAnomaly = ((statusMask shr 6) and 0x01) == 1,
            packVoltageV = packVoltageV,
            currentDrawA = currentDrawA,
            checksumValid = (computedXor == expectedChecksum),
            rawHex = frame.joinToString(" ") { "%02X".format(it) }
        )
    }
}`;
}

export function generateKotlinRemoteSecurityService(): string {
  return `package com.voltvogue.diag.security

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.util.Log
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.voltvogue.diag.ble.TuyaBleScanner

/**
 * Gmail-Authenticated Find-My-Bike Remote Lock & Speaker Ring Service
 * Listens to Firestore /securityCommands for the signed-in Gmail user:
 *  - RING_SPEAKER: Plays full-volume Find-My-Phone style alarm on Android speaker + bike BLE buzzer.
 *  - LOCK_MOTOR / STOLEN_LOCKDOWN: Dispatches Tuya BLE motor immobilizer frame to FT2040 controller.
 *  - Upload BLE Last-Seen GPS: Called on BLE connect/disconnect to update Google Maps recovery pin.
 */
class RemoteSecurityService(
    private val context: Context,
    private val bleScanner: TuyaBleScanner,
    private val firestoreDatabaseId: String
) {
    companion object {
        private const val TAG = "VoltVogueSecurity"
    }

    private val auth = FirebaseAuth.getInstance()
    private val db = FirebaseFirestore.getInstance(firestoreDatabaseId)
    private var commandListener: ListenerRegistration? = null
    private var activeRingtone: Ringtone? = null

    fun startListeningForRemoteCommands(bikeId: String) {
        val uid = auth.currentUser?.uid ?: return
        commandListener?.remove()

        commandListener = db.collection("securityCommands")
            .whereEqualTo("ownerId", uid)
            .whereEqualTo("bikeId", bikeId)
            .whereEqualTo("status", "QUEUED")
            .addSnapshotListener { snapshots, err ->
                if (err != null || snapshots == null) return@addSnapshotListener
                for (doc in snapshots.documents) {
                    val cmdType = doc.getString("commandType") ?: continue
                    val hexPayload = doc.getString("hexPayload") ?: ""
                    Log.i(TAG, "Received remote command: $cmdType ($hexPayload)")

                    when (cmdType) {
                        "RING_SPEAKER" -> {
                            playMaxVolumeLocatorSpeaker()
                            sendHexOverBle(hexPayload)
                        }
                        "STOP_SPEAKER" -> {
                            stopLocatorSpeaker()
                            sendHexOverBle(hexPayload)
                        }
                        "LOCK_MOTOR", "STOLEN_LOCKDOWN", "UNLOCK_MOTOR" -> {
                            sendHexOverBle(hexPayload)
                        }
                    }

                    // Mark command ACKNOWLEDGED in Firestore
                    doc.reference.update(
                        mapOf(
                            "status" to "ACKNOWLEDGED",
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }
            }
    }

    /**
     * Plays a high-visibility Find-My-Phone style alarm through the Android speaker
     * using USAGE_ALARM so it rings even when media volume is muted.
     */
    fun playMaxVolumeLocatorSpeaker() {
        stopLocatorSpeaker()
        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM)
        audioManager.setStreamVolume(AudioManager.STREAM_ALARM, maxVol, 0)

        val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
        activeRingtone = RingtoneManager.getRingtone(context, alarmUri)?.apply {
            audioAttributes = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            play()
        }
    }

    fun stopLocatorSpeaker() {
        activeRingtone?.stop()
        activeRingtone = null
    }

    private fun sendHexOverBle(hex: String) {
        val bytes = hex.trim().split(" ")
            .filter { it.isNotBlank() }
            .mapNotNull { it.toIntOrNull(16)?.toByte() }
            .toByteArray()
        if (bytes.isNotEmpty()) {
            bleScanner.writeControllerCommand(bytes)
        }
    }

    fun stopListening() {
        stopLocatorSpeaker()
        commandListener?.remove()
        commandListener = null
    }
}`;
}

export function generateKotlinGeminiClient(): string {
  return `package com.voltvogue.diag.ai

import com.voltvogue.diag.protocol.DecodedTelemetry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

/**
 * Sends decoded FT2040 telemetry (E0003, E0007, or any catalog fault) to the diagnostic proxy
 * and parses the Structured Output JSON schema.
 */
class GeminiDiagnosticClient(
    private val backendDiagnoseUrl: String
) {
    private val client = OkHttpClient()
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    data class StructuredDiagnosis(
        val faultHypothesis: String,
        val hexByteBreakdown: String,
        val hardwareTestStep: String,
        val recommendedPSettingCheck: String
    )

    suspend fun requestDiagnosis(
        telemetry: DecodedTelemetry,
        protocolProfile: String,
        triggerPhase: String,
        throttleVoltage: Double,
        hallState: String
    ): Result<StructuredDiagnosis> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = JSONObject().apply {
                put("rawHex", telemetry.rawHex)
                put("protocolProfile", protocolProfile)
                put("protocolMode", if (telemetry.header == 0x55) "Tuya BLE GATT" else "UART 9600 5V TTL")
                put("packVoltage", telemetry.packVoltageV)
                put("triggerPhase", triggerPhase)
                put("throttleVoltage", throttleVoltage)
                put("hallState", hallState)
            }

            val request = Request.Builder()
                .url(backendDiagnoseUrl)
                .post(payload.toString().toRequestBody(jsonMedia))
                .build()

            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    error("Diagnostic API HTTP \${response.code}: \${response.body?.string()}")
                }
                val diag = JSONObject(response.body!!.string()).getJSONObject("diagnosis")
                StructuredDiagnosis(
                    faultHypothesis = diag.getString("fault_hypothesis"),
                    hexByteBreakdown = diag.getString("hex_byte_breakdown"),
                    hardwareTestStep = diag.getString("hardware_test_step"),
                    recommendedPSettingCheck = diag.getString("recommended_p_setting_check")
                )
            }
        }
    }
}`;
}
