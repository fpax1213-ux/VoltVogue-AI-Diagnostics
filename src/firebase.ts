import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export type ProtocolProfileId = 'AUTO' | 'TUYA_UART2' | 'KT_S866' | 'YOLIN_M5';
export type BikeLockState = 'UNLOCKED' | 'LOCKED' | 'STOLEN_LOCKDOWN';
export type LocationSourceType = 'NONE' | 'BLE_LAST_SEEN' | 'GPS_TRACKER' | 'BROWSER_GPS';
export type SecurityCommandType =
  | 'LOCK_MOTOR'
  | 'UNLOCK_MOTOR'
  | 'RING_SPEAKER'
  | 'STOP_SPEAKER'
  | 'STOLEN_LOCKDOWN'
  | 'REQUEST_GPS_PING';

export interface CloudBikeProfile {
  id: string;
  ownerId: string;
  model: string;
  serial: string;
  motorSpec: string;
  protocolProfile: ProtocolProfileId;
  lockState: BikeLockState;
  stolenModeActive: boolean;
  alarmRinging: boolean;
  hasLocation: boolean;
  lastLat: number;
  lastLng: number;
  lastAddress: string;
  lastSource: LocationSourceType;
  batteryPercent: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CloudLocationPing {
  id: string;
  ownerId: string;
  bikeId: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  source: 'BLE_LAST_SEEN' | 'GPS_TRACKER' | 'BROWSER_GPS';
  address: string;
  deviceLabel: string;
  batteryPercent: number;
  createdAt?: Timestamp;
}

export interface CloudSecurityCommand {
  id: string;
  ownerId: string;
  bikeId: string;
  commandType: SecurityCommandType;
  hexPayload: string;
  targetDevice: string;
  status: 'QUEUED' | 'ACKNOWLEDGED';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CloudDiagnosticLog {
  id: string;
  ownerId: string;
  bikeId: string;
  errorCode: string;
  protocolProfile: string;
  rawHex: string;
  packVoltage: number;
  fsmPhase: string;
  probableSubsystem: string;
  severity: string;
  faultHypothesis: string;
  hardwareTestStep: string;
  recommendedPSettingCheck: string;
  createdAt?: Timestamp;
}

export interface CloudLinkedDevice {
  id: string;
  ownerId: string;
  bikeId: string;
  deviceName: string;
  deviceType: 'WEB_CONSOLE' | 'ANDROID_BLE_BRIDGE' | 'CELLULAR_GPS_TRACKER';
  supportsSpeaker: boolean;
  supportsRemoteLock: boolean;
  status: 'ONLINE' | 'STANDBY' | 'OFFLINE';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

const clampStr = (val: string, max: number) => val.trim().slice(0, max);
const clampNum = (val: number, min: number, max: number) =>
  Number.isFinite(val) ? Math.min(max, Math.max(min, val)) : min;

export function getDefaultBikeId(uid: string): string {
  const safePrefix = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'owner';
  return `volt-vogue-20-0250915251-${safePrefix}`;
}

export async function signInWithGmail(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGmail(): Promise<void> {
  await signOut(auth);
}

export async function syncUserAndBikeProfile(user: User): Promise<string> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const existingUser = await getDoc(userRef);
    const displayName = clampStr(user.displayName || 'Volt Vogue Owner', 120);
    const email = clampStr(user.email || 'unknown@gmail.com', 200);
    if (!existingUser.exists()) {
      await setDoc(userRef, {
        ownerId: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const bikeId = getDefaultBikeId(user.uid);
  const bikePath = `bikes/${bikeId}`;
  const bikeRef = doc(db, 'bikes', bikeId);
  try {
    const existingBike = await getDoc(bikeRef);
    if (!existingBike.exists()) {
      await setDoc(bikeRef, {
        ownerId: user.uid,
        model: 'Volt Vogue 20',
        serial: '0250915251',
        motorSpec: 'BK-20 / FT2040 48V 750W',
        protocolProfile: 'AUTO',
        lockState: 'UNLOCKED',
        stolenModeActive: false,
        alarmRinging: false,
        hasLocation: false,
        lastLat: 0,
        lastLng: 0,
        lastAddress: '',
        lastSource: 'NONE',
        batteryPercent: 86,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, bikePath);
  }

  const consoleDeviceId = `web-console-${user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16)}`;
  const devicePath = `linkedDevices/${consoleDeviceId}`;
  const deviceRef = doc(db, 'linkedDevices', consoleDeviceId);
  try {
    const existingDevice = await getDoc(deviceRef);
    if (!existingDevice.exists()) {
      await setDoc(deviceRef, {
        ownerId: user.uid,
        bikeId,
        deviceName: 'Web Diagnostic Console (Speaker Active)',
        deviceType: 'WEB_CONSOLE',
        supportsSpeaker: true,
        supportsRemoteLock: true,
        status: 'ONLINE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(deviceRef, {
        status: 'ONLINE',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, devicePath);
  }

  return bikeId;
}

export async function updateBikeSecurityState(
  bikeId: string,
  state: {
    lockState: BikeLockState;
    stolenModeActive: boolean;
    alarmRinging: boolean;
  }
): Promise<void> {
  const path = `bikes/${bikeId}`;
  try {
    await updateDoc(doc(db, 'bikes', bikeId), {
      lockState: state.lockState,
      stolenModeActive: state.stolenModeActive,
      alarmRinging: state.alarmRinging,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateBikeProtocolProfile(
  bikeId: string,
  protocolProfile: ProtocolProfileId
): Promise<void> {
  const path = `bikes/${bikeId}`;
  try {
    await updateDoc(doc(db, 'bikes', bikeId), {
      protocolProfile,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordBikeLocationPing(
  uid: string,
  bikeId: string,
  input: {
    lat: number;
    lng: number;
    accuracyMeters: number;
    source: 'BLE_LAST_SEEN' | 'GPS_TRACKER' | 'BROWSER_GPS';
    address: string;
    deviceLabel: string;
    batteryPercent: number;
  }
): Promise<void> {
  const lat = clampNum(input.lat, -90, 90);
  const lng = clampNum(input.lng, -180, 180);
  const accuracyMeters = clampNum(input.accuracyMeters, 0, 100000);
  const batteryPercent = clampNum(input.batteryPercent, 0, 100);
  const address = clampStr(input.address || '', 240);
  const deviceLabel = clampStr(input.deviceLabel || 'Volt Vogue Tracker', 80) || 'Volt Vogue Tracker';

  const bikePath = `bikes/${bikeId}`;
  try {
    await updateDoc(doc(db, 'bikes', bikeId), {
      hasLocation: true,
      lastLat: lat,
      lastLng: lng,
      lastAddress: address,
      lastSource: input.source,
      batteryPercent,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, bikePath);
  }

  const pingRef = doc(collection(db, 'locationPings'));
  const pingPath = `locationPings/${pingRef.id}`;
  try {
    await setDoc(pingRef, {
      ownerId: uid,
      bikeId,
      lat,
      lng,
      accuracyMeters,
      source: input.source,
      address,
      deviceLabel,
      batteryPercent,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, pingPath);
  }
}

export async function queueSecurityCommand(
  uid: string,
  bikeId: string,
  input: {
    commandType: SecurityCommandType;
    hexPayload: string;
    targetDevice: string;
  }
): Promise<void> {
  const cmdRef = doc(collection(db, 'securityCommands'));
  const path = `securityCommands/${cmdRef.id}`;
  try {
    await setDoc(cmdRef, {
      ownerId: uid,
      bikeId,
      commandType: input.commandType,
      hexPayload: clampStr(input.hexPayload, 64),
      targetDevice: clampStr(input.targetDevice || 'Android BLE Bridge / Tracker', 80),
      status: 'QUEUED',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acknowledgeSecurityCommand(commandId: string): Promise<void> {
  const path = `securityCommands/${commandId}`;
  try {
    await updateDoc(doc(db, 'securityCommands', commandId), {
      status: 'ACKNOWLEDGED',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveDiagnosticLog(
  uid: string,
  bikeId: string,
  input: {
    errorCode: string;
    protocolProfile: string;
    rawHex: string;
    packVoltage: number;
    fsmPhase: string;
    probableSubsystem: string;
    severity: string;
    faultHypothesis: string;
    hardwareTestStep: string;
    recommendedPSettingCheck: string;
  }
): Promise<void> {
  const logRef = doc(collection(db, 'diagnosticLogs'));
  const path = `diagnosticLogs/${logRef.id}`;
  try {
    await setDoc(logRef, {
      ownerId: uid,
      bikeId,
      errorCode: clampStr(input.errorCode || 'E0000', 16),
      protocolProfile: clampStr(input.protocolProfile || 'AUTO', 32),
      rawHex: clampStr(input.rawHex || '00', 120),
      packVoltage: clampNum(input.packVoltage, 0, 120),
      fsmPhase: clampStr(input.fsmPhase || 'BOOT_CHECK', 32),
      probableSubsystem: clampStr(input.probableSubsystem || '', 120),
      severity: clampStr(input.severity || 'WARNING', 32),
      faultHypothesis: clampStr(input.faultHypothesis || '', 1500),
      hardwareTestStep: clampStr(input.hardwareTestStep || '', 1500),
      recommendedPSettingCheck: clampStr(input.recommendedPSettingCheck || '', 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function registerLinkedDevice(
  uid: string,
  bikeId: string,
  input: {
    deviceName: string;
    deviceType: 'WEB_CONSOLE' | 'ANDROID_BLE_BRIDGE' | 'CELLULAR_GPS_TRACKER';
    supportsSpeaker: boolean;
    supportsRemoteLock: boolean;
  }
): Promise<void> {
  const devRef = doc(collection(db, 'linkedDevices'));
  const path = `linkedDevices/${devRef.id}`;
  try {
    await setDoc(devRef, {
      ownerId: uid,
      bikeId,
      deviceName: clampStr(input.deviceName || 'Linked Device', 80) || 'Linked Device',
      deviceType: input.deviceType,
      supportsSpeaker: input.supportsSpeaker,
      supportsRemoteLock: input.supportsRemoteLock,
      status: 'STANDBY',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
