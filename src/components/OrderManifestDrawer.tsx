import React, { useEffect, useState } from 'react';
import { Layers, QrCode, Trash2, X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  CartItem,
  LogisticsMode,
  MilestonePlan,
  Producer,
  UserProfile,
} from '../types';
import {
  getDispatchPctForPlan,
  MILESTONE_PLAN_OPTIONS,
  roundPi,
} from '../lib/escrowSplits';
import { isValidPostalOrDigitalCode, normalizeGhanaPostGps } from '../lib/locators';
import { ParsedQrLocator } from '../lib/qrPayload';
import { generateShipmentBatchId, sanitizeBatchId } from '../lib/sanitize';
import { QrScannerModal } from './QrScannerModal';

interface OrderManifestDrawerProps {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  distributors: Producer[];
  partners?: Producer[];
  defaultRegion: string;
  userProfile?: UserProfile | null;
  isSignedIn: boolean;
  hasPiSession: boolean;
  piBrowserDetected: boolean;
  piServerConfigured: boolean;
  piSandboxMode?: boolean;
  onUpdateQuantity: (listingId: string, quantityKg: number) => void;
  onRemoveItem: (listingId: string) => void;
  onRequireSignIn: () => void;
  onSubmitOrders: (params: {
    logisticsMode: LogisticsMode;
    distributorId?: string;
    distributorOwnerId?: string;
    distributorPiUid?: string;
    distributorName: string;
    deliveryFeePi: number;
    milestonePlan: MilestonePlan;
    deliveryRegion: string;
    deliveryGhanaPostGps?: string;
    deliveryPlusCode?: string;
    deliveryLandmark?: string;
    escrowInspectionHours: number;
    shipmentBatchId?: string;
  }) => Promise<void>;
}

export const OrderManifestDrawer: React.FC<OrderManifestDrawerProps> = ({
  open,
  onClose,
  items,
  distributors,
  partners = [],
  defaultRegion,
  userProfile,
  isSignedIn,
  hasPiSession,
  piBrowserDetected,
  piServerConfigured,
  piSandboxMode = false,
  onUpdateQuantity,
  onRemoveItem,
  onRequireSignIn,
  onSubmitOrders,
}) => {
  const [logisticsMode, setLogisticsMode] = useState<LogisticsMode>('local_distributor');
  const [distributorName, setDistributorName] = useState(
    distributors[0]?.businessName || 'Global Cold-Chain Hub'
  );
  const [deliveryRegion, setDeliveryRegion] = useState(
    userProfile?.region || defaultRegion || distributors[0]?.region || 'International Corridor'
  );
  const [deliveryGhanaPostGps, setDeliveryGhanaPostGps] = useState(
    userProfile?.ghanaPostGps || ''
  );
  const [deliveryPlusCode, setDeliveryPlusCode] = useState(userProfile?.plusCode || '');
  const [deliveryLandmark, setDeliveryLandmark] = useState(userProfile?.landmark || '');
  const [escrowInspectionHours, setEscrowInspectionHours] = useState<number>(48);
  const [milestonePlan, setMilestonePlan] = useState<MilestonePlan>('full_on_delivery');
  const [deliveryFeePiInput, setDeliveryFeePiInput] = useState<string>('0.00');
  const [feeManuallyEdited, setFeeManuallyEdited] = useState<boolean>(false);
  const [shipmentBatchId, setShipmentBatchId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [qrNotice, setQrNotice] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const selectedDistributorObj =
    logisticsMode === 'local_distributor'
      ? distributors.find((d) => d.businessName === distributorName) || null
      : null;

  const subtotalPi = roundPi(
    items.reduce((sum, item) => sum + item.quantityKg * item.listing.pricePerKgPi, 0)
  );
  const totalKg = items.reduce((sum, item) => sum + item.quantityKg, 0);

  useEffect(() => {
    if (!open) return;
    setDeliveryRegion(
      userProfile?.region || defaultRegion || distributors[0]?.region || 'International Corridor'
    );
    setDeliveryGhanaPostGps(userProfile?.ghanaPostGps || '');
    setDeliveryPlusCode(userProfile?.plusCode || '');
    setDeliveryLandmark(userProfile?.landmark || '');
    setShipmentBatchId(items.length > 1 ? generateShipmentBatchId() : '');
    setMilestonePlan('full_on_delivery');
    setFeeManuallyEdited(false);
    setErrorMsg(null);
    setQrNotice(null);
  }, [open, userProfile, defaultRegion, items.length]);

  useEffect(() => {
    if (!open) return;
    if (logisticsMode === 'farm_pickup') {
      setMilestonePlan('full_on_delivery');
      setDeliveryFeePiInput('0.00');
      setFeeManuallyEdited(false);
      return;
    }
    if (!feeManuallyEdited) {
      const rate = selectedDistributorObj?.deliveryFeePerKgPi || 0;
      const suggested = rate > 0 && totalKg > 0 ? roundPi(rate * totalKg) : 0;
      setDeliveryFeePiInput(suggested.toFixed(2));
    }
  }, [open, logisticsMode, selectedDistributorObj?.id, selectedDistributorObj?.deliveryFeePerKgPi, totalKg, feeManuallyEdited]);

  if (!open) return null;

  const handleLogisticsQrDetected = (result: ParsedQrLocator) => {
    setErrorMsg(null);

    if (result.partnerType === 'distributor' && (result.matchedPartner?.businessName || result.businessName)) {
      const targetDistributor = result.matchedPartner?.businessName || result.businessName!;
      setLogisticsMode('local_distributor');
      setDistributorName(targetDistributor);
      if (!deliveryGhanaPostGps.trim() && result.ghanaPostGps) {
        setDeliveryGhanaPostGps(result.ghanaPostGps);
      }
      if (!deliveryPlusCode.trim() && result.plusCode) {
        setDeliveryPlusCode(result.plusCode);
      }
      if (!deliveryLandmark.trim() && result.landmark) {
        setDeliveryLandmark(result.landmark);
      }
      setQrNotice(`Assigned distributor from QR: ${targetDistributor}${result.ghanaPostGps ? ` (${result.ghanaPostGps})` : ''}.`);
      return;
    }

    if (result.ghanaPostGps) setDeliveryGhanaPostGps(result.ghanaPostGps);
    if (result.plusCode) setDeliveryPlusCode(result.plusCode);
    if (result.landmark) setDeliveryLandmark(result.landmark);
    if (result.region) setDeliveryRegion(result.region);
    setQrNotice(`Drop-off locator populated from QR: ${result.summary}.`);
  };

  const distributorOptions = Array.from(
    new Set([
      ...distributors.map((d) => d.businessName),
      ...(distributorName ? [distributorName] : []),
    ])
  );

  const parsedDeliveryFeePi =
    logisticsMode === 'farm_pickup'
      ? 0
      : roundPi(Math.max(0, Number(deliveryFeePiInput) || 0));
  const activeMilestonePlan: MilestonePlan =
    logisticsMode === 'farm_pickup' ? 'full_on_delivery' : milestonePlan;
  const activeDispatchPct = getDispatchPctForPlan(activeMilestonePlan);
  const previewDispatchPi = roundPi((subtotalPi * activeDispatchPct) / 100);
  const previewDeliveryFarmerPi = roundPi(Math.max(0, subtotalPi - previewDispatchPi));
  const totalEscrowPi = roundPi(subtotalPi + parsedDeliveryFeePi);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSignedIn || !hasPiSession) {
      if (!hasPiSession) {
        setErrorMsg(
          'Pi-only payment gate: connect your Pi Network account before placing a wholesale order.'
        );
      }
      onRequireSignIn();
      return;
    }

    if (items.length === 0) return;

    const cleanRegion = deliveryRegion.trim();
    if (cleanRegion.length < 2) {
      setErrorMsg('Specify a valid delivery or pickup region.');
      return;
    }

    const maxAllowedFee = Math.max(5000, roundPi(subtotalPi * 0.5));
    if (
      logisticsMode === 'local_distributor' &&
      (!Number.isFinite(parsedDeliveryFeePi) ||
        parsedDeliveryFeePi < 0 ||
        parsedDeliveryFeePi > maxAllowedFee)
    ) {
      setErrorMsg(
        `Distributor delivery fee must be between 0.00 π and ${maxAllowedFee.toFixed(2)} π.`
      );
      return;
    }

    const normalizedGp = normalizeGhanaPostGps(deliveryGhanaPostGps);
    if (normalizedGp && !isValidPostalOrDigitalCode(normalizedGp)) {
      setErrorMsg('Enter a valid drop-off Postal, ZIP, or Digital Address (2–20 characters).');
      return;
    }

    const cleanedBatch = shipmentBatchId.trim() ? sanitizeBatchId(shipmentBatchId) : '';
    if (cleanedBatch && cleanedBatch.length < 4) {
      setErrorMsg('Shipment Batch ID must be at least 4 alphanumeric characters (or leave blank).');
      return;
    }

    const unavailableItem = items.find(
      ({ listing, quantityKg }) =>
        listing.status === 'sold_out' ||
        listing.availableKg <= 0 ||
        quantityKg <= 0 ||
        quantityKg > listing.availableKg
    );
    if (unavailableItem) {
      setErrorMsg(
        unavailableItem.listing.status === 'sold_out' || unavailableItem.listing.availableKg <= 0
          ? `"${unavailableItem.listing.cropName}" is sold out. Remove it from your manifest to proceed.`
          : `Requested volume for "${unavailableItem.listing.cropName}" exceeds remaining ${unavailableItem.listing.availableKg.toLocaleString()} kg.`
      );
      return;
    }

    setBusy(true);
    try {
      await onSubmitOrders({
        logisticsMode,
        ...(logisticsMode === 'local_distributor' && selectedDistributorObj
          ? {
              distributorId: selectedDistributorObj.id,
              distributorOwnerId: selectedDistributorObj.ownerId,
              ...(selectedDistributorObj.piUid
                ? { distributorPiUid: selectedDistributorObj.piUid }
                : {}),
            }
          : {}),
        distributorName:
          logisticsMode === 'local_distributor'
            ? distributorName || distributors[0]?.businessName || 'Local Distributor'
            : 'Direct Farm Loading Bay',
        deliveryFeePi: parsedDeliveryFeePi,
        milestonePlan: activeMilestonePlan,
        deliveryRegion: cleanRegion,
        deliveryGhanaPostGps: normalizedGp || undefined,
        deliveryPlusCode: deliveryPlusCode.trim() || undefined,
        deliveryLandmark: deliveryLandmark.trim() || undefined,
        escrowInspectionHours,
        ...(cleanedBatch ? { shipmentBatchId: cleanedBatch } : {}),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit wholesale order.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#18221D]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manifest-drawer-title"
    >
      <div className="bg-white w-full max-w-lg h-full flex flex-col border-l border-[#E2E5DF] shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E5DF]">
          <h2 id="manifest-drawer-title" className="text-lg font-bold text-[#18221D]">
            Wholesale Order Manifest
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label="Close order manifest"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCheckout} className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {items.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-[#D4D8D0] rounded-lg p-6">
                <p className="text-sm font-medium text-[#18221D] mb-1">
                  Your order manifest is empty
                </p>
                <p className="text-xs text-[#4A5A52]">
                  Select any active harvest lot in the marketplace to stage bulk volume and settle in Pi.
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-[#E2E5DF] border border-[#E2E5DF] rounded-lg">
                  {items.map(({ listing, quantityKg }) => {
                    const lineTotal = quantityKg * listing.pricePerKgPi;
                    const itemSoldOut = listing.status === 'sold_out' || listing.availableKg <= 0;
                    const effectiveMin = itemSoldOut ? 0 : Math.min(listing.moqKg, listing.availableKg);
                    return (
                      <div key={listing.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-[#18221D]">
                              {listing.cropName}
                            </div>
                            <div className="text-xs text-[#4A5A52]">
                              {listing.farmName} · {listing.pricePerKgPi.toFixed(2)} π/kg ·{' '}
                              <span className={itemSoldOut ? 'text-[#B91C1C] font-medium' : ''}>
                                {itemSoldOut
                                  ? 'Sold Out'
                                  : `${listing.availableKg.toLocaleString()} kg left`}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(listing.id)}
                            className="p-1.5 text-[#4A5A52] hover:text-[#B91C1C] rounded"
                            aria-label={`Remove ${listing.cropName}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-[#4A5A52]">Volume (kg):</label>
                            <input
                              type="number"
                              disabled={itemSoldOut}
                              min={effectiveMin}
                              max={listing.availableKg}
                              value={quantityKg}
                              onChange={(e) =>
                                onUpdateQuantity(
                                  listing.id,
                                  Math.max(
                                    effectiveMin,
                                    Math.min(listing.availableKg, Number(e.target.value) || effectiveMin)
                                  )
                                )
                              }
                              className="w-24 px-2.5 py-1 text-sm font-mono tabular-nums border border-[#D4D8D0] rounded-md disabled:opacity-50"
                            />
                          </div>
                          <div className="font-mono text-sm font-semibold text-[#18221D] tabular-nums">
                            {lineTotal.toFixed(2)} π
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-4 pt-2">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-medium text-[#3F4E46]">
                        Fulfillment & Logistics Method
                      </span>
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
                    </div>
                    <div className="grid grid-cols-2 gap-2 p-1 bg-[#F1F2EE] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setLogisticsMode('local_distributor')}
                        className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          logisticsMode === 'local_distributor'
                            ? 'bg-white text-[#18221D] shadow-sm'
                            : 'text-[#4A5A52] hover:text-[#18221D]'
                        }`}
                      >
                        Local Distributor
                      </button>
                      <button
                        type="button"
                        onClick={() => setLogisticsMode('farm_pickup')}
                        className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          logisticsMode === 'farm_pickup'
                            ? 'bg-white text-[#18221D] shadow-sm'
                            : 'text-[#4A5A52] hover:text-[#18221D]'
                        }`}
                      >
                        Direct Farm Pickup
                      </button>
                    </div>
                  </div>

                  {qrNotice && (
                    <p className="text-xs text-[#1B4332] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2">
                      {qrNotice}
                    </p>
                  )}

                  {logisticsMode === 'local_distributor' && (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                          Assigned Regional Distributor
                        </label>
                        <select
                          value={distributorName}
                          onChange={(e) => {
                            setDistributorName(e.target.value);
                            setFeeManuallyEdited(false);
                          }}
                          className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg"
                        >
                          {distributorOptions.length > 0 ? (
                            distributorOptions.map((name) => {
                              const match = distributors.find((d) => d.businessName === name);
                              const rateNote =
                                typeof match?.deliveryFeePerKgPi === 'number' &&
                                match.deliveryFeePerKgPi > 0
                                  ? ` · ${match.deliveryFeePerKgPi.toFixed(2)} π/kg`
                                  : '';
                              return (
                                <option key={name} value={name}>
                                  {match ? `${name} (${match.region}${rateNote})` : name}
                                </option>
                              );
                            })
                          ) : (
                            <option value="Global Cold-Chain Hub">
                              Global Cold-Chain Hub
                            </option>
                          )}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                            Distributor Freight Fee (π)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={deliveryFeePiInput}
                            onChange={(e) => {
                              setFeeManuallyEdited(true);
                              setDeliveryFeePiInput(e.target.value);
                            }}
                            placeholder="0.00"
                            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg"
                          />
                          <p className="text-[11px] text-[#6B7280] mt-1">
                            Released separately to distributor Pi UID upon delivery.
                          </p>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                            Milestone Payout Schedule
                          </label>
                          <select
                            value={activeMilestonePlan}
                            onChange={(e) => setMilestonePlan(e.target.value as MilestonePlan)}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#D4D8D0] rounded-lg"
                          >
                            {MILESTONE_PLAN_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <p className="text-[11px] text-[#6B7280] mt-1">
                            {activeDispatchPct > 0
                              ? `${activeDispatchPct}% (${previewDispatchPi.toFixed(2)} π) on dispatch, ${100 - activeDispatchPct}% on delivery.`
                              : '100% producer release upon delivery inspection.'}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                      {logisticsMode === 'local_distributor'
                        ? 'Destination Warehouse / Wholesale Market'
                        : 'Pickup Dispatch Region'}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={deliveryRegion}
                      onChange={(e) => setDeliveryRegion(e.target.value)}
                      placeholder="e.g. Rotterdam Fresh Terminal, Netherlands"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                        Drop-off Postal / Digital Address
                      </label>
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.GHANA_POST_MAX}
                        value={deliveryGhanaPostGps}
                        onChange={(e) => setDeliveryGhanaPostGps(e.target.value.toUpperCase())}
                        placeholder="e.g. 3011 AA, 50309, or GA-183-8164"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                        Google Plus Code (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.PLUS_CODE_MAX}
                        value={deliveryPlusCode}
                        onChange={(e) => setDeliveryPlusCode(e.target.value.toUpperCase())}
                        placeholder="e.g. 9F36WFFH+Q3"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                      Nearest Landmark / Gate Instructions
                    </label>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.LANDMARK_MAX}
                      value={deliveryLandmark}
                      onChange={(e) => setDeliveryLandmark(e.target.value)}
                      placeholder="e.g. Cold Storage Warehouse Bay 4"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg"
                    />
                  </div>

                  {/* Shipment Batch Manifest Grouping */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3F4E46]">
                        <Layers className="w-3.5 h-3.5 text-[#1B4332]" />
                        <span>Shipment Batch ID (Optional Manifest Group)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShipmentBatchId(generateShipmentBatchId())}
                        className="text-[11px] font-medium text-[#1B4332] hover:underline"
                      >
                        Generate ID
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.SHIPMENT_BATCH_MAX}
                      value={shipmentBatchId}
                      onChange={(e) => setShipmentBatchId(sanitizeBatchId(e.target.value))}
                      placeholder="e.g. SB-261127-4821 (auto-set for multi-lot orders)"
                      className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-[#D4D8D0] rounded-lg"
                    />
                    <p className="text-[11px] text-[#6B7280] mt-1">
                      Orders sharing a Shipment Batch ID group under one bulk manifest in your Order Ledger.
                    </p>
                  </div>

                  {/* Pi-Only Direct Escrow Protection Settings */}
                  <div className="p-3.5 bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#18221D]">
                        Pi-Only Escrow Payment Gate
                      </span>
                      <span className="font-mono text-[11px] text-[#1B4332]">
                        {piBrowserDetected && piServerConfigured
                          ? 'Pi Mainnet Live'
                          : !piBrowserDetected
                          ? 'Pi Browser Required'
                          : 'PI_API_KEY Required'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#4A5A52] leading-relaxed">
                      100% of Agric on Pi wholesale payments settle exclusively via Pi Network Escrow until arrival weight &amp; quality inspection is confirmed.
                    </p>
                    {!hasPiSession && (
                      <p className="text-[11px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-md px-2.5 py-1.5">
                        Connect your Pi Network account to unlock checkout and escrow creation.
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <label className="text-xs text-[#3F4E46]">Inspection Window</label>
                      <select
                        value={escrowInspectionHours}
                        onChange={(e) => setEscrowInspectionHours(Number(e.target.value))}
                        className="px-2.5 py-1.5 text-xs bg-white border border-[#D4D8D0] rounded-md font-mono"
                      >
                        <option value={24}>24 Hours</option>
                        <option value={48}>48 Hours</option>
                        <option value={72}>72 Hours</option>
                      </select>
                    </div>
                  </div>
                </div>
              </>
            )}

            {errorMsg && (
              <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="p-6 border-t border-[#E2E5DF] bg-[#F8F8F6] space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#4A5A52]">
              <span>Total Tonnage</span>
              <span className="font-mono tabular-nums text-[#18221D]">
                {(totalKg / 1000).toFixed(2)} metric tons ({totalKg.toLocaleString()} kg)
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-[#4A5A52]">
              <span>Commodity Subtotal</span>
              <span className="font-mono tabular-nums text-[#18221D]">
                {subtotalPi.toFixed(2)} π
              </span>
            </div>
            {parsedDeliveryFeePi > 0 && (
              <div className="flex items-center justify-between text-xs text-[#4A5A52]">
                <span>Distributor Freight Fee (Escrowed)</span>
                <span className="font-mono tabular-nums text-[#1B4332]">
                  +{parsedDeliveryFeePi.toFixed(2)} π
                </span>
              </div>
            )}
            {activeDispatchPct > 0 && (
              <div className="flex items-center justify-between text-[11px] text-[#4A5A52]">
                <span>Split Schedule ({activeDispatchPct}/{100 - activeDispatchPct})</span>
                <span className="font-mono tabular-nums text-[#18221D]">
                  {previewDispatchPi.toFixed(2)} π dispatch · {previewDeliveryFarmerPi.toFixed(2)} π delivery
                </span>
              </div>
            )}
            <div className="flex items-center justify-between pt-1.5 border-t border-[#E2E5DF]">
              <span className="text-sm font-medium text-[#18221D]">
                Pi Mainnet Escrow Total
              </span>
              <span className="font-mono text-xl font-bold text-[#B45309] tabular-nums">
                {totalEscrowPi.toFixed(2)} π
              </span>
            </div>
            <button
              type="submit"
              disabled={busy || items.length === 0}
              className="w-full py-3 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#2D6A4F] transition-colors disabled:opacity-50"
            >
              {!isSignedIn || !hasPiSession
                ? 'Connect Pi Account to Place Order'
                : busy
                ? 'Creating Order & Initiating Pi Settlement...'
                : `Create Order & Pay ${totalEscrowPi.toFixed(2)} π`}
            </button>
          </div>
        </form>
      </div>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Scan Delivery or Partner QR"
        subtitle="Scan a drop-off Postal/Digital Address or a Distributor / Buyer Partner ID QR to fill logistics."
        partners={partners.length > 0 ? partners : distributors}
        onDetected={handleLogisticsQrDetected}
      />
    </div>
  );
};
