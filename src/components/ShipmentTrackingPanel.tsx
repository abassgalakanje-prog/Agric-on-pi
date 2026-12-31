import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  MapPin,
  Navigation,
  ShieldCheck,
  Thermometer,
  Truck,
} from 'lucide-react';
import { buildMapDirectionsHref, captureDeviceGps } from '../lib/locators';
import {
  COLD_CHAIN_PRESETS,
  computeColdChainStats,
  formatEtaCountdown,
  formatEtaDateTime,
  getTrackingProgressPct,
  getTrackingStageMeta,
  isColdChainReadingBreached,
  LogTrackingEventInput,
  resolveColdChainThresholds,
  SHIPMENT_TRACKING_STAGES,
  TRACKING_EVENT_TYPE_LABELS,
} from '../lib/shipmentTracking';
import {
  ShipmentTrackingEvent,
  ShipmentTrackingEventType,
  ShipmentTrackingStage,
  WholesaleOrder,
} from '../types';

interface ShipmentTrackingPanelProps {
  order: WholesaleOrder;
  trackingEvents: ShipmentTrackingEvent[];
  trackingLoading?: boolean;
  canLogTracking: boolean;
  nowMs: number;
  onLogTrackingEvent?: (order: WholesaleOrder, input: LogTrackingEventInput) => Promise<void>;
}

const DEFAULT_STAGE_LABELS: Record<ShipmentTrackingStage, string> = {
  staged_at_farm: 'Lot staged and sealed at origin farm loading bay',
  departed_origin: 'Carrier departed origin gate toward regional corridor',
  hub_checkpoint: 'Arrived at regional cold-chain consolidation hub',
  customs_inspection: 'Cleared phytosanitary and weighbridge inspection',
  out_for_delivery: 'Vehicle out for final-mile consignee delivery',
  arrived_dropoff: 'Arrived at buyer receiving dock for inspection',
};

function toLocalDatetimeInputValue(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const ShipmentTrackingPanel: React.FC<ShipmentTrackingPanelProps> = ({
  order,
  trackingEvents,
  trackingLoading = false,
  canLogTracking,
  nowMs,
  onLogTrackingEvent,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ShipmentTrackingEventType>('checkpoint');
  const [submitting, setSubmitting] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const thresholds = useMemo(() => resolveColdChainThresholds(order), [order]);

  // Form states
  const [stage, setStage] = useState<ShipmentTrackingStage>(
    order.trackingStage || (order.status === 'in_transit' ? 'departed_origin' : 'staged_at_farm')
  );
  const [checkpointLabel, setCheckpointLabel] = useState<string>(
    DEFAULT_STAGE_LABELS[order.trackingStage || 'departed_origin']
  );
  const [ghanaPostGps, setGhanaPostGps] = useState<string>('');
  const [plusCode, setPlusCode] = useState<string>('');
  const [latInput, setLatInput] = useState<string>(
    typeof order.liveLocationLat === 'number' ? String(order.liveLocationLat) : ''
  );
  const [lngInput, setLngInput] = useState<string>(
    typeof order.liveLocationLng === 'number' ? String(order.liveLocationLng) : ''
  );
  const [liveSharing, setLiveSharing] = useState<boolean>(order.liveLocationSharing ?? true);

  const [vehiclePlate, setVehiclePlate] = useState<string>(order.carrierVehiclePlate || '');
  const [driverName, setDriverName] = useState<string>(order.carrierDriverName || '');
  const [driverPhone, setDriverPhone] = useState<string>(order.carrierDriverPhone || '');

  const [targetMinCInput, setTargetMinCInput] = useState<string>(String(thresholds.minC));
  const [targetMaxCInput, setTargetMaxCInput] = useState<string>(String(thresholds.maxC));
  const [targetMaxHumidityInput, setTargetMaxHumidityInput] = useState<string>(
    String(thresholds.maxHumidityPct)
  );
  const [tempInput, setTempInput] = useState<string>(
    typeof order.latestTempC === 'number' ? String(order.latestTempC) : String(thresholds.minC + 2)
  );
  const [humidityInput, setHumidityInput] = useState<string>(
    typeof order.latestHumidityPct === 'number' ? String(order.latestHumidityPct) : '74'
  );

  const [etaInput, setEtaInput] = useState<string>(
    toLocalDatetimeInputValue(order.estimatedArrivalAtMs || Date.now() + 24 * 3_600_000)
  );
  const [notes, setNotes] = useState<string>('');

  useEffect(() => {
    const resolved = resolveColdChainThresholds(order);
    const nextStage: ShipmentTrackingStage =
      order.trackingStage || (order.status === 'in_transit' ? 'departed_origin' : 'staged_at_farm');
    setStage(nextStage);
    setCheckpointLabel(DEFAULT_STAGE_LABELS[nextStage]);
    setVehiclePlate(order.carrierVehiclePlate || '');
    setDriverName(order.carrierDriverName || '');
    setDriverPhone(order.carrierDriverPhone || '');
    setLatInput(typeof order.liveLocationLat === 'number' ? String(order.liveLocationLat) : '');
    setLngInput(typeof order.liveLocationLng === 'number' ? String(order.liveLocationLng) : '');
    setLiveSharing(order.liveLocationSharing ?? true);
    setTargetMinCInput(String(resolved.minC));
    setTargetMaxCInput(String(resolved.maxC));
    setTargetMaxHumidityInput(String(resolved.maxHumidityPct));
    if (typeof order.latestTempC === 'number') setTempInput(String(order.latestTempC));
    if (typeof order.latestHumidityPct === 'number') setHumidityInput(String(order.latestHumidityPct));
    if (order.estimatedArrivalAtMs) setEtaInput(toLocalDatetimeInputValue(order.estimatedArrivalAtMs));
    setFormError(null);
  }, [order.id]);

  const progressPct = getTrackingProgressPct(order);
  const currentStageMeta = getTrackingStageMeta(order.trackingStage);
  const canEditStatus =
    canLogTracking &&
    Boolean(onLogTrackingEvent) &&
    ['escrow_funded', 'in_transit', 'disputed'].includes(order.status);

  const stats = useMemo(() => computeColdChainStats(trackingEvents), [trackingEvents]);
  const latestTemp =
    typeof order.latestTempC === 'number' ? order.latestTempC : stats.latestTempC;
  const latestHumidity =
    typeof order.latestHumidityPct === 'number' ? order.latestHumidityPct : stats.latestHumidityPct;
  const breachCount = Math.max(order.coldChainBreachCount || 0, stats.breachCount);

  const etaCountdown = formatEtaCountdown(order.estimatedArrivalAtMs, nowMs);
  const isEtaOverdue =
    Boolean(order.estimatedArrivalAtMs) &&
    order.status !== 'delivered' &&
    order.estimatedArrivalAtMs! < nowMs;

  const hasLiveCoords =
    typeof order.liveLocationLat === 'number' &&
    Number.isFinite(order.liveLocationLat) &&
    typeof order.liveLocationLng === 'number' &&
    Number.isFinite(order.liveLocationLng);

  // Sensor timeline ordered oldest -> newest for the chart
  const sensorReadings = useMemo(
    () =>
      [...trackingEvents]
        .filter((e) => typeof e.temperatureC === 'number' || typeof e.humidityPct === 'number')
        .sort((a, b) => a.recordedAtMs - b.recordedAtMs)
        .slice(-24),
    [trackingEvents]
  );

  const chartModel = useMemo(() => {
    const tempEvents = sensorReadings.filter(
      (e): e is ShipmentTrackingEvent & { temperatureC: number } =>
        typeof e.temperatureC === 'number' && Number.isFinite(e.temperatureC)
    );
    if (tempEvents.length === 0) return null;

    const allVals = [
      ...tempEvents.map((e) => e.temperatureC),
      thresholds.minC,
      thresholds.maxC,
    ];
    const minVal = Math.floor(Math.min(...allVals) - 2);
    const maxVal = Math.ceil(Math.max(...allVals) + 2);
    const span = Math.max(4, maxVal - minVal);
    const width = 520;
    const height = 108;
    const padX = 16;
    const padY = 12;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const yFor = (val: number) => padY + ((maxVal - val) / span) * innerH;
    const points = tempEvents.map((evt, idx) => {
      const x =
        tempEvents.length === 1
          ? padX + innerW / 2
          : padX + (idx / (tempEvents.length - 1)) * innerW;
      const y = yFor(evt.temperatureC);
      return {
        x,
        y,
        temp: evt.temperatureC,
        humidity: evt.humidityPct,
        alert: Boolean(evt.coldChainAlert),
        label: evt.checkpointLabel,
        time: evt.recordedAtMs,
      };
    });

    const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const minLineY = yFor(thresholds.minC);
    const maxLineY = yFor(thresholds.maxC);
    const bandTop = Math.min(minLineY, maxLineY);
    const bandHeight = Math.abs(minLineY - maxLineY);

    return {
      width,
      height,
      padX,
      innerW,
      points,
      polylinePoints,
      bandTop,
      bandHeight,
      minLineY,
      maxLineY,
    };
  }, [sensorReadings, thresholds]);

  const draftMinC = Number(targetMinCInput);
  const draftMaxC = Number(targetMaxCInput);
  const draftMaxHum = Number(targetMaxHumidityInput);
  const draftTemp = tempInput.trim() === '' ? undefined : Number(tempInput);
  const draftHum = humidityInput.trim() === '' ? undefined : Number(humidityInput);
  const previewBreach = isColdChainReadingBreached({
    temperatureC: typeof draftTemp === 'number' && Number.isFinite(draftTemp) ? draftTemp : undefined,
    humidityPct: typeof draftHum === 'number' && Number.isFinite(draftHum) ? draftHum : undefined,
    minC: Number.isFinite(draftMinC) ? draftMinC : thresholds.minC,
    maxC: Number.isFinite(draftMaxC) ? draftMaxC : thresholds.maxC,
    maxHumidityPct: Number.isFinite(draftMaxHum) ? draftMaxHum : thresholds.maxHumidityPct,
  });

  const handleCaptureGps = async () => {
    setFormError(null);
    setGpsLoading(true);
    try {
      const point = await captureDeviceGps();
      setLatInput(String(point.latitude));
      setLngInput(String(point.longitude));
      setLiveSharing(true);
      if (!checkpointLabel.trim()) {
        setCheckpointLabel('Live carrier GPS check-in');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to capture GPS coordinates.');
    } finally {
      setGpsLoading(false);
    }
  };

  const applyEtaPresetHours = (hours: number) => {
    const nextMs = Date.now() + hours * 3_600_000;
    setEtaInput(toLocalDatetimeInputValue(nextMs));
    if (activeTab === 'eta_update') {
      setCheckpointLabel(`Updated shipment ETA (+${hours}h window)`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onLogTrackingEvent) return;
    setFormError(null);

    const cleanLabel = checkpointLabel.trim();
    if (cleanLabel.length < 2) {
      setFormError('Provide a descriptive checkpoint or telemetry label.');
      return;
    }

    const latParsed = latInput.trim() ? Number(latInput.trim()) : undefined;
    const lngParsed = lngInput.trim() ? Number(lngInput.trim()) : undefined;
    if ((latParsed !== undefined) !== (lngParsed !== undefined)) {
      setFormError('Enter both latitude and longitude coordinates, or leave both empty.');
      return;
    }
    if (
      latParsed !== undefined &&
      (!Number.isFinite(latParsed) || latParsed < -90 || latParsed > 90)
    ) {
      setFormError('Latitude must be between -90 and 90.');
      return;
    }
    if (
      lngParsed !== undefined &&
      (!Number.isFinite(lngParsed) || lngParsed < -180 || lngParsed > 180)
    ) {
      setFormError('Longitude must be between -180 and 180.');
      return;
    }
    if (activeTab === 'gps_ping' && latParsed === undefined && !vehiclePlate.trim()) {
      setFormError('Capture GPS coordinates or enter a vehicle plate for a GPS/carrier update.');
      return;
    }

    const parsedTemp =
      activeTab === 'cold_chain_log' && tempInput.trim() !== '' ? Number(tempInput) : undefined;
    const parsedHum =
      activeTab === 'cold_chain_log' && humidityInput.trim() !== ''
        ? Number(humidityInput)
        : undefined;
    if (activeTab === 'cold_chain_log') {
      if (parsedTemp === undefined && parsedHum === undefined) {
        setFormError('Enter a temperature (°C) or humidity (% RH) reading.');
        return;
      }
      if (parsedTemp !== undefined && (!Number.isFinite(parsedTemp) || parsedTemp < -50 || parsedTemp > 80)) {
        setFormError('Temperature must be between -50 °C and 80 °C.');
        return;
      }
      if (parsedHum !== undefined && (!Number.isFinite(parsedHum) || parsedHum < 0 || parsedHum > 100)) {
        setFormError('Humidity must be between 0% and 100%.');
        return;
      }
    }

    let parsedEtaMs: number | undefined;
    if (etaInput.trim() && (activeTab === 'eta_update' || activeTab === 'checkpoint')) {
      const ms = new Date(etaInput).getTime();
      if (Number.isFinite(ms) && ms > 0) {
        parsedEtaMs = ms;
      } else if (activeTab === 'eta_update') {
        setFormError('Select a valid estimated arrival date and time.');
        return;
      }
    }
    if (activeTab === 'eta_update' && !parsedEtaMs) {
      setFormError('Select a valid estimated arrival date and time.');
      return;
    }

    const minCNum = Number.isFinite(draftMinC) ? draftMinC : thresholds.minC;
    const maxCNum = Number.isFinite(draftMaxC) ? Math.max(minCNum, draftMaxC) : thresholds.maxC;
    const maxHumNum = Number.isFinite(draftMaxHum)
      ? Math.min(100, Math.max(0, draftMaxHum))
      : thresholds.maxHumidityPct;

    const payload: LogTrackingEventInput = {
      eventType: activeTab,
      ...(activeTab === 'checkpoint' ? { stage } : {}),
      checkpointLabel: cleanLabel,
      ...(ghanaPostGps.trim() ? { ghanaPostGps: ghanaPostGps.trim().toUpperCase() } : {}),
      ...(plusCode.trim() ? { plusCode: plusCode.trim().toUpperCase() } : {}),
      ...(latParsed !== undefined && lngParsed !== undefined
        ? { latitude: latParsed, longitude: lngParsed, liveLocationSharing: liveSharing }
        : activeTab === 'gps_ping'
        ? { liveLocationSharing: liveSharing }
        : {}),
      ...(parsedTemp !== undefined ? { temperatureC: parsedTemp } : {}),
      ...(parsedHum !== undefined ? { humidityPct: parsedHum } : {}),
      ...(activeTab === 'cold_chain_log'
        ? {
            coldChainTargetMinC: minCNum,
            coldChainTargetMaxC: maxCNum,
            coldChainMaxHumidityPct: maxHumNum,
          }
        : {}),
      ...(parsedEtaMs ? { estimatedArrivalAtMs: parsedEtaMs } : {}),
      ...(vehiclePlate.trim() ? { carrierVehiclePlate: vehiclePlate.trim().toUpperCase() } : {}),
      ...(driverName.trim() ? { carrierDriverName: driverName.trim() } : {}),
      ...(driverPhone.trim() ? { carrierDriverPhone: driverPhone.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };

    setSubmitting(true);
    try {
      await onLogTrackingEvent(order, payload);
      setNotes('');
      setGhanaPostGps('');
      setPlusCode('');
      setComposerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save tracking log.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border border-[#E2E5DF] rounded-xl bg-white overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 py-3.5 bg-[#F8F8F6] border-b border-[#E2E5DF] flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#18221D]">
            <Navigation className="w-3.5 h-3.5 text-[#1B4332]" />
            <span>Live Shipment Waypoints &amp; Cold-Chain Telemetry</span>
          </div>
          <div className="text-[11px] text-[#4A5A52] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              Stage: <strong className="font-medium text-[#18221D]">{currentStageMeta?.label || (order.status === 'delivered' ? 'Arrived at Drop-Off' : 'Awaiting first waypoint')}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {trackingEvents.length || order.trackingEventCount || 0} logged{' '}
              {(trackingEvents.length || order.trackingEventCount || 0) === 1 ? 'event' : 'events'}
            </span>
          </div>
        </div>

        {canEditStatus && (
          <button
            type="button"
            onClick={() => setComposerOpen((prev) => !prev)}
            className="px-3 py-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] whitespace-nowrap shrink-0"
          >
            {composerOpen ? 'Close Logger' : 'Log Waypoint / Telemetry'}
          </button>
        )}
      </div>

      {/* 6-Stage Corridor Progress */}
      <div className="px-4 py-3.5 border-b border-[#E2E5DF] space-y-2.5">
        <div className="w-full h-1.5 bg-[#ECEEE8] rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              breachCount > 0 || order.status === 'disputed' ? 'bg-[#B45309]' : 'bg-[#1B4332]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px]">
          {SHIPMENT_TRACKING_STAGES.map((spec) => {
            const reached = progressPct >= spec.progressPct;
            const active = order.trackingStage === spec.id;
            return (
              <div
                key={spec.id}
                className={`leading-tight ${
                  active
                    ? 'font-semibold text-[#1B4332]'
                    : reached
                    ? 'text-[#18221D] font-medium'
                    : 'text-[#6B7280]'
                }`}
              >
                {spec.shortLabel}
              </div>
            );
          })}
        </div>
      </div>

      {/* 4-Column Telemetry Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5DF] border-b border-[#E2E5DF] text-xs">
        <div className="p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280]">
            <Truck className="w-3.5 h-3.5 text-[#1B4332]" />
            <span>Carrier &amp; Vehicle</span>
          </div>
          <div className="font-mono font-semibold text-[#18221D] tabular-nums">
            {order.carrierVehiclePlate || 'Plate Pending'}
          </div>
          <div className="text-[11px] text-[#4A5A52] truncate">
            {order.carrierDriverName ||
              (order.logisticsMode === 'local_distributor'
                ? order.distributorName
                : 'Direct Farm Pickup')}
            {order.carrierDriverPhone ? ` · ${order.carrierDriverPhone}` : ''}
          </div>
        </div>

        <div className="p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280]">
            <Compass className="w-3.5 h-3.5 text-[#1B4332]" />
            <span>Live Location</span>
          </div>
          {hasLiveCoords ? (
            <>
              <div className="font-mono font-semibold text-[#18221D] tabular-nums">
                {order.liveLocationLat!.toFixed(4)}, {order.liveLocationLng!.toFixed(4)}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[#4A5A52]">
                <span>
                  {order.liveLocationSharing === false ? 'Last pin' : 'Live GPS'}
                  {order.liveLocationUpdatedAtMs
                    ? ` · ${new Date(order.liveLocationUpdatedAtMs).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : ''}
                </span>
                <a
                  href={buildMapDirectionsHref({
                    latitude: order.liveLocationLat,
                    longitude: order.liveLocationLng,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-[#1B4332] font-medium hover:underline"
                >
                  <span>Pin</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            </>
          ) : (
            <>
              <div className="font-medium text-[#4A5A52]">Awaiting GPS ping</div>
              <div className="text-[11px] text-[#6B7280]">
                {order.deliveryGhanaPostGps || order.deliveryRegion}
              </div>
            </>
          )}
        </div>

        <div className="p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280]">
            <Clock className="w-3.5 h-3.5 text-[#1B4332]" />
            <span>Estimated Arrival</span>
          </div>
          <div
            className={`font-mono font-semibold tabular-nums ${
              isEtaOverdue ? 'text-[#B91C1C]' : 'text-[#18221D]'
            }`}
          >
            {order.status === 'delivered' ? 'Arrived & Released' : etaCountdown}
          </div>
          <div className="text-[11px] text-[#4A5A52] font-mono tabular-nums">
            {formatEtaDateTime(order.estimatedArrivalAtMs)}
          </div>
        </div>

        <div className="p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280]">
            <Thermometer className="w-3.5 h-3.5 text-[#1B4332]" />
            <span>Cold-Chain Status</span>
          </div>
          {latestTemp !== null || latestHumidity !== null ? (
            <>
              <div className="font-mono font-semibold text-[#18221D] tabular-nums">
                {latestTemp !== null ? `${latestTemp.toFixed(1)} °C` : '—'}
                {latestHumidity !== null ? ` · ${latestHumidity.toFixed(0)}% RH` : ''}
              </div>
              <div
                className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                  breachCount > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {breachCount > 0 ? (
                  <>
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>
                      {breachCount} {breachCount === 1 ? 'Excursion' : 'Excursions'} (Target{' '}
                      {thresholds.minC}–{thresholds.maxC}°C)
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    <span>
                      Nominal ({thresholds.minC}–{thresholds.maxC}°C · ≤{thresholds.maxHumidityPct}% RH)
                    </span>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="font-medium text-[#4A5A52]">No sensor logs</div>
              <div className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                Target {thresholds.minC}–{thresholds.maxC}°C · ≤{thresholds.maxHumidityPct}% RH
              </div>
            </>
          )}
        </div>
      </div>

      {/* Inline Logger Composer (Producer / Assigned Distributor / Admin) */}
      {composerOpen && canEditStatus && (
        <form onSubmit={handleSubmit} className="p-4 bg-[#F8F8F6] border-b border-[#E2E5DF] space-y-3.5">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#ECEEE8] rounded-lg w-fit">
            {(
              ['checkpoint', 'gps_ping', 'cold_chain_log', 'eta_update'] as ShipmentTrackingEventType[]
            ).map((tabId) => (
              <button
                key={tabId}
                type="button"
                onClick={() => {
                  setActiveTab(tabId);
                  setFormError(null);
                  if (tabId === 'checkpoint') {
                    setCheckpointLabel(DEFAULT_STAGE_LABELS[stage]);
                  } else if (tabId === 'gps_ping') {
                    setCheckpointLabel('Live carrier GPS & vehicle check-in');
                  } else if (tabId === 'cold_chain_log') {
                    setCheckpointLabel('Reefer cold-chain temperature & humidity check');
                  } else if (tabId === 'eta_update') {
                    setCheckpointLabel('Updated estimated arrival schedule');
                  }
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeTab === tabId
                    ? 'bg-white text-[#18221D] shadow-sm'
                    : 'text-[#4A5A52] hover:text-[#18221D]'
                }`}
              >
                {TRACKING_EVENT_TYPE_LABELS[tabId]}
              </button>
            ))}
          </div>

          {activeTab === 'checkpoint' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-[#3F4E46] mb-1">Transit Stage</label>
                <select
                  value={stage}
                  onChange={(e) => {
                    const next = e.target.value as ShipmentTrackingStage;
                    setStage(next);
                    setCheckpointLabel(DEFAULT_STAGE_LABELS[next]);
                  }}
                  className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg"
                >
                  {SHIPMENT_TRACKING_STAGES.map((spec) => (
                    <option key={spec.id} value={spec.id}>
                      {spec.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#3F4E46] mb-1">
                  Checkpoint / Waypoint Label
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={checkpointLabel}
                  onChange={(e) => setCheckpointLabel(e.target.value)}
                  placeholder="e.g. Cleared Techiman weighbridge & cold bay"
                  className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#3F4E46] mb-1">
                  Checkpoint Postal / GhanaPost GPS (Optional)
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={ghanaPostGps}
                  onChange={(e) => setGhanaPostGps(e.target.value.toUpperCase())}
                  placeholder="e.g. AK-039-5028"
                  className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#3F4E46] mb-1">
                  Plus Code (Optional)
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={plusCode}
                  onChange={(e) => setPlusCode(e.target.value.toUpperCase())}
                  placeholder="e.g. 6FRXMVQ5+7R"
                  className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                />
              </div>
            </div>
          )}

          {activeTab === 'gps_ping' && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Vehicle Plate</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                    placeholder="e.g. AS-4921-24"
                    className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Driver Name</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="Driver full name"
                    className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Driver Phone</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    placeholder="+233 ..."
                    className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Latitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    min={-90}
                    max={90}
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    placeholder="e.g. 6.688500"
                    className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Longitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    min={-180}
                    max={180}
                    value={lngInput}
                    onChange={(e) => setLngInput(e.target.value)}
                    placeholder="e.g. -1.624400"
                    className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  disabled={gpsLoading}
                  onClick={handleCaptureGps}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-[#1B4332] text-[#1B4332] rounded-lg hover:bg-[#F0FDF4] disabled:opacity-50"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{gpsLoading ? 'Acquiring GPS...' : 'Capture Device GPS'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <input
                  type="text"
                  maxLength={140}
                  value={checkpointLabel}
                  onChange={(e) => setCheckpointLabel(e.target.value)}
                  placeholder="Location ping note (e.g. Highway N6 Southbound)"
                  className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg"
                />
                <label className="inline-flex items-center gap-2 text-xs text-[#3F4E46] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={liveSharing}
                    onChange={(e) => setLiveSharing(e.target.checked)}
                    className="rounded border-[#D4D8D0] text-[#1B4332]"
                  />
                  <span>Enable live GPS pin visibility for buyer &amp; distributor</span>
                </label>
              </div>
            </div>
          )}

          {activeTab === 'cold_chain_log' && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[#4A5A52] font-medium mr-1">Target Profile:</span>
                {COLD_CHAIN_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setTargetMinCInput(String(preset.minC));
                      setTargetMaxCInput(String(preset.maxC));
                      setTargetMaxHumidityInput(String(preset.maxHumidityPct));
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium bg-white border border-[#D4D8D0] rounded-md text-[#18221D] hover:border-[#1B4332]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Temp (°C)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={-50}
                    max={80}
                    value={tempInput}
                    onChange={(e) => setTempInput(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Humidity (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={100}
                    value={humidityInput}
                    onChange={(e) => setHumidityInput(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Min °C</label>
                  <input
                    type="number"
                    step="0.5"
                    min={-40}
                    max={50}
                    value={targetMinCInput}
                    onChange={(e) => setTargetMinCInput(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Max °C</label>
                  <input
                    type="number"
                    step="0.5"
                    min={-40}
                    max={50}
                    value={targetMaxCInput}
                    onChange={(e) => setTargetMaxCInput(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">Max RH %</label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={100}
                    value={targetMaxHumidityInput}
                    onChange={(e) => setTargetMaxHumidityInput(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
              </div>

              <input
                type="text"
                maxLength={140}
                value={checkpointLabel}
                onChange={(e) => setCheckpointLabel(e.target.value)}
                placeholder="Sensor bay / checkpoint note (e.g. Reefer Probe #2 — Kumasi Hub)"
                className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg"
              />

              {previewBreach && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Warning: this reading exceeds configured cold-chain thresholds and will trigger an excursion alert.
                  </span>
                </div>
              )}
            </div>
          )}

          {activeTab === 'eta_update' && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[#4A5A52] font-medium mr-1">Quick Offset:</span>
                {[4, 12, 24, 48].map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => applyEtaPresetHours(hrs)}
                    className="px-2.5 py-1 text-[11px] font-mono font-medium bg-white border border-[#D4D8D0] rounded-md text-[#18221D] hover:border-[#1B4332]"
                  >
                    +{hrs}h
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">
                    Estimated Arrival Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    value={etaInput}
                    onChange={(e) => setEtaInput(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#3F4E46] mb-1">
                    Schedule Update Note
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={checkpointLabel}
                    onChange={(e) => setCheckpointLabel(e.target.value)}
                    placeholder="Reason for ETA update (e.g. Customs clearance completed)"
                    className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <input
              type="text"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional inspector seal ID, weighbridge ticket, or driver remarks..."
              className="w-full px-3 py-2 text-xs bg-white border border-[#D4D8D0] rounded-lg"
            />
          </div>

          {formError && (
            <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="px-3 py-1.5 text-xs font-medium text-[#4A5A52] hover:text-[#18221D]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50"
            >
              {submitting
                ? 'Saving Telemetry...'
                : activeTab === 'gps_ping'
                ? 'Save Live GPS & Vehicle'
                : activeTab === 'cold_chain_log'
                ? 'Record Cold-Chain Reading'
                : activeTab === 'eta_update'
                ? 'Publish Updated ETA'
                : 'Log Transit Waypoint'}
            </button>
          </div>
        </form>
      )}

      {/* Cold-Chain SVG Trend Chart */}
      {chartModel && (
        <div className="px-4 py-3.5 border-b border-[#E2E5DF] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[#18221D]">
              Temperature Excursion Log ({chartModel.points.length} readings)
            </span>
            <div className="flex items-center gap-3 font-mono text-[#4A5A52] tabular-nums">
              {stats.minTempC !== null && stats.maxTempC !== null && (
                <span>
                  Range: {stats.minTempC.toFixed(1)}°C – {stats.maxTempC.toFixed(1)}°C
                </span>
              )}
              <span>
                Target: {thresholds.minC}°C – {thresholds.maxC}°C
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartModel.width} ${chartModel.height}`}
              className="w-full h-24 min-w-[320px]"
              role="img"
              aria-label="Cold-chain temperature log chart"
            >
              {/* Safe Target Band */}
              <rect
                x={chartModel.padX}
                y={chartModel.bandTop}
                width={chartModel.innerW}
                height={Math.max(2, chartModel.bandHeight)}
                fill="#F0FDF4"
              />
              <line
                x1={chartModel.padX}
                x2={chartModel.padX + chartModel.innerW}
                y1={chartModel.maxLineY}
                y2={chartModel.maxLineY}
                stroke="#86EFAC"
                strokeDasharray="4 4"
                strokeWidth={1}
              />
              <line
                x1={chartModel.padX}
                x2={chartModel.padX + chartModel.innerW}
                y1={chartModel.minLineY}
                y2={chartModel.minLineY}
                stroke="#86EFAC"
                strokeDasharray="4 4"
                strokeWidth={1}
              />
              {chartModel.points.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#1B4332"
                  strokeWidth={2}
                  points={chartModel.polylinePoints}
                />
              )}
              {chartModel.points.map((pt, idx) => (
                <circle
                  key={`${pt.time}-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={4}
                  fill={pt.alert ? '#B91C1C' : '#1B4332'}
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                >
                  <title>{`${pt.temp.toFixed(1)} °C${
                    typeof pt.humidity === 'number' ? ` · ${pt.humidity}% RH` : ''
                  } — ${pt.label}`}</title>
                </circle>
              ))}
            </svg>
          </div>
        </div>
      )}

      {/* Chronological Waypoint & Sensor Feed */}
      <div className="px-4 py-3">
        {trackingLoading ? (
          <div className="py-4 text-xs text-[#4A5A52]">Loading live waypoints and sensor logs...</div>
        ) : trackingEvents.length === 0 ? (
          <div className="py-3 text-xs text-[#4A5A52]">
            No transit waypoints or cold-chain sensor readings recorded yet.
            {canEditStatus
              ? ' Use "Log Waypoint / Telemetry" above to share vehicle details, GPS location, ETA, or temperature logs.'
              : ''}
          </div>
        ) : (
          <div className="divide-y divide-[#E2E5DF]">
            {trackingEvents.map((evt) => {
              const evtStage = getTrackingStageMeta(evt.stage);
              return (
                <div key={evt.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 font-medium text-[#18221D]">
                      <CheckCircle2
                        className={`w-3.5 h-3.5 shrink-0 ${
                          evt.coldChainAlert ? 'text-[#B91C1C]' : 'text-[#1B4332]'
                        }`}
                      />
                      <span>{evt.checkpointLabel}</span>
                      {evtStage && (
                        <span className="text-[11px] font-normal text-[#4A5A52]">
                          · {evtStage.shortLabel}
                        </span>
                      )}
                      {evt.coldChainAlert && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B91C1C]">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Cold-Chain Excursion</span>
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-[#4A5A52] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        {TRACKING_EVENT_TYPE_LABELS[evt.eventType]} by {evt.recordedByName} ({evt.recordedByRole})
                      </span>
                      {evt.carrierVehiclePlate && (
                        <span className="font-mono">· {evt.carrierVehiclePlate}</span>
                      )}
                      {typeof evt.temperatureC === 'number' && (
                        <span
                          className={`font-mono tabular-nums ${
                            evt.coldChainAlert ? 'text-[#B91C1C] font-semibold' : ''
                          }`}
                        >
                          · {evt.temperatureC.toFixed(1)} °C
                        </span>
                      )}
                      {typeof evt.humidityPct === 'number' && (
                        <span className="font-mono tabular-nums">
                          · {evt.humidityPct.toFixed(0)}% RH
                        </span>
                      )}
                      {evt.estimatedArrivalAtMs && (
                        <span className="font-mono tabular-nums">
                          · ETA {formatEtaDateTime(evt.estimatedArrivalAtMs)}
                        </span>
                      )}
                      {(evt.latitude !== undefined || evt.ghanaPostGps || evt.plusCode) && (
                        <a
                          href={buildMapDirectionsHref({
                            latitude: evt.latitude,
                            longitude: evt.longitude,
                            ghanaPostGps: evt.ghanaPostGps,
                            plusCode: evt.plusCode,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[#1B4332] font-medium hover:underline"
                        >
                          <span>
                            {evt.ghanaPostGps ||
                              evt.plusCode ||
                              `${evt.latitude?.toFixed(3)}, ${evt.longitude?.toFixed(3)}`}
                          </span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>

                    {evt.notes && <p className="text-[11px] text-[#3F4E46]">{evt.notes}</p>}
                  </div>

                  <div className="font-mono text-[11px] text-[#6B7280] tabular-nums whitespace-nowrap shrink-0">
                    {new Date(evt.recordedAtMs).toLocaleString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
