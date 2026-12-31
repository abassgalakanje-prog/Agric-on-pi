import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Layers,
  Lock,
  PackageCheck,
  Plus,
  QrCode,
  ScanLine,
  Search,
  Star,
  Truck,
  Unlink,
  X,
} from 'lucide-react';
import { computeEscrowSlaState, formatSlaOutcomeLabel } from '../lib/escrowSla';
import { buildMapDirectionsHref } from '../lib/locators';
import { generateShipmentBatchId, sanitizeBatchId, sanitizeText } from '../lib/sanitize';
import { formatEtaCountdown, getTrackingStageMeta } from '../lib/shipmentTracking';
import { BLUEPRINT_LIMITS, DistributorReview, OrderStatus, WholesaleOrder } from '../types';

interface OrderLedgerSectionProps {
  orders: WholesaleOrder[];
  currentUid: string | null;
  loading: boolean;
  reviews?: DistributorReview[];
  onOpenEscrow: (order: WholesaleOrder) => void;
  onOpenOrderQr?: (order: WholesaleOrder) => void;
  onOpenExportDocs?: (order: WholesaleOrder) => void;
  onOpenBatchExportDocs?: (batchId: string, orders: WholesaleOrder[]) => void;
  onOpenOrderScanner?: () => void;
  onFundEscrow: (order: WholesaleOrder) => Promise<void>;
  onMarkInTransit: (order: WholesaleOrder) => Promise<void>;
  onConfirmDelivery: (order: WholesaleOrder) => Promise<void>;
  onCancelOrder: (order: WholesaleOrder) => Promise<void>;
  onEnforceOrderSla?: (order: WholesaleOrder) => Promise<void>;
  onAssignShipmentBatch?: (orders: WholesaleOrder[], shipmentBatchId: string | null) => Promise<void>;
  onBulkMarkInTransit?: (orders: WholesaleOrder[]) => Promise<void>;
  onBulkConfirmDelivery?: (orders: WholesaleOrder[]) => Promise<void>;
  onRateDistributor?: (order: WholesaleOrder) => void;
  onViewDistributorReview?: (order: WholesaleOrder) => void;
  onOpenAccount: () => void;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending_pi_payment: 'Awaiting Pi Payment',
  escrow_funded: 'Pi Escrow Locked',
  in_transit: 'In Transit (Escrow Held)',
  disputed: 'Escrow Disputed',
  delivered: 'Delivered & Released',
  refunded: 'Escrow Refunded',
  partially_refunded: 'Partially Refunded (Split Settled)',
  cancelled: 'Cancelled',
};

const STATUS_TEXT_CLASS: Record<OrderStatus, string> = {
  pending_pi_payment: 'text-[#B45309]',
  escrow_funded: 'text-[#1B4332]',
  in_transit: 'text-[#1D4ED8]',
  disputed: 'text-[#B45309]',
  delivered: 'text-[#15803D]',
  refunded: 'text-[#4A5A52]',
  partially_refunded: 'text-[#4A5A52]',
  cancelled: 'text-[#6B7280]',
};

const TERMINAL_STATUSES = new Set<OrderStatus>(['delivered', 'refunded', 'partially_refunded', 'cancelled']);

function isOrderEditableForBatch(order: WholesaleOrder): boolean {
  return !TERMINAL_STATUSES.has(order.status);
}

function triggerManifestDownload(batchId: string, batchOrders: WholesaleOrder[]) {
  const totalKg = batchOrders.reduce((sum, o) => sum + o.quantityKg, 0);
  const totalPi = batchOrders.reduce((sum, o) => sum + o.totalPi, 0);
  const regions = Array.from(new Set(batchOrders.map((o) => o.deliveryRegion))).join(' | ');
  const carriers = Array.from(new Set(batchOrders.map((o) => o.distributorName))).join(' | ');
  const generatedAt = new Date().toISOString();

  const lines = [
    '========================================================================',
    'AGRPI WHOLESALE CONSOLIDATED SHIPMENT BATCH MANIFEST',
    '========================================================================',
    `Shipment Batch ID   : ${batchId}`,
    `Generated At (UTC)  : ${generatedAt}`,
    `Total Orders        : ${batchOrders.length}`,
    `Consolidated Weight : ${totalKg.toLocaleString()} kg (${(totalKg / 1000).toFixed(2)} metric tons)`,
    `Total Escrow Value  : ${totalPi.toFixed(2)} PI`,
    `Corridor / Regions  : ${regions || 'N/A'}`,
    `Assigned Carriers   : ${carriers || 'N/A'}`,
    '',
    '------------------------------------------------------------------------',
    'INCLUDED WHOLESALE CONTRACTS',
    '------------------------------------------------------------------------',
    ...batchOrders.flatMap((o, idx) => [
      `#${idx + 1}  Order ${o.orderNumber}  [${STATUS_LABELS[o.status]}]`,
      `    Commodity       : ${o.cropName} (${o.quantityKg.toLocaleString()} kg @ ${o.unitPricePi.toFixed(2)} PI/kg = ${o.totalPi.toFixed(2)} PI)`,
      `    Producer / Farm : ${o.farmName}`,
      `    Buyer           : ${o.buyerName}${o.buyerPiUsername ? ` (@${o.buyerPiUsername})` : ''}`,
      `    Logistics       : ${o.logisticsMode === 'local_distributor' ? o.distributorName : 'Direct Farm Pickup'} -> ${o.deliveryRegion}`,
      `    Locators        : Pickup ${o.pickupGhanaPostGps || 'N/A'} | Drop ${o.deliveryGhanaPostGps || o.deliveryPlusCode || 'N/A'}${o.deliveryLandmark ? ` (${o.deliveryLandmark})` : ''}`,
      `    Pi Tx / Release : ${o.piTxId || 'Pending'} | Release Code ${o.escrowReleaseCode || 'N/A'}`,
      '',
    ]),
    '========================================================================',
    'END OF SHIPMENT BATCH MANIFEST',
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Agric-on-Pi-Batch-Manifest-${batchId}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface BatchGroup {
  batchId: string;
  orders: WholesaleOrder[];
  totalKg: number;
  totalPi: number;
  regions: string[];
  carriers: string[];
  editableOrders: WholesaleOrder[];
  dispatchEligible: WholesaleOrder[];
  releaseEligible: WholesaleOrder[];
  statusSummary: string;
}

export const OrderLedgerSection: React.FC<OrderLedgerSectionProps> = ({
  orders,
  currentUid,
  loading,
  reviews = [],
  onOpenEscrow,
  onOpenOrderQr,
  onOpenExportDocs,
  onOpenBatchExportDocs,
  onOpenOrderScanner,
  onFundEscrow,
  onMarkInTransit,
  onConfirmDelivery,
  onCancelOrder,
  onEnforceOrderSla,
  onAssignShipmentBatch,
  onBulkMarkInTransit,
  onBulkConfirmDelivery,
  onRateDistributor,
  onViewDistributorReview,
  onOpenAccount,
}) => {
  const [viewGroup, setViewGroup] = useState<'all' | 'active' | 'history'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [groupByBatch, setGroupByBatch] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [batchIdInput, setBatchIdInput] = useState<string>('');
  const [collapsedBatches, setCollapsedBatches] = useState<Record<string, boolean>>({});
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyBatchKey, setBusyBatchKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const filteredOrders = useMemo(() => {
    const cleanQuery = sanitizeText(searchQuery, 80).toLowerCase();
    return orders.filter((o) => {
      if (
        viewGroup === 'active' &&
        !['pending_pi_payment', 'escrow_funded', 'in_transit', 'disputed'].includes(o.status)
      ) {
        return false;
      }
      if (
        viewGroup === 'history' &&
        !['delivered', 'refunded', 'cancelled'].includes(o.status)
      ) {
        return false;
      }
      if (statusFilter !== 'all' && o.status !== statusFilter) {
        return false;
      }
      if (cleanQuery) {
        const haystack = [
          o.orderNumber,
          o.shipmentBatchId || '',
          o.cropName,
          o.farmName,
          o.buyerName,
          o.distributorName,
          o.deliveryRegion,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(cleanQuery)) return false;
      }
      return true;
    });
  }, [orders, viewGroup, statusFilter, searchQuery]);

  const existingBatchIds = useMemo(() => {
    const set = new Set<string>();
    for (const o of orders) {
      if (o.shipmentBatchId && isOrderEditableForBatch(o)) {
        set.add(o.shipmentBatchId);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [orders]);

  const { batchGroups, unbatchedOrders } = useMemo(() => {
    const groupedMap = new Map<string, WholesaleOrder[]>();
    const unbatched: WholesaleOrder[] = [];

    for (const order of filteredOrders) {
      const batchId = order.shipmentBatchId?.trim();
      if (batchId) {
        const existing = groupedMap.get(batchId) || [];
        existing.push(order);
        groupedMap.set(batchId, existing);
      } else {
        unbatched.push(order);
      }
    }

    const groups: BatchGroup[] = Array.from(groupedMap.entries()).map(([batchId, batchOrders]) => {
      const totalKg = batchOrders.reduce((sum, o) => sum + o.quantityKg, 0);
      const totalPi = batchOrders.reduce((sum, o) => sum + o.totalPi, 0);
      const regions = Array.from(new Set(batchOrders.map((o) => o.deliveryRegion).filter(Boolean)));
      const carriers = Array.from(
        new Set(
          batchOrders.map((o) =>
            o.logisticsMode === 'local_distributor' ? o.distributorName : 'Direct Farm Pickup'
          )
        )
      );
      const editableOrders = batchOrders.filter(isOrderEditableForBatch);
      const dispatchEligible = batchOrders.filter(
        (o) => Boolean(currentUid) && o.farmerId === currentUid && o.status === 'escrow_funded'
      );
      const releaseEligible = batchOrders.filter(
        (o) =>
          Boolean(currentUid) &&
          o.buyerId === currentUid &&
          (o.status === 'in_transit' ||
            (o.status === 'escrow_funded' && o.logisticsMode === 'farm_pickup'))
      );

      const counts = new Map<OrderStatus, number>();
      for (const o of batchOrders) {
        counts.set(o.status, (counts.get(o.status) || 0) + 1);
      }
      const statusSummary = Array.from(counts.entries())
        .map(([status, count]) => `${count} ${STATUS_LABELS[status]}`)
        .join(' · ');

      return {
        batchId,
        orders: batchOrders,
        totalKg,
        totalPi,
        regions,
        carriers,
        editableOrders,
        dispatchEligible,
        releaseEligible,
        statusSummary,
      };
    });

    return { batchGroups: groups, unbatchedOrders: unbatched };
  }, [filteredOrders, currentUid]);

  const escrowTotals = useMemo(() => {
    let lockedPi = 0;
    let disputedPi = 0;
    let releasedPi = 0;
    let awaitingPi = 0;
    for (const o of orders) {
      if (o.status === 'escrow_funded' || o.status === 'in_transit') lockedPi += o.totalPi;
      else if (o.status === 'disputed') disputedPi += o.totalPi;
      else if (o.status === 'delivered') releasedPi += o.totalPi;
      else if (o.status === 'pending_pi_payment') awaitingPi += o.totalPi;
    }
    return { lockedPi, disputedPi, releasedPi, awaitingPi };
  }, [orders]);

  const actionableSlaOrders = useMemo(() => {
    if (!currentUid) return [];
    return orders.filter((order) => {
      const sla = computeEscrowSlaState(order, nowMs);
      if (!sla.isBreached || !sla.enforcementAction) return false;
      const isBuyer = order.buyerId === currentUid;
      const isFarmer = order.farmerId === currentUid;
      if (sla.enforcementAction === 'auto_cancel_unpaid') return isBuyer || isFarmer;
      if (sla.enforcementAction === 'sla_refund_buyer') return isBuyer;
      if (sla.enforcementAction === 'sla_release_producer') return isFarmer;
      return false;
    });
  }, [orders, currentUid, nowMs]);

  const editableFilteredOrderIds = useMemo(
    () => new Set(filteredOrders.filter(isOrderEditableForBatch).map((o) => o.id)),
    [filteredOrders]
  );

  const selectedOrders = useMemo(
    () =>
      filteredOrders.filter(
        (o) => selectedOrderIds.includes(o.id) && isOrderEditableForBatch(o)
      ),
    [filteredOrders, selectedOrderIds]
  );

  const selectedTotals = useMemo(() => {
    return {
      kg: selectedOrders.reduce((sum, o) => sum + o.quantityKg, 0),
      pi: selectedOrders.reduce((sum, o) => sum + o.totalPi, 0),
      hasBatched: selectedOrders.some((o) => Boolean(o.shipmentBatchId)),
    };
  }, [selectedOrders]);

  const toggleSelectOrder = (orderId: string) => {
    if (!editableFilteredOrderIds.has(orderId)) return;
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const toggleSelectOrdersList = (targetOrders: WholesaleOrder[]) => {
    const editableIds = targetOrders.filter(isOrderEditableForBatch).map((o) => o.id);
    if (editableIds.length === 0) return;
    const allSelected = editableIds.every((id) => selectedOrderIds.includes(id));
    if (allSelected) {
      setSelectedOrderIds((prev) => prev.filter((id) => !editableIds.includes(id)));
    } else {
      setSelectedOrderIds((prev) => Array.from(new Set([...prev, ...editableIds])));
    }
  };

  const handleAction = async (orderId: string, fn: () => Promise<void>) => {
    setActionError(null);
    setBusyOrderId(orderId);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update order.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleApplyBatchToSelected = async () => {
    if (!onAssignShipmentBatch || selectedOrders.length === 0) return;
    setActionError(null);
    const cleaned = sanitizeBatchId(batchIdInput) || generateShipmentBatchId();
    if (cleaned.length < 4) {
      setActionError('Shipment Batch ID must be at least 4 alphanumeric characters.');
      return;
    }
    setBusyBatchKey('selection');
    try {
      await onAssignShipmentBatch(selectedOrders, cleaned);
      setSelectedOrderIds([]);
      setBatchIdInput('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to assign shipment batch.');
    } finally {
      setBusyBatchKey(null);
    }
  };

  const handleClearBatchFromSelected = async () => {
    if (!onAssignShipmentBatch || selectedOrders.length === 0) return;
    setActionError(null);
    setBusyBatchKey('selection');
    try {
      await onAssignShipmentBatch(selectedOrders, null);
      setSelectedOrderIds([]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to remove orders from batch.');
    } finally {
      setBusyBatchKey(null);
    }
  };

  const handleBatchOperation = async (
    batchKey: string,
    fn: () => Promise<void>
  ) => {
    setActionError(null);
    setBusyBatchKey(batchKey);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to process shipment batch.');
    } finally {
      setBusyBatchKey(null);
    }
  };

  const renderOrderRows = (rows: WholesaleOrder[], showBatchBadgeColumn: boolean) => {
    const editableInSection = rows.filter(isOrderEditableForBatch);
    const allInSectionSelected =
      editableInSection.length > 0 &&
      editableInSection.every((o) => selectedOrderIds.includes(o.id));

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E2E5DF] bg-[#F8F8F6] text-xs font-medium text-[#4A5A52]">
              {onAssignShipmentBatch && (
                <th className="py-3 pl-4 pr-2 w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all editable orders in section"
                    disabled={editableInSection.length === 0}
                    checked={allInSectionSelected}
                    onChange={() => toggleSelectOrdersList(rows)}
                    className="rounded border-[#D4D8D0] text-[#1B4332] focus:ring-[#1B4332]"
                  />
                </th>
              )}
              <th className="py-3 px-4 whitespace-nowrap">Order</th>
              <th className="py-3 px-4 whitespace-nowrap">Commodity &amp; Farm</th>
              <th className="py-3 px-4 whitespace-nowrap">Logistics</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Volume</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Total Pi</th>
              <th className="py-3 px-4 whitespace-nowrap">Settlement &amp; Status</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E5DF] text-sm">
            {rows.map((order) => {
              const isBuyer = order.buyerId === currentUid;
              const isFarmer = order.farmerId === currentUid;
              const isBusy = busyOrderId === order.id;
              const isEditable = isOrderEditableForBatch(order);
              const isChecked = selectedOrderIds.includes(order.id);
              const sla = computeEscrowSlaState(order, nowMs);
              const canEnforceSla =
                Boolean(onEnforceOrderSla) &&
                sla.isBreached &&
                ((sla.enforcementAction === 'auto_cancel_unpaid' && (isBuyer || isFarmer)) ||
                  (sla.enforcementAction === 'sla_refund_buyer' && isBuyer) ||
                  (sla.enforcementAction === 'sla_release_producer' && isFarmer));

              return (
                <tr
                  key={order.id}
                  className={`transition-colors ${
                    isChecked ? 'bg-[#F0FDF4]/60' : 'hover:bg-[#F8F8F6]/60'
                  }`}
                >
                  {onAssignShipmentBatch && (
                    <td className="py-3.5 pl-4 pr-2 align-top">
                      <input
                        type="checkbox"
                        aria-label={`Select order ${order.orderNumber} for shipment batching`}
                        disabled={!isEditable}
                        checked={isChecked}
                        onChange={() => toggleSelectOrder(order.id)}
                        className="mt-0.5 rounded border-[#D4D8D0] text-[#1B4332] focus:ring-[#1B4332] disabled:opacity-35"
                      />
                    </td>
                  )}
                  <td className="py-3.5 px-4 align-top">
                    <div className="font-mono text-xs font-semibold text-[#18221D] tabular-nums">
                      {order.orderNumber}
                    </div>
                    {showBatchBadgeColumn && order.shipmentBatchId && (
                      <div className="font-mono text-[11px] text-[#1B4332] mt-0.5">
                        Batch: {order.shipmentBatchId}
                      </div>
                    )}
                    <div className="text-xs text-[#4A5A52] mt-0.5">
                      {isBuyer && isFarmer
                        ? 'Buyer & Seller'
                        : isBuyer
                        ? 'Buyer'
                        : isFarmer
                        ? 'Producer'
                        : currentUid && order.distributorOwnerId === currentUid
                        ? 'Distributor'
                        : 'Participant'}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 align-top">
                    <div className="font-medium text-[#18221D]">{order.cropName}</div>
                    <div className="text-xs text-[#4A5A52] mt-0.5">
                      {order.farmName} · Buyer: {order.buyerName}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 align-top">
                    <div className="text-xs font-medium text-[#18221D]">
                      {order.logisticsMode === 'local_distributor'
                        ? order.distributorName
                        : 'Direct Farm Pickup'}
                    </div>
                    <div className="text-xs text-[#4A5A52] mt-0.5">
                      {order.deliveryRegion}
                    </div>
                    {(order.pickupGhanaPostGps ||
                      order.deliveryGhanaPostGps ||
                      order.deliveryPlusCode ||
                      order.deliveryLandmark) && (
                      <div className="text-[11px] text-[#4A5A52] mt-1 space-y-0.5">
                        {order.pickupGhanaPostGps && (
                          <div className="font-mono tabular-nums">
                            Pickup: {order.pickupGhanaPostGps}
                          </div>
                        )}
                        {(order.deliveryGhanaPostGps || order.deliveryPlusCode) && (
                          <div className="font-mono tabular-nums">
                            Drop:{' '}
                            {[order.deliveryGhanaPostGps, order.deliveryPlusCode]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {order.deliveryLandmark && (
                          <div className="truncate max-w-[210px]">
                            {order.deliveryLandmark}
                          </div>
                        )}
                        <a
                          href={buildMapDirectionsHref({
                            ghanaPostGps:
                              order.deliveryGhanaPostGps || order.pickupGhanaPostGps,
                            plusCode: order.deliveryPlusCode,
                            landmark: order.deliveryLandmark,
                            region: order.deliveryRegion,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#1B4332] font-medium hover:underline"
                        >
                          <span>Route Map</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                    {(order.trackingStage ||
                      order.lastCheckpointLabel ||
                      order.carrierVehiclePlate ||
                      order.estimatedArrivalAtMs ||
                      typeof order.liveLocationLat === 'number' ||
                      typeof order.latestTempC === 'number' ||
                      (order.coldChainBreachCount || 0) > 0) && (
                      <div className="mt-1.5 pt-1.5 border-t border-[#E2E5DF] text-[11px] text-[#4A5A52] space-y-0.5">
                        {(order.trackingStage || order.lastCheckpointLabel) && (
                          <div className="font-medium text-[#18221D] truncate max-w-[220px]">
                            {getTrackingStageMeta(order.trackingStage)?.shortLabel
                              ? `${getTrackingStageMeta(order.trackingStage)!.shortLabel}: `
                              : ''}
                            {order.lastCheckpointLabel || 'Active waypoint'}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
                          {order.carrierVehiclePlate && <span>{order.carrierVehiclePlate}</span>}
                          {order.estimatedArrivalAtMs && order.status !== 'delivered' && (
                            <span>{formatEtaCountdown(order.estimatedArrivalAtMs, nowMs)}</span>
                          )}
                          {typeof order.latestTempC === 'number' && (
                            <span
                              className={
                                (order.coldChainBreachCount || 0) > 0
                                  ? 'text-[#B91C1C] font-semibold'
                                  : 'text-[#15803D]'
                              }
                            >
                              {order.latestTempC.toFixed(1)}°C
                              {typeof order.latestHumidityPct === 'number'
                                ? ` / ${order.latestHumidityPct.toFixed(0)}%`
                                : ''}
                            </span>
                          )}
                          {typeof order.liveLocationLat === 'number' &&
                            typeof order.liveLocationLng === 'number' && (
                              <a
                                href={buildMapDirectionsHref({
                                  latitude: order.liveLocationLat,
                                  longitude: order.liveLocationLng,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-[#1B4332] font-sans font-medium hover:underline"
                              >
                                <span>Live Pin</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                        </div>
                        {(order.coldChainBreachCount || 0) > 0 && (
                          <div className="text-[#B91C1C] font-medium">
                            Cold-Chain Alert ({order.coldChainBreachCount}{' '}
                            {order.coldChainBreachCount === 1 ? 'excursion' : 'excursions'})
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums text-[#18221D] whitespace-nowrap">
                    {order.quantityKg.toLocaleString()} kg
                  </td>
                  <td className="py-3.5 px-4 align-top text-right font-mono font-semibold tabular-nums text-[#B45309] whitespace-nowrap">
                    {order.totalPi.toFixed(2)} π
                  </td>
                  <td className="py-3.5 px-4 align-top">
                    <div className={`text-xs font-semibold ${STATUS_TEXT_CLASS[order.status]}`}>
                      {STATUS_LABELS[order.status]}
                    </div>
                    {isEditable ? (
                      <div
                        className={`mt-1 inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${
                          sla.isBreached
                            ? 'text-[#B91C1C] font-semibold'
                            : sla.isUrgent
                            ? 'text-[#B45309] font-medium'
                            : sla.stage === 'dispute_paused'
                            ? 'text-[#B45309]'
                            : 'text-[#4A5A52]'
                        }`}
                        title={sla.ruleSummary}
                      >
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{sla.countdownText}</span>
                      </div>
                    ) : order.slaOutcome ? (
                      <div className="mt-0.5 text-[11px] font-medium text-[#15803D]">
                        {formatSlaOutcomeLabel(order.slaOutcome)}
                      </div>
                    ) : null}
                    {order.piTxId && (
                      <div className="font-mono text-[11px] text-[#4A5A52] mt-0.5 truncate max-w-[160px]">
                        In: {order.piTxId}
                      </div>
                    )}
                    {order.piPayoutStatus === 'completed' && (
                      <div className="font-mono text-[11px] text-[#15803D] mt-0.5 truncate max-w-[160px]">
                        {order.piPayoutDirection === 'buyer_refund' || order.status === 'refunded'
                          ? 'A2U Refunded'
                          : 'A2U Paid'}
                        {order.piPayoutTxId ? ` · ${order.piPayoutTxId}` : ''}
                      </div>
                    )}
                    {(order.proofOfDeliverySignatureUrl ||
                      (order.proofOfDeliveryPhotos?.length || 0) > 0 ||
                      (order.disputeEvidence?.length || 0) > 0) && (
                      <button
                        type="button"
                        onClick={() => onOpenEscrow(order)}
                        className="mt-1 block text-[11px] font-medium text-[#1B4332] hover:underline text-left"
                      >
                        {[
                          order.proofOfDeliverySignatureUrl ||
                          (order.proofOfDeliveryPhotos?.length || 0) > 0
                            ? 'POD Verified'
                            : '',
                          (order.disputeEvidence?.length || 0) > 0
                            ? `${order.disputeEvidence!.length} Dispute File${
                                order.disputeEvidence!.length > 1 ? 's' : ''
                              }`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </button>
                    )}
                    {isFarmer &&
                      order.paymentMode === 'mainnet' &&
                      !order.farmerPiUid &&
                      order.status !== 'delivered' &&
                      order.status !== 'refunded' &&
                      order.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => onOpenEscrow(order)}
                          className="mt-1 text-[11px] font-medium text-[#B45309] hover:underline"
                        >
                          Link Pi UID
                        </button>
                      )}
                  </td>
                  <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {onOpenOrderQr && (
                        <button
                          type="button"
                          onClick={() => onOpenOrderQr(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332]"
                          title="Generate scannable order delivery QR"
                        >
                          <QrCode className="w-3 h-3 text-[#1B4332]" />
                          <span>Order QR</span>
                        </button>
                      )}
                      {onOpenExportDocs && (
                        <button
                          type="button"
                          onClick={() => onOpenExportDocs(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332]"
                          title="Generate Bill of Lading or Export Customs Declaration"
                        >
                          <FileText className="w-3 h-3 text-[#1B4332]" />
                          <span>Export Docs</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenEscrow(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332]"
                      >
                        <Lock className="w-3 h-3 text-[#1B4332]" />
                        <span>
                          {order.status === 'escrow_funded' ||
                          order.status === 'in_transit' ||
                          order.status === 'disputed'
                            ? 'Escrow & Track'
                            : 'Escrow'}
                        </span>
                      </button>
                      {isBuyer && order.status === 'pending_pi_payment' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onOpenEscrow(order)}
                          className="px-3 py-1.5 text-xs font-medium bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] disabled:opacity-50"
                        >
                          Pay with Pi
                        </button>
                      )}
                      {isFarmer && order.status === 'escrow_funded' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(order.id, () => onMarkInTransit(order))}
                          className="px-3 py-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50"
                        >
                          {isBusy ? 'Updating...' : 'Dispatch Lot'}
                        </button>
                      )}
                      {isBuyer &&
                        (order.status === 'in_transit' ||
                          (order.status === 'escrow_funded' &&
                            order.logisticsMode === 'farm_pickup')) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleAction(order.id, () => onConfirmDelivery(order))
                            }
                            className="px-3 py-1.5 text-xs font-medium bg-[#15803D] text-white rounded-lg hover:bg-[#166534] disabled:opacity-50"
                          >
                            {isBusy ? 'Releasing...' : 'Release Pi'}
                          </button>
                        )}
                      {canEnforceSla && onEnforceOrderSla && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(order.id, () => onEnforceOrderSla(order))}
                          className="px-3 py-1.5 text-xs font-semibold bg-[#B91C1C] text-white rounded-lg hover:bg-[#991B1B] disabled:opacity-50"
                        >
                          {isBusy
                            ? 'Enforcing...'
                            : sla.enforcementAction === 'auto_cancel_unpaid'
                            ? 'Enforce 24h Cancel'
                            : sla.enforcementAction === 'sla_refund_buyer'
                            ? 'Claim 72h Refund'
                            : 'Claim SLA Payout'}
                        </button>
                      )}
                      {(isBuyer || isFarmer) && order.status === 'pending_pi_payment' && !canEnforceSla && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(order.id, () => onCancelOrder(order))}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#4A5A52] hover:text-[#B91C1C]"
                        >
                          Cancel
                        </button>
                      )}
                      {onAssignShipmentBatch && order.shipmentBatchId && isEditable && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleAction(order.id, () => onAssignShipmentBatch([order], null))
                          }
                          title={`Remove ${order.orderNumber} from batch ${order.shipmentBatchId}`}
                          className="p-1.5 text-[#4A5A52] hover:text-[#B45309] rounded-lg"
                          aria-label={`Remove ${order.orderNumber} from shipment batch`}
                        >
                          <Unlink className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isFarmer &&
                        order.status === 'delivered' &&
                        order.logisticsMode === 'local_distributor' &&
                        (() => {
                          const existingReview = reviews.find(
                            (r) => r.orderId === order.id
                          );
                          if (existingReview) {
                            return (
                              <button
                                type="button"
                                onClick={() => onViewDistributorReview?.(order)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#FFFBEB] border border-[#B45309]/40 text-[#B45309] rounded-lg hover:border-[#B45309]"
                              >
                                <Star className="w-3 h-3 fill-[#B45309] text-[#B45309]" />
                                <span className="font-mono tabular-nums">
                                  {existingReview.rating}/5 Rated
                                </span>
                              </button>
                            );
                          }
                          if (onRateDistributor) {
                            return (
                              <button
                                type="button"
                                onClick={() => onRateDistributor(order)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
                              >
                                <Star className="w-3 h-3" />
                                <span>Rate Distributor</span>
                              </button>
                            );
                          }
                          return null;
                        })()}
                      {(order.status === 'delivered' ||
                        order.status === 'refunded' ||
                        order.status === 'cancelled') &&
                        !(
                          isFarmer &&
                          order.status === 'delivered' &&
                          order.logisticsMode === 'local_distributor'
                        ) && <span className="text-xs text-[#6B7280]">Closed</span>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <section id="orders" className="py-8 md:py-10">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#4A5A52] mb-1">
              Pi Escrow · Delivery QR · Shipment Batches
            </p>
            <h2 className="text-2xl font-bold text-[#18221D]">
              Wholesale Orders &amp; Escrow
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-[#ECEEE8] rounded-lg">
              {(
                [
                  ['all', 'All'],
                  ['active', 'Active'],
                  ['history', 'Closed'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setViewGroup(key);
                    setStatusFilter('all');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    viewGroup === key
                      ? 'bg-white text-[#18221D] shadow-sm'
                      : 'text-[#4A5A52] hover:text-[#18221D]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#ECEEE8] rounded-lg">
              {(
                [
                  [true, 'Batches'],
                  [false, 'Flat List'],
                ] as const
              ).map(([grouped, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setGroupByBatch(grouped)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    groupByBatch === grouped
                      ? 'bg-white text-[#18221D] shadow-sm'
                      : 'text-[#4A5A52] hover:text-[#18221D]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {currentUid && onOpenOrderScanner && (
              <button
                type="button"
                onClick={onOpenOrderScanner}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors whitespace-nowrap shrink-0"
              >
                <ScanLine className="w-3.5 h-3.5" />
                <span>Scan QR</span>
              </button>
            )}
          </div>
        </div>

        {/* Escrow Vault & Batch Summary Strip */}
        {currentUid && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 lg:divide-x lg:divide-[#E2E5DF] bg-white border border-[#E2E5DF] rounded-2xl p-5">
            <div className="lg:pr-5">
              <div className="text-xs text-[#4A5A52]">Locked in Pi Escrow</div>
              <div className="font-mono text-xl font-semibold text-[#1B4332] tabular-nums mt-0.5">
                {escrowTotals.lockedPi.toFixed(2)} π
              </div>
            </div>
            <div className="lg:px-5">
              <div className="text-xs text-[#4A5A52]">Awaiting Buyer Pi</div>
              <div className="font-mono text-xl font-semibold text-[#B45309] tabular-nums mt-0.5">
                {escrowTotals.awaitingPi.toFixed(2)} π
              </div>
            </div>
            <div className="lg:px-5">
              <div className="text-xs text-[#4A5A52]">Shipment Batches</div>
              <div className="font-mono text-xl font-semibold text-[#18221D] tabular-nums mt-0.5">
                {batchGroups.length} Active {batchGroups.length === 1 ? 'Batch' : 'Batches'}
              </div>
            </div>
            <div className="lg:pl-5">
              <div className="text-xs text-[#4A5A52]">Released to Producers</div>
              <div className="font-mono text-xl font-semibold text-[#15803D] tabular-nums mt-0.5">
                {escrowTotals.releasedPi.toFixed(2)} π
              </div>
            </div>
          </div>
        )}

        {/* Automated Escrow SLA Breach Action Strip */}
        {currentUid && actionableSlaOrders.length > 0 && (
          <div className="bg-[#FFFBEB] border border-[#F59E0B]/40 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-[#92400E]">
              <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">
                  {actionableSlaOrders.length}{' '}
                  {actionableSlaOrders.length === 1 ? 'contract has' : 'contracts have'} an expired SLA deadline ready for enforcement.
                </span>{' '}
                <span className="text-[#78350F]">
                  Automated Pi escrow rules allow claiming overdue refunds, inspection auto-releases, or restoring unpaid stock immediately.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenEscrow(actionableSlaOrders[0])}
              className="px-3 py-1.5 text-xs font-semibold bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] whitespace-nowrap shrink-0"
            >
              Review {actionableSlaOrders[0].orderNumber}
            </button>
          </div>
        )}

        {/* Search + Exact Status Filter */}
        {currentUid && orders.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-[#E2E5DF] rounded-xl p-3.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Batch ID, order #, crop, farm, or corridor..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg text-[#18221D] focus:outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Filter by exact order status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
                className="min-h-[36px] px-3 py-1.5 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg text-[#18221D] focus:outline-none focus:border-[#1B4332]"
              >
                <option value="all">All Statuses</option>
                <option value="pending_pi_payment">Awaiting Pi</option>
                <option value="escrow_funded">Escrow Locked</option>
                <option value="in_transit">In Transit</option>
                <option value="disputed">Disputed</option>
                <option value="delivered">Delivered &amp; Released</option>
                <option value="refunded">Refunded</option>
                <option value="cancelled">Cancelled</option>
              </select>

              {selectedOrders.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4332] whitespace-nowrap">
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    {selectedOrders.length} selected ({selectedTotals.kg.toLocaleString()} kg)
                  </span>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Active Bulk Batch Assignment Toolbar */}
        {currentUid && onAssignShipmentBatch && selectedOrders.length > 0 && (
          <div className="bg-[#F0FDF4] border border-[#1B4332]/30 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-[#1B4332]">
                Bulk Shipment Batch Assignment · {selectedOrders.length}{' '}
                {selectedOrders.length === 1 ? 'order' : 'orders'} ({selectedTotals.kg.toLocaleString()} kg ·{' '}
                {selectedTotals.pi.toFixed(2)} π)
              </div>
              <p className="text-xs text-[#4A5A52]">
                Enter an existing or new Shipment Batch ID to combine these orders under one shipping manifest.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {existingBatchIds.length > 0 && (
                <select
                  aria-label="Pick existing shipment batch"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setBatchIdInput(e.target.value);
                  }}
                  className="min-h-[38px] px-2.5 py-1.5 text-xs font-mono bg-white border border-[#D4D8D0] rounded-lg text-[#18221D]"
                >
                  <option value="">Pick existing batch...</option>
                  {existingBatchIds.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              )}

              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.SHIPMENT_BATCH_MAX}
                value={batchIdInput}
                onChange={(e) => setBatchIdInput(sanitizeBatchId(e.target.value))}
                placeholder="e.g. SB-261127-4821"
                className="min-h-[38px] w-44 px-3 py-1.5 text-xs font-mono uppercase bg-white border border-[#D4D8D0] rounded-lg text-[#18221D] focus:outline-none focus:border-[#1B4332]"
              />

              <button
                type="button"
                onClick={() => setBatchIdInput(generateShipmentBatchId())}
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332]"
              >
                New ID
              </button>

              <button
                type="button"
                disabled={busyBatchKey === 'selection'}
                onClick={() => void handleApplyBatchToSelected()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {busyBatchKey === 'selection'
                    ? 'Grouping...'
                    : batchIdInput.trim()
                    ? `Group as ${batchIdInput.trim()}`
                    : 'Auto-Generate & Group'}
                </span>
              </button>

              {selectedTotals.hasBatched && (
                <button
                  type="button"
                  disabled={busyBatchKey === 'selection'}
                  onClick={() => void handleClearBatchFromSelected()}
                  className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#B45309] rounded-lg hover:border-[#B45309] disabled:opacity-50"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>Ungroup</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedOrderIds([])}
                className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
                aria-label="Clear selection"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {actionError && (
          <div className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-2.5">
            {actionError}
          </div>
        )}

        {!currentUid ? (
          <div className="bg-white border border-[#E2E5DF] rounded-2xl p-10 text-center space-y-3">
            <h3 className="text-base font-semibold text-[#18221D]">
              Connect your account to view live wholesale orders
            </h3>
            <p className="text-sm text-[#4A5A52] max-w-md mx-auto">
              Buyers, farmers, and regional distributors track Pi Network escrow releases, dispatch milestones, and grouped shipment manifests here.
            </p>
            <button
              type="button"
              onClick={onOpenAccount}
              className="mt-2 min-h-[40px] px-4 py-2 text-sm font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors"
            >
              Sign In to View Ledger
            </button>
          </div>
        ) : loading ? (
          <div className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-3">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-11 bg-[#F1F2EE] rounded animate-pulse" />
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white border border-[#E2E5DF] rounded-2xl p-10 text-center space-y-2">
            <h3 className="text-base font-semibold text-[#18221D]">
              No matching wholesale orders yet
            </h3>
            <p className="text-sm text-[#4A5A52]">
              Add harvest lots to your Order Manifest or adjust your search/status filters above.
            </p>
          </div>
        ) : !groupByBatch ? (
          <div className="bg-white border border-[#E2E5DF] rounded-2xl overflow-hidden">
            {renderOrderRows(filteredOrders, true)}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Grouped Shipment Batch Manifest Cards */}
            {batchGroups.map((batch) => {
              const isCollapsed = Boolean(collapsedBatches[batch.batchId]);
              const isBatchBusy = busyBatchKey === batch.batchId;

              return (
                <div
                  key={batch.batchId}
                  className="bg-white border border-[#E2E5DF] rounded-2xl overflow-hidden"
                >
                  <div className="px-5 py-4 bg-[#F8F8F6] border-b border-[#E2E5DF] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedBatches((prev) => ({
                            ...prev,
                            [batch.batchId]: !prev[batch.batchId],
                          }))
                        }
                        aria-label={
                          isCollapsed
                            ? `Expand shipment batch ${batch.batchId}`
                            : `Collapse shipment batch ${batch.batchId}`
                        }
                        className="mt-0.5 p-1.5 rounded-lg bg-white border border-[#D4D8D0] text-[#18221D] hover:border-[#1B4332]"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4332]">
                            <Layers className="w-3.5 h-3.5" />
                            <span>Shipment Batch</span>
                          </span>
                          <span className="font-mono text-sm font-bold text-[#18221D] tabular-nums">
                            {batch.batchId}
                          </span>
                          <span className="font-mono text-xs text-[#4A5A52] tabular-nums">
                            · {batch.orders.length}{' '}
                            {batch.orders.length === 1 ? 'order' : 'orders'}
                          </span>
                        </div>
                        <div className="text-xs text-[#4A5A52]">
                          {batch.carriers.join(', ')} · {batch.regions.join(', ')}
                        </div>
                        <div className="text-[11px] font-medium text-[#4A5A52]">
                          {batch.statusSummary}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4">
                      <div className="flex items-center gap-5 text-right">
                        <div>
                          <div className="text-[11px] text-[#4A5A52]">Batch Tonnage</div>
                          <div className="font-mono text-sm font-semibold text-[#18221D] tabular-nums">
                            {batch.totalKg.toLocaleString()} kg ({(batch.totalKg / 1000).toFixed(2)} t)
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#4A5A52]">Manifest Value</div>
                          <div className="font-mono text-sm font-semibold text-[#B45309] tabular-nums">
                            {batch.totalPi.toFixed(2)} π
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {onBulkMarkInTransit && batch.dispatchEligible.length > 0 && (
                          <button
                            type="button"
                            disabled={isBatchBusy}
                            onClick={() =>
                              void handleBatchOperation(batch.batchId, () =>
                                onBulkMarkInTransit(batch.dispatchEligible)
                              )
                            }
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>
                              {isBatchBusy
                                ? 'Updating...'
                                : `Dispatch Ready (${batch.dispatchEligible.length})`}
                            </span>
                          </button>
                        )}

                        {onBulkConfirmDelivery && batch.releaseEligible.length > 0 && (
                          <button
                            type="button"
                            disabled={isBatchBusy}
                            onClick={() =>
                              void handleBatchOperation(batch.batchId, () =>
                                onBulkConfirmDelivery(batch.releaseEligible)
                              )
                            }
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold bg-[#15803D] text-white rounded-lg hover:bg-[#166534] disabled:opacity-50"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>
                              {isBatchBusy
                                ? 'Releasing...'
                                : `Release Ready (${batch.releaseEligible.length})`}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => triggerManifestDownload(batch.batchId, batch.orders)}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 text-[#1B4332]" />
                          <span>Batch Manifest</span>
                        </button>

                        {onOpenBatchExportDocs && (
                          <button
                            type="button"
                            onClick={() => onOpenBatchExportDocs(batch.batchId, batch.orders)}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-lg hover:border-[#B45309] whitespace-nowrap"
                            title="Generate Consolidated Batch Commercial Invoice & Packing List"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Invoice &amp; Packing</span>
                          </button>
                        )}

                        {onAssignShipmentBatch && batch.editableOrders.length > 0 && (
                          <button
                            type="button"
                            disabled={isBatchBusy}
                            onClick={() =>
                              void handleBatchOperation(batch.batchId, () =>
                                onAssignShipmentBatch(batch.editableOrders, null)
                              )
                            }
                            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#4A5A52] rounded-lg hover:border-[#B45309] hover:text-[#B45309] disabled:opacity-50"
                            title="Ungroup active orders from this shipment batch"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>Ungroup</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {!isCollapsed && renderOrderRows(batch.orders, false)}
                </div>
              );
            })}

            {/* Unbatched Individual Orders */}
            {unbatchedOrders.length > 0 && (
              <div className="bg-white border border-[#E2E5DF] rounded-2xl overflow-hidden">
                <div className="px-5 py-4 bg-[#F8F8F6] border-b border-[#E2E5DF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#18221D]">
                      Individual / Unbatched Orders ({unbatchedOrders.length})
                    </div>
                    <p className="text-xs text-[#4A5A52]">
                      Select active orders below or group all active unbatched lots under a single Shipment Batch ID.
                    </p>
                  </div>

                  {onAssignShipmentBatch &&
                    unbatchedOrders.filter(isOrderEditableForBatch).length >= 2 && (
                      <button
                        type="button"
                        disabled={busyBatchKey === 'unbatched-all'}
                        onClick={() => {
                          const editable = unbatchedOrders.filter(isOrderEditableForBatch);
                          const newBatchId = generateShipmentBatchId();
                          void handleBatchOperation('unbatched-all', () =>
                            onAssignShipmentBatch(editable, newBatchId)
                          );
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>
                          {busyBatchKey === 'unbatched-all'
                            ? 'Grouping...'
                            : `Batch All Active (${unbatchedOrders.filter(isOrderEditableForBatch).length})`}
                        </span>
                      </button>
                    )}
                </div>

                {renderOrderRows(unbatchedOrders, false)}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
