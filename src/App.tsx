import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  FaultCatalogEntry,
  FsmStateId,
  INITIAL_P_SETTINGS,
  JULET_5PIN_SPECS,
  PSettingSpec,
  TELEMETRY_PRESETS,
  TelemetryPreset,
  parseTelemetryFrame,
} from './data/voltVogueData';
import {
  BikeLockState,
  CloudBikeProfile,
  CloudDiagnosticLog,
  CloudLinkedDevice,
  CloudLocationPing,
  CloudSecurityCommand,
  LocationSourceType,
  OperationType,
  ProtocolProfileId,
  acknowledgeSecurityCommand,
  auth,
  db,
  getDefaultBikeId,
  handleFirestoreError,
  queueSecurityCommand,
  recordBikeLocationPing,
  registerLinkedDevice,
  saveDiagnosticLog,
  signInWithGmail,
  signOutGmail,
  syncUserAndBikeProfile,
  updateBikeProtocolProfile,
  updateBikeSecurityState,
} from './firebase';
import { BenchTab, TopBar } from './components/TopBar';
import { DiagnosisResult, DiagnosticsView } from './components/DiagnosticsView';
import { FaultCatalogView } from './components/FaultCatalogView';
import { IsolationView } from './components/IsolationView';
import { RecoveryMapView } from './components/RecoveryMapView';
import { AndroidBridgeView } from './components/AndroidBridgeView';
import { AiStudioView } from './components/AiStudioView';

function sortByCreatedDesc<T extends { createdAt?: { toMillis?: () => number } }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aMs = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : Date.now();
    const bMs = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : Date.now();
    return bMs - aMs;
  });
}

export default function App() {
  const initialPreset = TELEMETRY_PRESETS[0];

  const [activeTab, setActiveTab] = useState<BenchTab>('diagnostics');
  const [bridgeSubTab, setBridgeSubTab] = useState<'android' | 'aistudio'>('android');

  // Telemetry & diagnostic workbench state
  const [rawHex, setRawHex] = useState<string>(initialPreset.rawHex);
  const [protocolMode, setProtocolMode] = useState<'Tuya BLE GATT' | 'UART 9600 5V TTL'>(
    initialPreset.protocolMode
  );
  const [protocolProfile, setProtocolProfile] = useState<ProtocolProfileId>('AUTO');
  const [packVoltage, setPackVoltage] = useState<number>(initialPreset.packVoltage);
  const [triggerPhase, setTriggerPhase] = useState<FsmStateId>(initialPreset.triggerPhase);
  const [throttleVoltage, setThrottleVoltage] = useState<number>(initialPreset.throttleVoltage);
  const [hallState, setHallState] = useState<string>(initialPreset.hallState);

  const [pinReadings, setPinReadings] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const p of JULET_5PIN_SPECS) {
      map[p.pin] = p.defaultMeasuredV;
    }
    return map;
  });

  const [pSettings, setPSettings] = useState<PSettingSpec[]>(INITIAL_P_SETTINGS);

  const [diagnosis, setDiagnosis] = useState<DiagnosisResult | null>(null);
  const [diagnosisLatencyMs, setDiagnosisLatencyMs] = useState<number | null>(null);
  const [diagnosisError, setDiagnosisError] = useState<string | null>(null);
  const [isDiagnosing, setIsDiagnosing] = useState<boolean>(false);

  // Firebase Auth + Cloud Firestore state
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [activeBikeId, setActiveBikeId] = useState<string | null>(null);
  const [bikeProfile, setBikeProfile] = useState<CloudBikeProfile | null>(null);
  const [locationPings, setLocationPings] = useState<CloudLocationPing[]>([]);
  const [securityCommands, setSecurityCommands] = useState<CloudSecurityCommand[]>([]);
  const [diagnosticLogs, setDiagnosticLogs] = useState<CloudDiagnosticLog[]>([]);
  const [linkedDevices, setLinkedDevices] = useState<CloudLinkedDevice[]>([]);

  // Local fallback state when user is not yet signed in with Gmail
  const [localBikeFallback, setLocalBikeFallback] = useState<{
    lockState: BikeLockState;
    stolenModeActive: boolean;
    alarmRinging: boolean;
    hasLocation: boolean;
    lastLat: number;
    lastLng: number;
    lastAddress: string;
    lastSource: LocationSourceType;
    batteryPercent: number;
  }>({
    lockState: 'UNLOCKED',
    stolenModeActive: false,
    alarmRinging: false,
    hasLocation: false,
    lastLat: 0,
    lastLng: 0,
    lastAddress: '',
    lastSource: 'NONE',
    batteryPercent: 86,
  });

  // Web Audio API Find-My-Phone style speaker locator alarm
  const [isSpeakerActive, setIsSpeakerActive] = useState<boolean>(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const alarmIntervalRef = useRef<number | null>(null);

  // Mandatory Google Maps Demo Key Quota Banner listener
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(false);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const stopLocatorTone = useCallback(() => {
    if (alarmIntervalRef.current !== null) {
      window.clearInterval(alarmIntervalRef.current);
      alarmIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setIsSpeakerActive(false);
  }, []);

  const startLocatorTone = useCallback(() => {
    stopLocatorTone();
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      setIsSpeakerActive(true);
      return;
    }

    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;
    setIsSpeakerActive(true);

    const playChirp = () => {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1480, now);
      osc.frequency.exponentialRampToValueAtTime(2200, now + 0.18);
      osc.frequency.setValueAtTime(1760, now + 0.22);
      osc.frequency.exponentialRampToValueAtTime(2480, now + 0.42);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.03);
      gain.gain.setValueAtTime(0.28, now + 0.38);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
    };

    playChirp();
    alarmIntervalRef.current = window.setInterval(playChirp, 750);
  }, [stopLocatorTone]);

  useEffect(() => {
    return () => {
      stopLocatorTone();
    };
  }, [stopLocatorTone]);

  // Firebase Auth state observer
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (nextUser) {
        try {
          const bikeId = await syncUserAndBikeProfile(nextUser);
          setActiveBikeId(bikeId);
        } catch (err) {
          console.error('Failed to sync initial profile:', err);
          setActiveBikeId(getDefaultBikeId(nextUser.uid));
        }
      } else {
        setActiveBikeId(null);
        setBikeProfile(null);
        setLocationPings([]);
        setSecurityCommands([]);
        setDiagnosticLogs([]);
        setLinkedDevices([]);
      }
    });
    return () => unsubscribe();
  }, []);

  // Firestore real-time subscriptions for signed-in Gmail user
  useEffect(() => {
    if (!user || !activeBikeId) return;

    const bikePath = `bikes/${activeBikeId}`;
    const unsubBike = onSnapshot(
      doc(db, 'bikes', activeBikeId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Omit<CloudBikeProfile, 'id'>;
          setBikeProfile({ id: snap.id, ...data });
          if (data.protocolProfile) {
            setProtocolProfile(data.protocolProfile);
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, bikePath)
    );

    const unsubPings = onSnapshot(
      query(collection(db, 'locationPings'), where('ownerId', '==', user.uid)),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CloudLocationPing, 'id'>),
        }));
        setLocationPings(sortByCreatedDesc(rows));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'locationPings')
    );

    const unsubCommands = onSnapshot(
      query(collection(db, 'securityCommands'), where('ownerId', '==', user.uid)),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CloudSecurityCommand, 'id'>),
        }));
        setSecurityCommands(sortByCreatedDesc(rows));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'securityCommands')
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'diagnosticLogs'), where('ownerId', '==', user.uid)),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CloudDiagnosticLog, 'id'>),
        }));
        setDiagnosticLogs(sortByCreatedDesc(rows));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'diagnosticLogs')
    );

    const unsubDevices = onSnapshot(
      query(collection(db, 'linkedDevices'), where('ownerId', '==', user.uid)),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CloudLinkedDevice, 'id'>),
        }));
        setLinkedDevices(sortByCreatedDesc(rows));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'linkedDevices')
    );

    return () => {
      unsubBike();
      unsubPings();
      unsubCommands();
      unsubLogs();
      unsubDevices();
    };
  }, [user, activeBikeId]);

  const decoded = useMemo(
    () => parseTelemetryFrame(rawHex, protocolProfile),
    [rawHex, protocolProfile]
  );

  const handleSignInGmail = async () => {
    await signInWithGmail();
  };

  const handleSignOutGmail = async () => {
    stopLocatorTone();
    await signOutGmail();
  };

  const handleChangeProtocolProfile = (nextProfile: ProtocolProfileId) => {
    setProtocolProfile(nextProfile);
    if (user && activeBikeId) {
      updateBikeProtocolProfile(activeBikeId, nextProfile).catch((err) =>
        console.error('Protocol profile update failed:', err)
      );
    }
  };

  const handleApplyPreset = (preset: TelemetryPreset) => {
    setRawHex(preset.rawHex);
    setProtocolMode(preset.protocolMode);
    setPackVoltage(preset.packVoltage);
    setTriggerPhase(preset.triggerPhase);
    setThrottleVoltage(preset.throttleVoltage);
    setHallState(preset.hallState);
  };

  const handleLoadFaultFromCatalog = (entry: FaultCatalogEntry) => {
    setRawHex(entry.sampleFrameHex);
    setTriggerPhase(entry.sampleTriggerPhase);
    setHallState(entry.sampleHallState);
    setActiveTab('diagnostics');
  };

  const handleChangePinReading = (pin: number, value: string) => {
    setPinReadings((prev) => ({ ...prev, [pin]: value }));
  };

  const handleChangePSetting = (code: string, value: string) => {
    setPSettings((prev) =>
      prev.map((item) => (item.code === code ? { ...item, currentMeasured: value } : item))
    );
  };

  const handleToggleSpeakerAlarm = async () => {
    const currentlyRinging = isSpeakerActive || Boolean(bikeProfile?.alarmRinging);
    const nextRinging = !currentlyRinging;

    if (nextRinging) {
      startLocatorTone();
    } else {
      stopLocatorTone();
    }

    const currentLock = bikeProfile?.lockState ?? localBikeFallback.lockState;
    const currentStolen = bikeProfile?.stolenModeActive ?? localBikeFallback.stolenModeActive;

    setLocalBikeFallback((prev) => ({ ...prev, alarmRinging: nextRinging }));

    if (user && activeBikeId) {
      await updateBikeSecurityState(activeBikeId, {
        lockState: currentLock,
        stolenModeActive: currentStolen,
        alarmRinging: nextRinging,
      });
      await queueSecurityCommand(user.uid, activeBikeId, {
        commandType: nextRinging ? 'RING_SPEAKER' : 'STOP_SPEAKER',
        hexPayload: nextRinging ? '55 06 02 10 01 42' : '55 06 02 10 00 43',
        targetDevice: 'Linked Android Speaker & Tuya Bike Buzzer',
      });
    }
  };

  const handleSetLockState = async (nextState: BikeLockState, stolenActive: boolean) => {
    const currentAlarm = isSpeakerActive || Boolean(bikeProfile?.alarmRinging);
    setLocalBikeFallback((prev) => ({
      ...prev,
      lockState: nextState,
      stolenModeActive: stolenActive,
    }));

    if (user && activeBikeId) {
      await updateBikeSecurityState(activeBikeId, {
        lockState: nextState,
        stolenModeActive: stolenActive,
        alarmRinging: currentAlarm,
      });
      const commandType =
        nextState === 'STOLEN_LOCKDOWN'
          ? 'STOLEN_LOCKDOWN'
          : nextState === 'LOCKED'
            ? 'LOCK_MOTOR'
            : 'UNLOCK_MOTOR';
      const hexPayload =
        nextState === 'STOLEN_LOCKDOWN'
          ? '55 06 03 0F 02 01 5E'
          : nextState === 'LOCKED'
            ? '55 06 02 0F 01 5D'
            : '55 06 02 0F 00 5C';
      await queueSecurityCommand(user.uid, activeBikeId, {
        commandType,
        hexPayload,
        targetDevice: 'FT2040 Controller via Android BLE Bridge',
      });
    }
  };

  const handleRecordLocation = async (input: {
    lat: number;
    lng: number;
    accuracyMeters: number;
    source: 'BLE_LAST_SEEN' | 'GPS_TRACKER' | 'BROWSER_GPS';
    address: string;
    deviceLabel: string;
    batteryPercent: number;
  }) => {
    setLocalBikeFallback((prev) => ({
      ...prev,
      hasLocation: true,
      lastLat: input.lat,
      lastLng: input.lng,
      lastAddress: input.address,
      lastSource: input.source,
      batteryPercent: input.batteryPercent,
    }));

    if (user && activeBikeId) {
      await recordBikeLocationPing(user.uid, activeBikeId, input);
    } else {
      const localPing: CloudLocationPing = {
        id: `local-${Date.now()}`,
        ownerId: 'local',
        bikeId: 'local',
        ...input,
      };
      setLocationPings((prev) => [localPing, ...prev]);
    }
  };

  const handleAcknowledgeCommand = async (commandId: string) => {
    if (user) {
      await acknowledgeSecurityCommand(commandId);
    }
  };

  const handleRegisterDevice = async (input: {
    deviceName: string;
    deviceType: 'WEB_CONSOLE' | 'ANDROID_BLE_BRIDGE' | 'CELLULAR_GPS_TRACKER';
    supportsSpeaker: boolean;
    supportsRemoteLock: boolean;
  }) => {
    if (user && activeBikeId) {
      await registerLinkedDevice(user.uid, activeBikeId, input);
    }
  };

  const handleRunDiagnosis = async () => {
    setActiveTab('diagnostics');
    setIsDiagnosing(true);
    setDiagnosisError(null);

    const pSettingsPayload: Record<string, string> = {};
    for (const item of pSettings) {
      pSettingsPayload[item.code] = `${item.currentMeasured} (recommended ${item.recommended48V})`;
    }

    try {
      const response = await fetch('/api/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawHex,
          protocolMode,
          protocolProfile,
          packVoltage,
          triggerPhase,
          throttleVoltage,
          hallState,
          pinoutReadings: pinReadings,
          pSettings: pSettingsPayload,
          decodedSummary: {
            errorCodeDecimal: decoded.errorCodeDecimal,
            errorCodeHex: decoded.errorCodeHex,
            errorCodeFormatted: decoded.errorCodeFormatted,
            faultMeaning: decoded.faultMeaning,
            isPrimaryFault: decoded.isPrimaryFault,
            checksumValid: decoded.checksumValid,
            decodedVoltageV: decoded.decodedVoltageV,
            decodedCurrentA: decoded.decodedCurrentA,
            activeStatusFlags: decoded.statusFlags
              .filter((f) => f.active)
              .map((f) => `Bit ${f.bit}: ${f.label}`),
          },
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      const diag: DiagnosisResult = data.diagnosis;
      setDiagnosis(diag);
      setDiagnosisLatencyMs(data.latencyMs ?? null);

      if (user && activeBikeId) {
        saveDiagnosticLog(user.uid, activeBikeId, {
          errorCode: decoded.errorCodeFormatted || 'E0000',
          protocolProfile,
          rawHex,
          packVoltage,
          fsmPhase: triggerPhase,
          probableSubsystem: diag.probable_subsystem || 'FT2040 Controller / Harness',
          severity: diag.severity || 'WARNING',
          faultHypothesis: diag.fault_hypothesis || '',
          hardwareTestStep: diag.hardware_test_step || '',
          recommendedPSettingCheck: diag.recommended_p_setting_check || '',
        }).catch((err) => console.error('Failed to persist diagnostic log:', err));
      }
    } catch (err: unknown) {
      setDiagnosisError(err instanceof Error ? err.message : 'Failed to execute Gemini diagnosis.');
    } finally {
      setIsDiagnosing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {quotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 w-full bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            Google Maps demo key quota reached. Switch to your own Google Cloud project key for higher limits.{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold hover:text-amber-800"
            >
              Learn how to upgrade
            </a>
          </span>
          <button
            type="button"
            onClick={() => setQuotaExceeded(false)}
            className="text-amber-800 hover:text-amber-950 font-semibold px-2 py-0.5 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onRunDiagnosis={handleRunDiagnosis}
        isDiagnosing={isDiagnosing}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 py-8">
        {activeTab === 'diagnostics' && (
          <DiagnosticsView
            rawHex={rawHex}
            onChangeRawHex={setRawHex}
            protocolMode={protocolMode}
            onChangeProtocolMode={setProtocolMode}
            protocolProfile={protocolProfile}
            onChangeProtocolProfile={handleChangeProtocolProfile}
            packVoltage={packVoltage}
            onChangePackVoltage={setPackVoltage}
            triggerPhase={triggerPhase}
            onChangeTriggerPhase={setTriggerPhase}
            throttleVoltage={throttleVoltage}
            onChangeThrottleVoltage={setThrottleVoltage}
            hallState={hallState}
            onChangeHallState={setHallState}
            decoded={decoded}
            onApplyPreset={handleApplyPreset}
            diagnosis={diagnosis}
            diagnosisLatencyMs={diagnosisLatencyMs}
            diagnosisError={diagnosisError}
            isDiagnosing={isDiagnosing}
            onRunDiagnosis={handleRunDiagnosis}
            savedLogs={diagnosticLogs}
            isSignedIn={Boolean(user)}
            onSignInGmail={handleSignInGmail}
          />
        )}

        {activeTab === 'catalog' && (
          <FaultCatalogView
            protocolProfile={protocolProfile}
            onChangeProtocolProfile={handleChangeProtocolProfile}
            onLoadFaultToDiagnostics={handleLoadFaultFromCatalog}
          />
        )}

        {activeTab === 'isolation' && (
          <IsolationView
            pinReadings={pinReadings}
            onChangePinReading={handleChangePinReading}
            pSettings={pSettings}
            onChangePSetting={handleChangePSetting}
            activeFsmState={triggerPhase}
            onSelectFsmState={setTriggerPhase}
            onFeedToDiagnosis={handleRunDiagnosis}
          />
        )}

        {activeTab === 'recovery' && (
          <RecoveryMapView
            user={user}
            authLoading={authLoading}
            onSignInGmail={handleSignInGmail}
            onSignOutGmail={handleSignOutGmail}
            bikeProfile={bikeProfile}
            localBikeFallback={localBikeFallback}
            locationPings={locationPings}
            securityCommands={securityCommands}
            linkedDevices={linkedDevices}
            isSpeakerActive={isSpeakerActive}
            onToggleSpeakerAlarm={handleToggleSpeakerAlarm}
            onSetLockState={handleSetLockState}
            onRecordLocation={handleRecordLocation}
            onAcknowledgeCommand={handleAcknowledgeCommand}
            onRegisterDevice={handleRegisterDevice}
          />
        )}

        {activeTab === 'bridge' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setBridgeSubTab('android')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    bridgeSubTab === 'android'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Android Kotlin Bridge &amp; Security
                </button>
                <button
                  type="button"
                  onClick={() => setBridgeSubTab('aistudio')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    bridgeSubTab === 'aistudio'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Google AI Studio Setup &amp; Schema
                </button>
              </div>
              <div className="text-xs text-slate-500">
                Volt Vogue 20 · Serial 0250915251 · Protocol: {protocolProfile}
              </div>
            </div>

            {bridgeSubTab === 'android' ? (
              <AndroidBridgeView
                rawHex={rawHex}
                protocolProfile={protocolProfile}
                onLoadHexToDiagnostics={(hex) => {
                  setRawHex(hex);
                  setActiveTab('diagnostics');
                }}
              />
            ) : (
              <AiStudioView
                rawHex={rawHex}
                protocolMode={protocolMode}
                protocolProfile={protocolProfile}
                packVoltage={packVoltage}
                triggerPhase={triggerPhase}
                throttleVoltage={throttleVoltage}
                hallState={hallState}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
