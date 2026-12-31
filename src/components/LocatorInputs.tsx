import React, { useState } from 'react';
import { Crosshair, QrCode } from 'lucide-react';
import {
  captureDeviceGps,
  decodeGhanaPostRegion,
  isValidPostalOrDigitalCode,
  normalizeGhanaPostGps,
} from '../lib/locators';
import { ParsedQrLocator } from '../lib/qrPayload';
import { BLUEPRINT_LIMITS, Producer } from '../types';
import { QrScannerModal } from './QrScannerModal';

interface LocatorInputsProps {
  ghanaPostGps: string;
  plusCode: string;
  what3words?: string;
  landmark: string;
  latitude: string;
  longitude: string;
  showWhat3Words?: boolean;
  partners?: Producer[];
  onQrApplied?: (result: ParsedQrLocator) => void;
  onChange: (next: {
    ghanaPostGps?: string;
    plusCode?: string;
    what3words?: string;
    landmark?: string;
    latitude?: string;
    longitude?: string;
    detectedRegion?: string;
  }) => void;
}

export const LocatorInputs: React.FC<LocatorInputsProps> = ({
  ghanaPostGps,
  plusCode,
  what3words = '',
  landmark,
  latitude,
  longitude,
  showWhat3Words = true,
  partners = [],
  onQrApplied,
  onChange,
}) => {
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [qrNotice, setQrNotice] = useState<string | null>(null);

  const handleUseDeviceGps = async () => {
    setGpsError(null);
    setGpsBusy(true);
    try {
      const point = await captureDeviceGps();
      onChange({
        latitude: String(point.latitude),
        longitude: String(point.longitude),
      });
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Unable to capture GPS coordinates.');
    } finally {
      setGpsBusy(false);
    }
  };

  const gpValid = isValidPostalOrDigitalCode(ghanaPostGps);
  const decodedGp = decodeGhanaPostRegion(ghanaPostGps);

  const handleQrDetected = (result: ParsedQrLocator) => {
    setGpsError(null);
    onChange({
      ...(result.ghanaPostGps !== undefined ? { ghanaPostGps: result.ghanaPostGps } : {}),
      ...(result.plusCode !== undefined ? { plusCode: result.plusCode } : {}),
      ...(result.what3words !== undefined ? { what3words: result.what3words } : {}),
      ...(result.landmark !== undefined ? { landmark: result.landmark } : {}),
      ...(typeof result.latitude === 'number' ? { latitude: String(result.latitude) } : {}),
      ...(typeof result.longitude === 'number' ? { longitude: String(result.longitude) } : {}),
      ...(result.region ? { detectedRegion: result.region } : {}),
    });
    setQrNotice(`QR applied: ${result.summary}`);
    onQrApplied?.(result);
  };

  return (
    <div className="pt-3 border-t border-[#E2E5DF] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#18221D]">
          Postal, Digital Address &amp; GPS Locators
        </span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setQrNotice(null);
              setScannerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-md hover:border-[#1B4332] whitespace-nowrap shrink-0"
          >
            <QrCode className="w-3.5 h-3.5 text-[#1B4332]" />
            <span>Scan QR</span>
          </button>
          <button
            type="button"
            disabled={gpsBusy}
            onClick={handleUseDeviceGps}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4332] hover:underline whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{gpsBusy ? 'Locating GPS...' : 'Capture Current GPS'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#3F4E46] mb-1">
            Postal / ZIP / Digital Address
          </label>
          <input
            type="text"
            maxLength={BLUEPRINT_LIMITS.GHANA_POST_MAX}
            value={ghanaPostGps}
            onChange={(e) => {
              const raw = e.target.value;
              const decoded = decodeGhanaPostRegion(raw);
              onChange({
                ghanaPostGps: raw.toUpperCase(),
                detectedRegion: decoded?.region,
              });
            }}
            onBlur={() => {
              const normalized = normalizeGhanaPostGps(ghanaPostGps);
              if (normalized !== ghanaPostGps) {
                onChange({ ghanaPostGps: normalized });
              }
            }}
            placeholder="e.g. 50309, SW1A 1AA, or GA-183-8164"
            className={`w-full px-3 py-2 text-sm font-mono bg-white border rounded-lg focus:outline-none ${
              gpValid
                ? 'border-[#D4D8D0] focus:border-[#1B4332]'
                : 'border-[#DC2626] focus:border-[#DC2626]'
            }`}
          />
          {!gpValid ? (
            <p className="text-[11px] text-[#B91C1C] mt-1">
              Enter 2–20 letters/digits (e.g. 50309, SW1A 1AA, 3011 AA, or GA-183-8164).
            </p>
          ) : decodedGp ? (
            <p className="text-[11px] text-[#1B4332] mt-1">
              Detected regional postal zone: {decodedGp.region}
            </p>
          ) : null}
        </div>

        <div>
          <label className="block text-xs font-medium text-[#3F4E46] mb-1">
            Google Plus Code (Optional)
          </label>
          <input
            type="text"
            maxLength={BLUEPRINT_LIMITS.PLUS_CODE_MAX}
            value={plusCode}
            onChange={(e) => onChange({ plusCode: e.target.value.toUpperCase() })}
            placeholder="e.g. 9F36WFFH+Q3"
            className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#3F4E46] mb-1">
            Nearest Town / Market Landmark
          </label>
          <input
            type="text"
            maxLength={BLUEPRINT_LIMITS.LANDMARK_MAX}
            value={landmark}
            onChange={(e) => onChange({ landmark: e.target.value })}
            placeholder="e.g. Rotterdam Fresh Hub Gate 4"
            className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
          />
        </div>

        {showWhat3Words && (
          <div>
            <label className="block text-xs font-medium text-[#3F4E46] mb-1">
              what3words (Optional)
            </label>
            <input
              type="text"
              maxLength={BLUEPRINT_LIMITS.W3W_MAX}
              value={what3words}
              onChange={(e) => onChange({ what3words: e.target.value.toLowerCase() })}
              placeholder="///harvest.grain.depot"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-[#3F4E46] mb-1">
            Latitude (Optional)
          </label>
          <input
            type="number"
            step="0.000001"
            min="-90"
            max="90"
            value={latitude}
            onChange={(e) => onChange({ latitude: e.target.value })}
            placeholder="e.g. 51.924400"
            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#3F4E46] mb-1">
            Longitude (Optional)
          </label>
          <input
            type="number"
            step="0.000001"
            min="-180"
            max="180"
            value={longitude}
            onChange={(e) => onChange({ longitude: e.target.value })}
            placeholder="e.g. 4.477700"
            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
          />
        </div>
      </div>

      {qrNotice && (
        <p className="text-[11px] text-[#1B4332]">{qrNotice}</p>
      )}
      {gpsError && (
        <p className="text-[11px] text-[#B91C1C]">{gpsError}</p>
      )}

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        partners={partners}
        onDetected={handleQrDetected}
      />
    </div>
  );
};
