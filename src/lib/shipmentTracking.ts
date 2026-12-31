import {
  ShipmentTrackingEvent,
  ShipmentTrackingEventType,
  ShipmentTrackingStage,
  WholesaleOrder,
} from '../types';

export interface LogTrackingEventInput {
  eventType: ShipmentTrackingEventType;
  stage?: ShipmentTrackingStage;
  checkpointLabel: string;
  ghanaPostGps?: string;
  plusCode?: string;
  latitude?: number;
  longitude?: number;
  liveLocationSharing?: boolean;
  temperatureC?: number;
  humidityPct?: number;
  coldChainTargetMinC?: number;
  coldChainTargetMaxC?: number;
  coldChainMaxHumidityPct?: number;
  estimatedArrivalAtMs?: number;
  carrierVehiclePlate?: string;
  carrierDriverName?: string;
  carrierDriverPhone?: string;
  notes?: string;
}

export interface DispatchMetadataInput {
  carrierVehiclePlate?: string;
  carrierDriverName?: string;
  carrierDriverPhone?: string;
  estimatedArrivalAtMs?: number;
  coldChainTargetMinC?: number;
  coldChainTargetMaxC?: number;
  coldChainMaxHumidityPct?: number;
}

export interface TrackingStageSpec {
  id: ShipmentTrackingStage;
  label: string;
  shortLabel: string;
  progressPct: number;
}

export const SHIPMENT_TRACKING_STAGES: TrackingStageSpec[] = [
  { id: 'staged_at_farm', label: 'Staged at Origin Farm', shortLabel: 'Staged', progressPct: 12 },
  { id: 'departed_origin', label: 'Departed Origin Gate', shortLabel: 'Departed', progressPct: 30 },
  { id: 'hub_checkpoint', label: 'Regional Cold-Chain Hub', shortLabel: 'Hub Scan', progressPct: 54 },
  {
    id: 'customs_inspection',
    label: 'Phytosanitary / Weight Check',
    shortLabel: 'Inspection',
    progressPct: 72,
  },
  { id: 'out_for_delivery', label: 'Out for Final Delivery', shortLabel: 'Last Mile', progressPct: 88 },
  { id: 'arrived_dropoff', label: 'Arrived at Consignee Drop-Off', shortLabel: 'Arrived', progressPct: 100 },
];

export interface ColdChainProfilePreset {
  id: string;
  label: string;
  minC: number;
  maxC: number;
  maxHumidityPct: number;
}

export const COLD_CHAIN_PRESETS: ColdChainProfilePreset[] = [
  { id: 'fresh_produce', label: 'Chilled Produce (2–8 °C)', minC: 2, maxC: 8, maxHumidityPct: 88 },
  { id: 'frozen_cargo', label: 'Frozen Cold-Chain (-20 to -12 °C)', minC: -20, maxC: -12, maxHumidityPct: 80 },
  { id: 'cool_tubers', label: 'Cool Root / Tubers (10–16 °C)', minC: 10, maxC: 16, maxHumidityPct: 82 },
  { id: 'dry_grains', label: 'Dry Grain Ambient (12–28 °C)', minC: 12, maxC: 28, maxHumidityPct: 65 },
];

export const TRACKING_EVENT_TYPE_LABELS: Record<ShipmentTrackingEventType, string> = {
  checkpoint: 'Transit Waypoint',
  gps_ping: 'Live GPS Ping',
  cold_chain_log: 'Cold-Chain Sensor',
  eta_update: 'ETA Update',
};

export function getTrackingStageMeta(stage?: ShipmentTrackingStage): TrackingStageSpec | null {
  if (!stage) return null;
  return SHIPMENT_TRACKING_STAGES.find((s) => s.id === stage) || null;
}

export function getTrackingProgressPct(order: WholesaleOrder): number {
  if (order.status === 'delivered') return 100;
  const stageMeta = getTrackingStageMeta(order.trackingStage);
  if (stageMeta) return stageMeta.progressPct;
  if (order.status === 'in_transit') return 35;
  if (order.status === 'escrow_funded') return 10;
  return 0;
}

export function resolveColdChainThresholds(order: WholesaleOrder): {
  minC: number;
  maxC: number;
  maxHumidityPct: number;
} {
  const minC =
    typeof order.coldChainTargetMinC === 'number' && Number.isFinite(order.coldChainTargetMinC)
      ? order.coldChainTargetMinC
      : 2;
  const maxC =
    typeof order.coldChainTargetMaxC === 'number' && Number.isFinite(order.coldChainTargetMaxC)
      ? Math.max(minC, order.coldChainTargetMaxC)
      : 10;
  const maxHumidityPct =
    typeof order.coldChainMaxHumidityPct === 'number' && Number.isFinite(order.coldChainMaxHumidityPct)
      ? order.coldChainMaxHumidityPct
      : 85;
  return { minC, maxC, maxHumidityPct };
}

export function isColdChainReadingBreached(params: {
  temperatureC?: number;
  humidityPct?: number;
  minC: number;
  maxC: number;
  maxHumidityPct: number;
}): boolean {
  const { temperatureC, humidityPct, minC, maxC, maxHumidityPct } = params;
  if (typeof temperatureC === 'number' && Number.isFinite(temperatureC)) {
    if (temperatureC < minC || temperatureC > maxC) return true;
  }
  if (typeof humidityPct === 'number' && Number.isFinite(humidityPct)) {
    if (humidityPct > maxHumidityPct) return true;
  }
  return false;
}

export function formatEtaCountdown(estimatedArrivalAtMs?: number, nowMs: number = Date.now()): string {
  if (!estimatedArrivalAtMs || !Number.isFinite(estimatedArrivalAtMs)) {
    return 'ETA not set';
  }
  const diffMs = estimatedArrivalAtMs - nowMs;
  const absMins = Math.max(1, Math.round(Math.abs(diffMs) / 60_000));
  const days = Math.floor(absMins / (60 * 24));
  const hours = Math.floor((absMins % (60 * 24)) / 60);
  const mins = absMins % 60;
  const duration =
    days > 0
      ? `${days}d ${hours}h`
      : hours > 0
      ? `${hours}h ${mins}m`
      : `${mins}m`;
  return diffMs >= 0 ? `Arriving in ${duration}` : `Overdue by ${duration}`;
}

export function formatEtaDateTime(estimatedArrivalAtMs?: number): string {
  if (!estimatedArrivalAtMs || !Number.isFinite(estimatedArrivalAtMs)) return '—';
  return new Date(estimatedArrivalAtMs).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function computeColdChainStats(events: ShipmentTrackingEvent[]) {
  const readings = events.filter(
    (e) => typeof e.temperatureC === 'number' || typeof e.humidityPct === 'number'
  );
  const temps = readings
    .map((e) => e.temperatureC)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const humidities = readings
    .map((e) => e.humidityPct)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const breachCount = readings.filter((e) => e.coldChainAlert === true).length;

  return {
    readingCount: readings.length,
    minTempC: temps.length > 0 ? Math.min(...temps) : null,
    maxTempC: temps.length > 0 ? Math.max(...temps) : null,
    latestTempC: temps.length > 0 ? temps[0] : null,
    latestHumidityPct: humidities.length > 0 ? humidities[0] : null,
    breachCount,
  };
}
