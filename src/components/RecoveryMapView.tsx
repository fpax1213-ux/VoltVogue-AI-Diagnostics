import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Download,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  Plus,
  Radio,
  ShieldAlert,
  Smartphone,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BIKE_PROFILE } from '../data/voltVogueData';
import type {
  BikeLockState,
  CloudBikeProfile,
  CloudLinkedDevice,
  CloudLocationPing,
  CloudSecurityCommand,
  LocationSourceType,
  SecurityCommandType,
} from '../firebase';

interface RouteStep {
  instruction: string;
  maneuver: string;
  distanceMeters: number;
  staticDuration: string;
}

interface RecoveryRouteResult {
  distanceMeters: number;
  duration: string;
  encodedPolyline: string;
  viewport: {
    high?: { latitude: number; longitude: number };
    low?: { latitude: number; longitude: number };
  } | null;
  steps: RouteStep[];
}

interface RecoveryMapViewProps {
  user: User | null;
  authLoading: boolean;
  onSignInGmail: () => Promise<void>;
  onSignOutGmail: () => Promise<void>;
  bikeProfile: CloudBikeProfile | null;
  localBikeFallback: {
    lockState: BikeLockState;
    stolenModeActive: boolean;
    alarmRinging: boolean;
    hasLocation: boolean;
    lastLat: number;
    lastLng: number;
    lastAddress: string;
    lastSource: LocationSourceType;
    batteryPercent: number;
  };
  locationPings: CloudLocationPing[];
  securityCommands: CloudSecurityCommand[];
  linkedDevices: CloudLinkedDevice[];
  isSpeakerActive: boolean;
  onToggleSpeakerAlarm: () => Promise<void>;
  onSetLockState: (nextState: BikeLockState, stolenActive: boolean) => Promise<void>;
  onRecordLocation: (input: {
    lat: number;
    lng: number;
    accuracyMeters: number;
    source: 'BLE_LAST_SEEN' | 'GPS_TRACKER' | 'BROWSER_GPS';
    address: string;
    deviceLabel: string;
    batteryPercent: number;
  }) => Promise<void>;
  onAcknowledgeCommand: (commandId: string) => Promise<void>;
  onRegisterDevice: (input: {
    deviceName: string;
    deviceType: 'WEB_CONSOLE' | 'ANDROID_BLE_BRIDGE' | 'CELLULAR_GPS_TRACKER';
    supportsSpeaker: boolean;
    supportsRemoteLock: boolean;
  }) => Promise<void>;
}

const DEFAULT_CENTER = { lat: 37.7749, lng: -122.4194 };

function formatDurationSeconds(durationStr: string): string {
  const secs = parseInt(durationStr.replace(/[^0-9]/g, ''), 10);
  if (!Number.isFinite(secs) || secs <= 0) return '--';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hrs} hr ${rem} min`;
}

function formatDistanceMiles(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '--';
  const miles = meters / 1609.344;
  return miles < 0.2 ? `${Math.round(meters * 3.28084)} ft` : `${miles.toFixed(1)} mi`;
}

function formatTimestamp(ts?: { toDate?: () => Date }): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  return ts.toDate().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const RoutePolylineOverlay: React.FC<{
  encodedPolyline: string;
  viewport: RecoveryRouteResult['viewport'];
  bikePosition: { lat: number; lng: number } | null;
}> = ({ encodedPolyline, viewport, bikePosition }) => {
  const map = useMap();
  const geometryLib = useMapsLibrary('geometry');
  const mapsLib = useMapsLibrary('maps');
  const polylineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map || !mapsLib || !geometryLib) return;

    if (polylineRef.current) {
      polylineRef.current.setMap(null);
      polylineRef.current = null;
    }

    if (!encodedPolyline) return;

    const path = geometryLib.encoding.decodePath(encodedPolyline);
    const poly = new mapsLib.Polyline({
      path,
      strokeColor: '#DC2626',
      strokeOpacity: 0.9,
      strokeWeight: 5,
      map,
    });
    polylineRef.current = poly;

    if (viewport?.high && viewport?.low) {
      map.fitBounds({
        north: viewport.high.latitude,
        south: viewport.low.latitude,
        east: viewport.high.longitude,
        west: viewport.low.longitude,
      });
    }

    return () => {
      poly.setMap(null);
    };
  }, [map, mapsLib, geometryLib, encodedPolyline, viewport]);

  useEffect(() => {
    if (!map || !bikePosition || encodedPolyline) return;
    map.panTo(bikePosition);
    if ((map.getZoom() ?? 0) < 14) {
      map.setZoom(15);
    }
  }, [map, bikePosition, encodedPolyline]);

  return null;
};

export const RecoveryMapView: React.FC<RecoveryMapViewProps> = ({
  user,
  authLoading,
  onSignInGmail,
  onSignOutGmail,
  bikeProfile,
  localBikeFallback,
  locationPings,
  securityCommands,
  linkedDevices,
  isSpeakerActive,
  onToggleSpeakerAlarm,
  onSetLockState,
  onRecordLocation,
  onAcknowledgeCommand,
  onRegisterDevice,
}) => {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const activeBike = bikeProfile ?? localBikeFallback;
  const bikeCoords = activeBike.hasLocation
    ? { lat: activeBike.lastLat, lng: activeBike.lastLng }
    : null;

  const [infoOpen, setInfoOpen] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Manual GPS Tracker / BLE Last-Seen entry form
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [manualSource, setManualSource] = useState<'GPS_TRACKER' | 'BLE_LAST_SEEN'>('GPS_TRACKER');
  const [manualDeviceLabel, setManualDeviceLabel] = useState('Cellular GPS Tracker #1');
  const [manualBattery, setManualBattery] = useState('84');
  const [submittingPing, setSubmittingPing] = useState(false);

  // Stolen Mode Recovery Routing state
  const [originCoords, setOriginCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [travelMode, setTravelMode] = useState<'DRIVE' | 'WALK' | 'BICYCLE'>('DRIVE');
  const [routeResult, setRouteResult] = useState<RecoveryRouteResult | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Add Linked Device modal/inline form
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newDeviceType, setNewDeviceType] = useState<
    'ANDROID_BLE_BRIDGE' | 'CELLULAR_GPS_TRACKER'
  >('ANDROID_BLE_BRIDGE');
  const [addingDevice, setAddingDevice] = useState(false);

  const reverseGeocode = async (lat: number, lng: number): Promise<string> => {
    try {
      const res = await fetch(`/api/geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`);
      const data = await res.json();
      if (res.status === 429 || data?.error?.status === 'RESOURCE_EXHAUSTED') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        return '';
      }
      if (!res.ok) return '';
      return data.formattedAddress || '';
    } catch {
      return '';
    }
  };

  const handleCaptureBrowserGps = async (source: 'BLE_LAST_SEEN' | 'BROWSER_GPS') => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable on this device. Enter tracker coordinates below.');
      return;
    }

    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          const accuracyMeters = Math.round(pos.coords.accuracy || 15);
          const address = await reverseGeocode(lat, lng);
          await onRecordLocation({
            lat,
            lng,
            accuracyMeters,
            source,
            address,
            deviceLabel:
              source === 'BLE_LAST_SEEN'
                ? 'Phone BLE Last-Seen Anchor'
                : 'Current Browser GPS',
            batteryPercent: activeBike.batteryPercent || 85,
          });
          setManualLat(String(lat));
          setManualLng(String(lng));
          setInfoOpen(true);
        } catch (err: unknown) {
          setGeoError(err instanceof Error ? err.message : 'Failed to save GPS location.');
        } finally {
          setGeoBusy(false);
        }
      },
      (err) => {
        setGeoError(
          `Geolocation permission denied or timed out (${err.message}). You can manually enter coordinates from your GPS tracker below.`
        );
        setGeoBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSubmitTrackerPing = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeoError(null);
    const lat = parseFloat(manualLat);
    const lng = parseFloat(manualLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setGeoError('Enter valid latitude (-90 to 90) and longitude (-180 to 180) coordinates.');
      return;
    }

    setSubmittingPing(true);
    try {
      const address = await reverseGeocode(lat, lng);
      await onRecordLocation({
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        accuracyMeters: manualSource === 'GPS_TRACKER' ? 8 : 20,
        source: manualSource,
        address,
        deviceLabel: manualDeviceLabel.trim() || 'Volt Vogue Tracker',
        batteryPercent: Number(manualBattery) || 80,
      });
      setInfoOpen(true);
    } catch (err: unknown) {
      setGeoError(err instanceof Error ? err.message : 'Unable to save tracker ping.');
    } finally {
      setSubmittingPing(false);
    }
  };

  const computeRecoveryRoute = async (
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number },
    mode: 'DRIVE' | 'WALK' | 'BICYCLE'
  ) => {
    setRouteBusy(true);
    setRouteError(null);
    try {
      const res = await fetch('/api/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin, destination, travelMode: mode }),
      });
      const data = await res.json();
      if (res.status === 429 || data?.error?.status === 'RESOURCE_EXHAUSTED') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        throw new Error('Google Maps Routes quota reached.');
      }
      if (!res.ok) {
        throw new Error(data.error || `Routes API HTTP ${res.status}`);
      }
      setRouteResult(data);
    } catch (err: unknown) {
      setRouteError(err instanceof Error ? err.message : 'Unable to compute recovery route.');
    } finally {
      setRouteBusy(false);
    }
  };

  const handleGetDirectionsToBike = () => {
    if (!bikeCoords) {
      setRouteError('Record a BLE last-seen or GPS tracker pin first before calculating recovery directions.');
      return;
    }
    setRouteError(null);
    if (!navigator.geolocation) {
      setRouteError('Geolocation is unavailable in this browser to determine your starting point.');
      return;
    }
    setRouteBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const origin = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setOriginCoords(origin);
        await computeRecoveryRoute(origin, bikeCoords, travelMode);
      },
      (err) => {
        setRouteBusy(false);
        setRouteError(`Could not obtain your current location for directions (${err.message}).`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleToggleStolenMode = async () => {
    const nextStolen = !activeBike.stolenModeActive;
    const nextLock: BikeLockState = nextStolen ? 'STOLEN_LOCKDOWN' : 'LOCKED';
    await onSetLockState(nextLock, nextStolen);
    if (!nextStolen) {
      setRouteResult(null);
    }
  };

  const handleExportTheftReport = (format: 'txt' | 'json') => {
    const generatedAt = new Date().toISOString();
    const reportObj = {
      reportType: 'VOLT_VOGUE_20_STOLEN_BIKE_RECOVERY_REPORT',
      generatedAt,
      ownerGmail: user?.email || 'Not signed in (Local Session)',
      bike: {
        model: BIKE_PROFILE.model,
        chassisAndMotor: BIKE_PROFILE.chassis,
        serialNumber: BIKE_PROFILE.serial,
        lockState: activeBike.lockState,
        stolenModeActive: activeBike.stolenModeActive,
        speakerAlarmActive: isSpeakerActive || activeBike.alarmRinging,
      },
      lastKnownLocation: bikeCoords
        ? {
            latitude: bikeCoords.lat,
            longitude: bikeCoords.lng,
            streetAddress: activeBike.lastAddress || 'Unresolved',
            trackingSource: activeBike.lastSource,
            batteryPercent: activeBike.batteryPercent,
            googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${bikeCoords.lat},${bikeCoords.lng}`,
          }
        : null,
      recentLocationHistory: locationPings.slice(0, 10).map((p) => ({
        lat: p.lat,
        lng: p.lng,
        source: p.source,
        address: p.address,
        deviceLabel: p.deviceLabel,
        recordedAt: formatTimestamp(p.createdAt),
      })),
      remoteCommandsIssued: securityCommands.slice(0, 10).map((c) => ({
        commandType: c.commandType,
        hexPayload: c.hexPayload,
        status: c.status,
        targetDevice: c.targetDevice,
      })),
    };

    let content: string;
    let mime: string;
    let filename: string;

    if (format === 'json') {
      content = JSON.stringify(reportObj, null, 2);
      mime = 'application/json;charset=utf-8';
      filename = `volt-vogue-20-theft-report-${BIKE_PROFILE.serial}.json`;
    } else {
      content = [
        '============================================================',
        'VOLT VOGUE 20 — LOST / STOLEN E-BIKE RECOVERY & POLICE REPORT',
        '============================================================',
        `Generated UTC:     ${generatedAt}`,
        `Owner Account:     ${reportObj.ownerGmail}`,
        `Bike Model:        ${BIKE_PROFILE.model}`,
        `Motor / System:    ${BIKE_PROFILE.chassis}`,
        `Serial Number:     ${BIKE_PROFILE.serial}`,
        `Security Status:   ${activeBike.lockState} (Stolen Mode: ${activeBike.stolenModeActive ? 'ACTIVE' : 'OFF'})`,
        '',
        '--- LAST KNOWN LOCATION ---',
        bikeCoords
          ? `Coordinates:       ${bikeCoords.lat}, ${bikeCoords.lng}\nStreet Address:    ${
              activeBike.lastAddress || 'Pending reverse geocode'
            }\nTracking Source:   ${activeBike.lastSource}\nPack / Tracker %:  ${
              activeBike.batteryPercent
            }%\nMap Reference:     https://www.google.com/maps/search/?api=1&query=${bikeCoords.lat},${bikeCoords.lng}`
          : 'No GPS or BLE last-seen coordinates logged yet.',
        '',
        '--- RECENT TRACKING TIMELINE ---',
        ...(locationPings.length
          ? locationPings.slice(0, 10).map(
              (p, i) =>
                `${i + 1}. [${formatTimestamp(p.createdAt)}] ${p.source} (${p.deviceLabel}) -> ${p.lat}, ${p.lng} | ${
                  p.address || 'No street address'
                }`
            )
          : ['No historical pings recorded.']),
        '',
        '--- REMOTE LOCK & SPEAKER COMMAND LOG ---',
        ...(securityCommands.length
          ? securityCommands.slice(0, 10).map(
              (c, i) =>
                `${i + 1}. ${c.commandType} [${c.status}] -> ${c.targetDevice} (${c.hexPayload})`
            )
          : ['No remote security commands recorded.']),
      ].join('\n');
      mime = 'text/plain;charset=utf-8';
      filename = `volt-vogue-20-theft-report-${BIKE_PROFILE.serial}.txt`;
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddLinkedDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeviceName.trim() || addingDevice) return;
    setAddingDevice(true);
    try {
      await onRegisterDevice({
        deviceName: newDeviceName.trim(),
        deviceType: newDeviceType,
        supportsSpeaker: newDeviceType === 'ANDROID_BLE_BRIDGE',
        supportsRemoteLock: true,
      });
      setNewDeviceName('');
    } finally {
      setAddingDevice(false);
    }
  };

  const handleGmailLogin = async () => {
    setAuthError(null);
    try {
      await onSignInGmail();
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const pinPalette = useMemo(() => {
    if (activeBike.stolenModeActive || activeBike.lockState === 'STOLEN_LOCKDOWN') {
      return { bg: '#DC2626', border: '#991B1B', glyph: '#FFFFFF' };
    }
    if (activeBike.lockState === 'LOCKED') {
      return { bg: '#D97706', border: '#92400E', glyph: '#FFFFFF' };
    }
    return { bg: '#2563EB', border: '#1E40AF', glyph: '#FFFFFF' };
  }, [activeBike.lockState, activeBike.stolenModeActive]);

  const commandLabel = (type: SecurityCommandType) => {
    switch (type) {
      case 'LOCK_MOTOR':
        return 'Remote Motor Lock';
      case 'UNLOCK_MOTOR':
        return 'Remote Motor Unlock';
      case 'RING_SPEAKER':
        return 'Play Locator Speaker';
      case 'STOP_SPEAKER':
        return 'Stop Locator Speaker';
      case 'STOLEN_LOCKDOWN':
        return 'Stolen Lockdown';
      case 'REQUEST_GPS_PING':
        return 'Request GPS Ping';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Gmail Find-My-Device Auth Bar */}
      <div className="border-b border-slate-200 pb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Find My Bike — Remote Lock, Speaker & Recovery Map
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {BIKE_PROFILE.model} · Serial {BIKE_PROFILE.serial} · Phone BLE Last-Seen + GPS Tracker Sync
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {authLoading ? (
            <span className="text-xs text-slate-500">Checking Gmail session...</span>
          ) : user ? (
            <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-lg px-3 py-2">
              {user.photoURL && (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Gmail profile'}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full"
                />
              )}
              <div className="text-xs leading-tight">
                <div className="font-semibold text-slate-900">{user.displayName || 'Gmail Connected'}</div>
                <div className="text-slate-500">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={onSignOutGmail}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleGmailLogin}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              Sign in with Gmail to Sync Devices
            </button>
          )}
        </div>
      </div>

      {authError && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {authError}
        </div>
      )}

      {!user && !authLoading && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-blue-900">
          <div>
            <span className="font-semibold">Cloud Sync Paused:</span> Sign in with your Gmail account to persist bike locations, link your Android BLE Bridge phone, and sync Remote Lock &amp; Speaker commands across devices in Firebase.
          </div>
          <button
            type="button"
            onClick={handleGmailLogin}
            className="px-3.5 py-1.5 font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Connect Gmail
          </button>
        </div>
      )}

      {/* Stolen Mode Active Alert Banner */}
      {activeBike.stolenModeActive && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-rose-800 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4" />
              STOLEN MODE ACTIVE — Motor Lockdown Queued &amp; Recovery Tools Ready
            </div>
            <p className="text-xs text-rose-700">
              Use Recovery Directions below to navigate to the last-known pin or export the police report with Serial {BIKE_PROFILE.serial}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExportTheftReport('txt')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Police Report (.txt)
            </button>
            <button
              type="button"
              onClick={() => handleExportTheftReport('json')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-800 bg-white border border-rose-300 hover:bg-rose-100 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </button>
          </div>
        </div>
      )}

      {/* Find-My-Device Style Hardware Controls Deck */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Control 1: Play Sound (Speaker / Buzzer) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Play Sound (Speaker)</h2>
              <span
                className={`text-xs font-medium ${
                  isSpeakerActive || activeBike.alarmRinging ? 'text-rose-700' : 'text-slate-500'
                }`}
              >
                {isSpeakerActive || activeBike.alarmRinging ? '✖ Ringing' : '● Standby'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Plays a high-visibility Find-My-Phone locator chime on this device speaker and queues a full-volume alarm to your linked Android phone / bike buzzer.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleSpeakerAlarm}
            className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              isSpeakerActive || activeBike.alarmRinging
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            {isSpeakerActive || activeBike.alarmRinging ? (
              <>
                <VolumeX className="w-4 h-4" />
                Stop Locator Speaker
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" />
                Play Sound on Speaker
              </>
            )}
          </button>
        </section>

        {/* Control 2: Remote Motor Lock */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Remote Motor Lock</h2>
              <span
                className={`text-xs font-medium ${
                  activeBike.lockState === 'UNLOCKED'
                    ? 'text-emerald-700'
                    : activeBike.lockState === 'LOCKED'
                      ? 'text-amber-700'
                      : 'text-rose-700'
                }`}
              >
                {activeBike.lockState === 'UNLOCKED'
                  ? '● Unlocked'
                  : activeBike.lockState === 'LOCKED'
                    ? '▲ Locked'
                    : '✖ Lockdown'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Queues a Tuya BLE / UART immobilizer frame (<span className="font-mono">0x55 06 02</span>) to inhibit FT2040 motor drive upon next bridge contact.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onSetLockState('LOCKED', false)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeBike.lockState === 'LOCKED'
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Bike
            </button>
            <button
              type="button"
              onClick={() => onSetLockState('UNLOCKED', false)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeBike.lockState === 'UNLOCKED'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              <Unlock className="w-3.5 h-3.5" />
              Unlock
            </button>
          </div>
        </section>

        {/* Control 3: Stolen Mode & Police Report */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Lost / Stolen Mode</h2>
              <span
                className={`text-xs font-medium ${
                  activeBike.stolenModeActive ? 'text-rose-700' : 'text-slate-500'
                }`}
              >
                {activeBike.stolenModeActive ? '✖ Active' : '● Normal'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Enables lockdown status, prepares turn-by-turn Google Maps recovery routing, and generates an exportable police report.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleToggleStolenMode}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeBike.stolenModeActive
                  ? 'bg-rose-700 hover:bg-rose-800 text-white'
                  : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              {activeBike.stolenModeActive ? 'Disable Stolen Mode' : 'Mark Stolen'}
            </button>
            <button
              type="button"
              onClick={() => handleExportTheftReport('txt')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              title="Download Theft Report"
            >
              <Download className="w-3.5 h-3.5" />
              Report
            </button>
          </div>
        </section>
      </div>

      {/* Main Split: Interactive Google Map (Left 7 cols) + Location Feed & Recovery Routing (Right 5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Live Recovery Map (Google Maps Platform)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {bikeCoords
                    ? `${bikeCoords.lat.toFixed(5)}, ${bikeCoords.lng.toFixed(5)} · ${activeBike.lastSource}`
                    : 'No location recorded yet — capture Phone BLE Last-Seen or enter GPS tracker coordinates'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Recovery travel mode"
                  value={travelMode}
                  onChange={(e) => {
                    const nextMode = e.target.value as 'DRIVE' | 'WALK' | 'BICYCLE';
                    setTravelMode(nextMode);
                    if (originCoords && bikeCoords) {
                      computeRecoveryRoute(originCoords, bikeCoords, nextMode);
                    }
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="DRIVE">Drive</option>
                  <option value="WALK">Walk</option>
                  <option value="BICYCLE">Bike</option>
                </select>
                <button
                  type="button"
                  onClick={handleGetDirectionsToBike}
                  disabled={routeBusy || !bikeCoords}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  {routeBusy ? 'Routing...' : 'Recovery Directions'}
                </button>
              </div>
            </div>

            {routeError && (
              <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-800">
                {routeError}
              </div>
            )}

            <div className="h-[460px] w-full bg-slate-100 relative">
              {mapsApiKey ? (
                <APIProvider apiKey={mapsApiKey} language="en" region="US">
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    defaultCenter={bikeCoords ?? DEFAULT_CENTER}
                    defaultZoom={bikeCoords ? 15 : 11}
                    gestureHandling="greedy"
                    className="w-full h-full"
                  >
                    <RoutePolylineOverlay
                      encodedPolyline={routeResult?.encodedPolyline ?? ''}
                      viewport={routeResult?.viewport ?? null}
                      bikePosition={bikeCoords}
                    />

                    {/* Historical breadcrumb markers */}
                    {locationPings.slice(1, 10).map((ping) => (
                      <AdvancedMarker
                        key={ping.id}
                        position={{ lat: ping.lat, lng: ping.lng }}
                        title={`${ping.source} (${formatTimestamp(ping.createdAt)})`}
                      >
                        <div className="w-3 h-3 rounded-full bg-slate-700 border-2 border-white shadow-sm" />
                      </AdvancedMarker>
                    ))}

                    {/* Origin marker when Recovery Directions active */}
                    {originCoords && (
                      <AdvancedMarker position={originCoords} title="Your Recovery Location">
                        <Pin background="#0F172A" borderColor="#334155" glyphColor="#FFFFFF" />
                      </AdvancedMarker>
                    )}

                    {/* Primary Volt Vogue 20 Bike Pin */}
                    {bikeCoords && (
                      <>
                        <AdvancedMarker
                          position={bikeCoords}
                          title={`Volt Vogue 20 (${activeBike.lockState})`}
                          onClick={() => setInfoOpen(true)}
                        >
                          <Pin
                            background={pinPalette.bg}
                            borderColor={pinPalette.border}
                            glyphColor={pinPalette.glyph}
                          />
                        </AdvancedMarker>

                        {infoOpen && (
                          <InfoWindow
                            position={bikeCoords}
                            onCloseClick={() => setInfoOpen(false)}
                          >
                            <div className="p-1 max-w-xs space-y-1 text-xs text-slate-800">
                              <div className="font-bold text-slate-900">
                                {BIKE_PROFILE.model} ({BIKE_PROFILE.serial})
                              </div>
                              <div>
                                Status: <span className="font-semibold">{activeBike.lockState}</span>
                              </div>
                              <div>
                                Source: <span className="font-mono">{activeBike.lastSource}</span>
                              </div>
                              {activeBike.lastAddress && (
                                <div className="text-slate-600">{activeBike.lastAddress}</div>
                              )}
                              <div className="font-mono text-[11px] text-slate-500">
                                {bikeCoords.lat.toFixed(6)}, {bikeCoords.lng.toFixed(6)} · Battery{' '}
                                {activeBike.batteryPercent}%
                              </div>
                            </div>
                          </InfoWindow>
                        )}
                      </>
                    )}
                  </GoogleMap>
                </APIProvider>
              ) : (
                <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center text-xs text-slate-600">
                  <MapPin className="w-7 h-7 text-slate-400 mb-2" />
                  <p className="font-semibold text-slate-800">Google Maps API Key Pending</p>
                  <p className="mt-1 max-w-sm">
                    Restart the dev server or confirm VITE_GOOGLE_MAPS_API_KEY in Secrets to render the interactive recovery map.
                  </p>
                </div>
              )}
            </div>

            {activeBike.lastAddress && (
              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-700">
                  <span className="font-semibold text-slate-900">Resolved Address:</span>{' '}
                  {activeBike.lastAddress}
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  Tracker Battery {activeBike.batteryPercent}%
                </span>
              </div>
            )}
          </section>

          {/* Turn-by-Turn Recovery Directions Panel */}
          {routeResult && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Recovery Route ({travelMode})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Computed via Google Maps Routes API from your current location to the bike pin
                  </p>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-900 font-semibold">
                  {formatDistanceMiles(routeResult.distanceMeters)} ·{' '}
                  {formatDurationSeconds(routeResult.duration)}
                </div>
              </div>
              <ol className="space-y-2 text-xs text-slate-700 max-h-60 overflow-y-auto pr-1">
                {routeResult.steps.map((step, idx) => (
                  <li
                    key={idx}
                    className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0"
                  >
                    <span>
                      <span className="font-mono text-slate-400 mr-2">{idx + 1}.</span>
                      {step.instruction}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                      {formatDistanceMiles(step.distanceMeters)}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        {/* Right Column: Record BLE/GPS Location + Linked Devices + Command Queue */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                01. Record BLE Last-Seen or GPS Tracker Feed
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Anchor your phone&rsquo;s current GPS when parking/disconnecting BLE, or log coordinates from an onboard cellular GPS tracker.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={geoBusy}
                onClick={() => handleCaptureBrowserGps('BLE_LAST_SEEN')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5" />
                {geoBusy ? 'Locating...' : 'Pin BLE Last-Seen'}
              </button>
              <button
                type="button"
                disabled={geoBusy}
                onClick={() => handleCaptureBrowserGps('BROWSER_GPS')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                Use Current GPS
              </button>
            </div>

            {geoError && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                {geoError}
              </div>
            )}

            <form onSubmit={handleSubmitTrackerPing} className="space-y-3 pt-2 border-t border-slate-100">
              <div className="text-xs font-medium text-slate-700">
                Ingest External GPS Tracker Coordinates
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="tracker-lat" className="block text-[11px] text-slate-500 mb-1">
                    Latitude
                  </label>
                  <input
                    id="tracker-lat"
                    type="text"
                    value={manualLat}
                    onChange={(e) => setManualLat(e.target.value)}
                    placeholder="37.774929"
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="tracker-lng" className="block text-[11px] text-slate-500 mb-1">
                    Longitude
                  </label>
                  <input
                    id="tracker-lng"
                    type="text"
                    value={manualLng}
                    onChange={(e) => setManualLng(e.target.value)}
                    placeholder="-122.419416"
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="tracker-source" className="block text-[11px] text-slate-500 mb-1">
                    Source Type
                  </label>
                  <select
                    id="tracker-source"
                    value={manualSource}
                    onChange={(e) =>
                      setManualSource(e.target.value as 'GPS_TRACKER' | 'BLE_LAST_SEEN')
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="GPS_TRACKER">GPS Tracker Feed</option>
                    <option value="BLE_LAST_SEEN">Phone BLE Last-Seen</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tracker-battery" className="block text-[11px] text-slate-500 mb-1">
                    Tracker Battery (%)
                  </label>
                  <input
                    id="tracker-battery"
                    type="number"
                    min={0}
                    max={100}
                    value={manualBattery}
                    onChange={(e) => setManualBattery(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Tracker device label"
                  value={manualDeviceLabel}
                  onChange={(e) => setManualDeviceLabel(e.target.value)}
                  placeholder="Tracker label"
                  className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={submittingPing || !manualLat.trim() || !manualLng.trim()}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {submittingPing ? 'Saving...' : 'Update Pin'}
                </button>
              </div>
            </form>
          </section>

          {/* Linked Gmail Devices */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                02. Gmail-Linked Find-My-Bike Devices
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Devices signed into your Gmail account receiving remote lock &amp; speaker ring commands
              </p>
            </div>

            {linkedDevices.length > 0 ? (
              <ul className="divide-y divide-slate-100 text-xs">
                {linkedDevices.map((dev) => (
                  <li key={dev.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 flex items-center gap-1.5 truncate">
                        <Smartphone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{dev.deviceName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {dev.deviceType.replace(/_/g, ' ')} ·{' '}
                        {dev.supportsSpeaker ? 'Speaker Alarm' : 'Silent'} ·{' '}
                        {dev.supportsRemoteLock ? 'Lock Relay' : 'Monitor Only'}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                        dev.status === 'ONLINE' ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {dev.status === 'ONLINE' ? '● Online' : `● ${dev.status}`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">
                Sign in with Gmail to register this console, your Android BLE Bridge phone, and any GPS tracker.
              </p>
            )}

            {user && (
              <form onSubmit={handleAddLinkedDevice} className="pt-3 border-t border-slate-100 flex gap-2">
                <input
                  type="text"
                  value={newDeviceName}
                  onChange={(e) => setNewDeviceName(e.target.value)}
                  placeholder="e.g., Pixel 9 Android BLE Bridge"
                  aria-label="New device name"
                  className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <select
                  aria-label="New device type"
                  value={newDeviceType}
                  onChange={(e) =>
                    setNewDeviceType(
                      e.target.value as 'ANDROID_BLE_BRIDGE' | 'CELLULAR_GPS_TRACKER'
                    )
                  }
                  className="px-2 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="ANDROID_BLE_BRIDGE">Android Phone</option>
                  <option value="CELLULAR_GPS_TRACKER">GPS Tracker</option>
                </select>
                <button
                  type="submit"
                  disabled={addingDevice || !newDeviceName.trim()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </form>
            )}
          </section>

          {/* Remote Command Queue */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="pb-2 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                03. Remote Lock &amp; Speaker Command Queue
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live Firestore command ledger synced to Android RemoteSecurityService.kt
              </p>
            </div>

            {securityCommands.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                      <th className="py-2 pr-2">Command</th>
                      <th className="py-2 pr-2">Hex Frame</th>
                      <th className="py-2 text-right">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {securityCommands.slice(0, 8).map((cmd) => (
                      <tr key={cmd.id}>
                        <td className="py-2 pr-2">
                          <div className="font-medium text-slate-900">
                            {commandLabel(cmd.commandType)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatTimestamp(cmd.createdAt)}
                          </div>
                        </td>
                        <td className="py-2 pr-2 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          {cmd.hexPayload}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">
                          {cmd.status === 'QUEUED' ? (
                            <button
                              type="button"
                              onClick={() => onAcknowledgeCommand(cmd.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                              title="Simulate Android BLE Bridge execution acknowledgment"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Ack Bridge
                            </button>
                          ) : (
                            <span className="text-[11px] font-medium text-emerald-700">
                              ● Acked
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-2">
                No remote lock or speaker commands queued yet. Trigger Play Sound or Lock Bike above.
              </p>
            )}
          </section>
        </div>
      </div>

      {/* Location History Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              04. Recorded Bike Location History
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chronological BLE last-seen anchors and GPS tracker updates
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {locationPings.length} ping{locationPings.length === 1 ? '' : 's'}
          </span>
        </div>

        {locationPings.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Source &amp; Device</th>
                  <th className="py-2 pr-3">Coordinates</th>
                  <th className="py-2 pr-3">Resolved Street Address</th>
                  <th className="py-2 text-right">Battery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {locationPings.slice(0, 12).map((ping) => (
                  <tr key={ping.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatTimestamp(ping.createdAt)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-900">{ping.source}</div>
                      <div className="text-[11px] text-slate-500">{ping.deviceLabel}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {ping.lat.toFixed(5)}, {ping.lng.toFixed(5)}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 max-w-md truncate">
                      {ping.address || 'Coordinates recorded'}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {ping.batteryPercent}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-500 py-4 text-center">
            No bike location pings saved yet. Click &ldquo;Pin BLE Last-Seen&rdquo; or enter GPS tracker coordinates above.
          </p>
        )}
      </section>
    </div>
  );
};
