import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Globe,
  Layers,
  Package,
  Receipt,
  RefreshCw,
  Ship,
  X,
} from 'lucide-react';
import { exportWaybillAndDeclarationPdf } from '../lib/exportDocsPdf';
import { formatEtaDateTime, getTrackingStageMeta } from '../lib/shipmentTracking';
import {
  HarvestListing,
  LivePiFiatRates,
  ShipmentTrackingEvent,
  WholesaleOrder,
} from '../types';

export type ExportDocType =
  | 'bill_of_lading'
  | 'export_declaration'
  | 'commercial_invoice'
  | 'packing_list';

export type ValuationCurrency = 'PI' | 'USD' | 'EUR';

export interface ExportDocsBatch {
  batchId: string;
  orders: WholesaleOrder[];
}

interface ExportDocsModalProps {
  order: WholesaleOrder | null;
  listing?: HarvestListing | null;
  batch?: ExportDocsBatch | null;
  listings?: HarvestListing[];
  allOrders?: WholesaleOrder[];
  trackingEvents?: ShipmentTrackingEvent[];
  liveRates?: LivePiFiatRates | null;
  ratesLoading?: boolean;
  onRefreshLiveRates?: () => void;
  onClose: () => void;
}

const INCOTERMS = ['FOB', 'CIF', 'CIP', 'FCA', 'EXW', 'DAP', 'DDP'] as const;
type Incoterm = (typeof INCOTERMS)[number];

const TRANSPORT_MODES = [
  'Multimodal Sea + Road Freight',
  'Cross-Border Road Cold-Chain',
  'Air Freight (Perishables)',
  'Direct Farm-Gate Pickup (EXW)',
] as const;

const FALLBACK_USD_PER_PI = 0.62;
const FALLBACK_EUR_PER_PI = 0.57;

function formatRateInputValue(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '0.6200';
  return rate < 10 ? rate.toFixed(4) : rate.toFixed(2);
}

function formatRateDisplay(rate: number): string {
  return rate < 10 ? rate.toFixed(4) : rate.toFixed(2);
}

function suggestHsCode(cropName: string, category?: string): string {
  const text = `${cropName} ${category || ''}`.toLowerCase();
  if (text.includes('maize') || text.includes('corn')) return '1005.90';
  if (text.includes('soy')) return '1201.90';
  if (text.includes('rice')) return '1006.30';
  if (text.includes('wheat')) return '1001.99';
  if (text.includes('cocoa')) return '1801.00';
  if (text.includes('coffee')) return '0901.11';
  if (text.includes('shea') || text.includes('oil')) return '1515.90';
  if (text.includes('yam') || text.includes('cassava') || text.includes('root')) return '0714.90';
  if (text.includes('tomato')) return '0702.00';
  if (text.includes('pepper')) return '0709.60';
  if (text.includes('citrus') || text.includes('orange') || text.includes('mango')) return '0805.10';
  if (text.includes('fertilizer') || text.includes('urea') || text.includes('npk')) return '3105.20';
  if (text.includes('seed')) return '1209.91';
  if (text.includes('flour') || text.includes('farinha') || text.includes('meal')) return '1106.20';
  if (text.includes('farm input')) return '3105.90';
  return '0709.99';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerBlobDownload(content: string, mimeType: string, filename: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parsePositiveRate(raw: string, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

interface ResolvedExportLine {
  order: WholesaleOrder;
  listing: HarvestListing | null;
  hsCode: string;
  packages: number;
  netKg: number;
  grossKg: number;
  palletEstimate: number;
}

export const ExportDocsModal: React.FC<ExportDocsModalProps> = ({
  order,
  listing = null,
  batch = null,
  listings = [],
  allOrders = [],
  trackingEvents = [],
  liveRates = null,
  ratesLoading = false,
  onRefreshLiveRates,
  onClose,
}) => {
  const [docType, setDocType] = useState<ExportDocType>('bill_of_lading');
  const [valuationCurrency, setValuationCurrency] = useState<ValuationCurrency>('PI');
  const [usdPerPiInput, setUsdPerPiInput] = useState<string>(() =>
    formatRateInputValue(liveRates?.usdPerPi ?? FALLBACK_USD_PER_PI)
  );
  const [eurPerPiInput, setEurPerPiInput] = useState<string>(() =>
    formatRateInputValue(liveRates?.eurPerPi ?? FALLBACK_EUR_PER_PI)
  );
  const [ratesManuallyEdited, setRatesManuallyEdited] = useState<boolean>(false);
  const [preferBatchView, setPreferBatchView] = useState<boolean>(false);

  const [incoterm, setIncoterm] = useState<Incoterm>('FOB');
  const [hsCode, setHsCode] = useState('1005.90');
  const [transportMode, setTransportMode] = useState<string>(TRANSPORT_MODES[0]);
  const [originLocation, setOriginLocation] = useState('');
  const [destinationLocation, setDestinationLocation] = useState('');
  const [packageCount, setPackageCount] = useState('1');
  const [packageType, setPackageType] = useState('50 kg Export Sacks / Ventilated Crates');
  const [kgPerPackageInput, setKgPerPackageInput] = useState('50');
  const [tarePercentInput, setTarePercentInput] = useState('2');
  const [grossWeightKg, setGrossWeightKg] = useState('0');
  const [sealOrWaybillRef, setSealOrWaybillRef] = useState('');
  const [customsRemarks, setCustomsRemarks] = useState('');
  const [copied, setCopied] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Sibling batch orders when opened from a single order that carries a shipmentBatchId
  const siblingBatch = useMemo<ExportDocsBatch | null>(() => {
    if (batch && batch.orders.length > 0) return batch;
    if (!order?.shipmentBatchId || allOrders.length === 0) return null;
    const grouped = allOrders.filter((o) => o.shipmentBatchId === order.shipmentBatchId);
    if (grouped.length === 0) return null;
    return { batchId: order.shipmentBatchId, orders: grouped };
  }, [batch, order?.id, order?.shipmentBatchId, allOrders]);

  const effectiveBatch: ExportDocsBatch | null = useMemo(() => {
    if (batch && batch.orders.length > 0) return batch;
    if (preferBatchView && siblingBatch) return siblingBatch;
    return null;
  }, [batch, preferBatchView, siblingBatch]);

  const isBatchMode = Boolean(effectiveBatch && effectiveBatch.orders.length > 0);
  const activeOrders: WholesaleOrder[] = useMemo(() => {
    if (effectiveBatch && effectiveBatch.orders.length > 0) {
      return effectiveBatch.orders;
    }
    return order ? [order] : [];
  }, [effectiveBatch, order]);

  const primaryOrder = activeOrders[0] || null;
  const openKey = effectiveBatch
    ? `batch:${effectiveBatch.batchId}:${effectiveBatch.orders.length}`
    : order
    ? `order:${order.id}`
    : '';

  useEffect(() => {
    if (batch) {
      setPreferBatchView(true);
    } else {
      setPreferBatchView(false);
    }
  }, [batch?.batchId, order?.id]);

  useEffect(() => {
    if (!primaryOrder) return;
    setDocType(isBatchMode ? 'commercial_invoice' : 'bill_of_lading');
    setValuationCurrency('PI');
    setRatesManuallyEdited(false);
    setUsdPerPiInput(formatRateInputValue(liveRates?.usdPerPi ?? FALLBACK_USD_PER_PI));
    setEurPerPiInput(formatRateInputValue(liveRates?.eurPerPi ?? FALLBACK_EUR_PER_PI));
    setIncoterm(
      activeOrders.every((o) => o.logisticsMode === 'farm_pickup') ? 'EXW' : 'FOB'
    );
    const firstListing =
      listings.find((l) => l.id === primaryOrder.listingId) || listing || null;
    setHsCode(suggestHsCode(primaryOrder.cropName, firstListing?.category));
    setTransportMode(
      activeOrders.every((o) => o.logisticsMode === 'farm_pickup')
        ? TRANSPORT_MODES[3]
        : TRANSPORT_MODES[0]
    );

    const uniqueRegionsOrigin = Array.from(
      new Set(
        activeOrders
          .map((o) => {
            const l = listings.find((item) => item.id === o.listingId) || listing;
            return l?.region || o.deliveryRegion;
          })
          .filter(Boolean)
      )
    );
    const uniquePickupGps = Array.from(
      new Set(activeOrders.map((o) => o.pickupGhanaPostGps).filter(Boolean))
    );
    setOriginLocation(
      [
        uniqueRegionsOrigin.join(' / '),
        uniquePickupGps.length > 0 ? `Locators: ${uniquePickupGps.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'Producer Loading Hub'
    );

    const uniqueDestRegions = Array.from(
      new Set(activeOrders.map((o) => o.deliveryRegion).filter(Boolean))
    );
    const uniqueDropGps = Array.from(
      new Set(
        activeOrders
          .map((o) => o.deliveryGhanaPostGps || o.deliveryPlusCode)
          .filter(Boolean)
      )
    );
    setDestinationLocation(
      [uniqueDestRegions.join(' / '), uniqueDropGps.join(', ')].filter(Boolean).join(' · ') ||
        'Consignee Receiving Hub'
    );

    const totalNet = activeOrders.reduce((s, o) => s + o.quantityKg, 0);
    const estPackages = activeOrders.reduce(
      (s, o) => s + Math.max(1, Math.ceil(o.quantityKg / 50)),
      0
    );
    setKgPerPackageInput('50');
    setTarePercentInput('2');
    setPackageCount(String(estPackages));
    setPackageType('50 kg Export Sacks / Ventilated Crates');
    setGrossWeightKg(String(Math.round(totalNet * 1.02)));
    setSealOrWaybillRef(
      effectiveBatch
        ? effectiveBatch.batchId
        : primaryOrder.dispatchNotes || primaryOrder.escrowReleaseCode || primaryOrder.orderNumber
    );
    setCustomsRemarks(
      isBatchMode
        ? `Consolidated shipment batch (${activeOrders.length} wholesale contracts). Agricultural commodities inspected at origin bays with phytosanitary and moisture compliance verified.`
        : listing?.packagingNotes ||
            'Agricultural cargo inspected at loading bay. Phytosanitary and moisture compliance verified prior to dispatch.'
    );
    setCopied(false);
  }, [openKey]);

  useEffect(() => {
    if (!liveRates || ratesManuallyEdited) return;
    setUsdPerPiInput(formatRateInputValue(liveRates.usdPerPi));
    setEurPerPiInput(formatRateInputValue(liveRates.eurPerPi));
  }, [liveRates?.usdPerPi, liveRates?.eurPerPi, liveRates?.fetchedAtMs, ratesManuallyEdited]);

  const issueDate = useMemo(() => new Date().toISOString().slice(0, 10), [openKey]);

  const usdRate = parsePositiveRate(usdPerPiInput, liveRates?.usdPerPi ?? FALLBACK_USD_PER_PI);
  const eurRate = parsePositiveRate(eurPerPiInput, liveRates?.eurPerPi ?? FALLBACK_EUR_PER_PI);
  const kgPerPkg = Math.max(1, parsePositiveRate(kgPerPackageInput, 50));
  const tarePct = Math.min(25, Math.max(0, Number(tarePercentInput) || 0));

  const resolvedLines: ResolvedExportLine[] = useMemo(() => {
    return activeOrders.map((ord) => {
      const matchedListing =
        listings.find((l) => l.id === ord.listingId) ||
        (listing && listing.id === ord.listingId ? listing : null);
      const lineHs =
        !isBatchMode && activeOrders.length === 1
          ? hsCode
          : suggestHsCode(ord.cropName, matchedListing?.category);
      const packages =
        !isBatchMode && activeOrders.length === 1
          ? Math.max(1, Math.round(Number(packageCount) || Math.ceil(ord.quantityKg / kgPerPkg)))
          : Math.max(1, Math.ceil(ord.quantityKg / kgPerPkg));
      const grossKg =
        !isBatchMode && activeOrders.length === 1
          ? Math.max(ord.quantityKg, Math.round(Number(grossWeightKg) || ord.quantityKg * (1 + tarePct / 100)))
          : Math.round(ord.quantityKg * (1 + tarePct / 100));
      const palletEstimate = Math.max(1, Math.ceil(grossKg / 1000));
      return {
        order: ord,
        listing: matchedListing,
        hsCode: lineHs,
        packages,
        netKg: ord.quantityKg,
        grossKg,
        palletEstimate,
      };
    });
  }, [
    activeOrders,
    listings,
    listing,
    isBatchMode,
    hsCode,
    packageCount,
    grossWeightKg,
    kgPerPkg,
    tarePct,
  ]);

  if (!primaryOrder) return null;

  const activeRate =
    valuationCurrency === 'USD' ? usdRate : valuationCurrency === 'EUR' ? eurRate : 1;

  const totalNetKg = resolvedLines.reduce((sum, l) => sum + l.netKg, 0);
  const totalGrossKg = resolvedLines.reduce((sum, l) => sum + l.grossKg, 0);
  const totalPackages = resolvedLines.reduce((sum, l) => sum + l.packages, 0);
  const totalPallets = resolvedLines.reduce((sum, l) => sum + l.palletEstimate, 0);
  const totalPi = resolvedLines.reduce((sum, l) => sum + l.order.totalPi, 0);
  const convertedTotalValue = totalPi * activeRate;

  const formatMoney = (amount: number, currency: ValuationCurrency): string => {
    if (currency === 'USD') {
      return `$${amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} USD`;
    }
    if (currency === 'EUR') {
      return `€${amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} EUR`;
    }
    return `${amount.toFixed(2)} π`;
  };

  const unitLabel =
    valuationCurrency === 'PI' ? 'Unit (π/kg)' : `Unit (${valuationCurrency}/kg)`;
  const totalDisplay = formatMoney(convertedTotalValue, valuationCurrency);

  const valuationBreakdownNote =
    valuationCurrency === 'PI'
      ? `Approx. ${formatMoney(totalPi * usdRate, 'USD')} / ${formatMoney(
          totalPi * eurRate,
          'EUR'
        )} (at $${formatRateDisplay(usdRate)} USD / €${formatRateDisplay(eurRate)} EUR per π)`
      : `Settled via Pi Escrow: ${totalPi.toFixed(2)} π @ ${
          valuationCurrency === 'USD'
            ? `$${formatRateDisplay(usdRate)} USD`
            : `€${formatRateDisplay(eurRate)} EUR`
        } / π`;

  const uniqueExporters = Array.from(new Set(activeOrders.map((o) => o.farmName)));
  const uniqueBuyers = Array.from(
    new Set(
      activeOrders.map(
        (o) => `${o.buyerName}${o.buyerPiUsername ? ` (@${o.buyerPiUsername})` : ''}`
      )
    )
  );
  const uniqueCarriers = Array.from(
    new Set(
      activeOrders.map((o) =>
        o.logisticsMode === 'local_distributor'
          ? o.distributorName
          : 'Buyer-Arranged Direct Carrier'
      )
    )
  );
  const uniquePickupLocators = Array.from(
    new Set(activeOrders.map((o) => o.pickupGhanaPostGps).filter(Boolean))
  );
  const uniqueDropLocators = Array.from(
    new Set(
      activeOrders.map((o) => o.deliveryGhanaPostGps || o.deliveryPlusCode).filter(Boolean)
    )
  );

  const refIdentifier = effectiveBatch ? effectiveBatch.batchId : primaryOrder.orderNumber;
  const docCodePrefix: Record<ExportDocType, string> = {
    bill_of_lading: 'BL',
    export_declaration: 'EXP',
    commercial_invoice: 'CI',
    packing_list: 'PL',
  };
  const docTitleMap: Record<ExportDocType, string> = {
    bill_of_lading: isBatchMode
      ? 'MASTER BILL OF LADING / CONSOLIDATED WAYBILL'
      : 'NON-NEGOTIABLE WAYBILL / BILL OF LADING',
    export_declaration: isBatchMode
      ? 'CONSOLIDATED BATCH EXPORT CUSTOMS DECLARATION'
      : 'INTERNATIONAL EXPORT CUSTOMS DECLARATION',
    commercial_invoice: isBatchMode
      ? 'CONSOLIDATED BATCH COMMERCIAL INVOICE'
      : 'COMMERCIAL EXPORT INVOICE',
    packing_list: isBatchMode
      ? 'CONSOLIDATED BATCH PACKING LIST'
      : 'EXPORT PACKING LIST',
  };

  const docCode = `${docCodePrefix[docType]}-${refIdentifier}`;
  const docTitle = docTitleMap[docType];

  const exporterHeading =
    uniqueExporters.length === 1
      ? uniqueExporters[0]
      : `Consolidated Multi-Producer Lot (${uniqueExporters.length} Farms)`;
  const buyerHeading =
    uniqueBuyers.length === 1
      ? uniqueBuyers[0]
      : `Consolidated Consignees (${uniqueBuyers.length} Buyers)`;
  const carrierHeading = uniqueCarriers.join(', ');

  const buildPlainTextDocument = (targetDocType: ExportDocType = docType): string => {
    const targetCode = `${docCodePrefix[targetDocType]}-${refIdentifier}`;
    const targetTitle = docTitleMap[targetDocType];
    const isPacking = targetDocType === 'packing_list';

    const lines = [
      '========================================================================',
      `AGRIPI GLOBAL TRADE DOCUMENT — ${targetTitle}`,
      '========================================================================',
      `Document Ref       : ${targetCode}`,
      `Issue Date (UTC)   : ${issueDate}`,
      isBatchMode
        ? `Shipment Batch ID  : ${effectiveBatch!.batchId} (${activeOrders.length} Contracts)`
        : `Order Number       : ${primaryOrder.orderNumber}`,
      `Incoterm (2020)    : ${incoterm}`,
      `Transport Mode     : ${transportMode}`,
      `Waybill / Seal Ref : ${sealOrWaybillRef || 'N/A'}`,
      !isPacking
        ? `Valuation Currency : ${valuationCurrency}${
            valuationCurrency === 'PI'
              ? ''
              : ` (1 Pi = ${activeRate.toFixed(2)} ${valuationCurrency})`
          }`
        : `Total Packaging    : ${totalPackages.toLocaleString()} × ${packageType} (~${totalPallets} pallets)`,
      '',
      '1. EXPORTER / SHIPPER',
      `   Entity          : ${uniqueExporters.join('; ')}`,
      `   Origin Hub      : ${originLocation}`,
      `   Pickup Codes    : ${uniquePickupLocators.join(', ') || 'On manifest'}`,
      '',
      '2. IMPORTER / CONSIGNEE',
      `   Entity          : ${uniqueBuyers.join('; ')}`,
      `   Destination Hub : ${destinationLocation}`,
      `   Delivery Codes  : ${uniqueDropLocators.join(', ') || 'On manifest'}`,
      '',
      '3. CARRIER / FORWARDING AGENT',
      `   Carrier         : ${carrierHeading}`,
      ...(primaryOrder.carrierVehiclePlate || primaryOrder.carrierDriverName
        ? [
            `   Vehicle / Driver: ${primaryOrder.carrierVehiclePlate || 'N/A'} · ${
              primaryOrder.carrierDriverName || 'On manifest'
            }${primaryOrder.carrierDriverPhone ? ` (${primaryOrder.carrierDriverPhone})` : ''}`,
          ]
        : []),
      ...(primaryOrder.trackingStage || primaryOrder.lastCheckpointLabel || primaryOrder.estimatedArrivalAtMs
        ? [
            `   Live Waypoint   : ${
              getTrackingStageMeta(primaryOrder.trackingStage)?.label || 'Active transit'
            }${primaryOrder.lastCheckpointLabel ? ` — ${primaryOrder.lastCheckpointLabel}` : ''}`,
            `   Estimated ETA   : ${formatEtaDateTime(primaryOrder.estimatedArrivalAtMs)}`,
          ]
        : []),
      ...(typeof primaryOrder.latestTempC === 'number' ||
      typeof primaryOrder.coldChainTargetMinC === 'number'
        ? [
            `   Cold-Chain Audit: Target ${primaryOrder.coldChainTargetMinC ?? 2}..${
              primaryOrder.coldChainTargetMaxC ?? 10
            } °C (≤${primaryOrder.coldChainMaxHumidityPct ?? 85}% RH) · Latest ${
              typeof primaryOrder.latestTempC === 'number'
                ? `${primaryOrder.latestTempC.toFixed(1)} °C`
                : 'N/A'
            }${
              typeof primaryOrder.latestHumidityPct === 'number'
                ? ` / ${primaryOrder.latestHumidityPct.toFixed(0)}% RH`
                : ''
            } · Excursions: ${primaryOrder.coldChainBreachCount || 0}`,
          ]
        : []),
      ...(trackingEvents.length > 0
        ? [
            `   Logged Checkpts : ${trackingEvents
              .slice(0, 5)
              .map(
                (e) =>
                  `${new Date(e.recordedAtMs).toISOString().slice(0, 16)}Z ${e.checkpointLabel}${
                    typeof e.temperatureC === 'number' ? ` (${e.temperatureC.toFixed(1)}°C)` : ''
                  }`
              )
              .join(' | ')}`,
          ]
        : []),
      '',
      isPacking
        ? '4. ITEMIZED PACKING LIST & WEIGHT SCHEDULE'
        : '4. CARGO MANIFEST, TARIFF & COMMERCIAL VALUATION',
      ...resolvedLines.flatMap((line, idx) => {
        const unitVal = formatMoney(line.order.unitPricePi * activeRate, valuationCurrency);
        const lineVal = formatMoney(line.order.totalPi * activeRate, valuationCurrency);
        const gradeStr = line.listing?.qualityGrade ? ` (${line.listing.qualityGrade})` : '';
        return [
          `   [${idx + 1}] Order ${line.order.orderNumber} · ${line.order.cropName}${gradeStr}`,
          `       Shipper: ${line.order.farmName} | HS Code: ${line.hsCode}`,
          `       Packing: ${line.packages.toLocaleString()} × ${packageType} (~${line.palletEstimate} pallets) | Net ${line.netKg.toLocaleString()} kg / Gross ${line.grossKg.toLocaleString()} kg`,
          ...(isPacking
            ? [
                `       Locators: Pickup ${line.order.pickupGhanaPostGps || 'N/A'} -> Drop ${line.order.deliveryGhanaPostGps || line.order.deliveryPlusCode || line.order.deliveryRegion} | Release Code: ${line.order.escrowReleaseCode || 'N/A'}`,
              ]
            : [
                `       Price: ${unitVal}/kg | Line Value: ${lineVal} | Pi Escrow Tx: ${line.order.piTxId || line.order.piPaymentId || 'Pending'}`,
              ]),
        ];
      }),
      '',
      '5. CONSOLIDATED TOTALS',
      `   Total Contracts : ${activeOrders.length}`,
      `   Total Packages  : ${totalPackages.toLocaleString()} (${totalPallets} est. pallets)`,
      `   Total Net Wt    : ${totalNetKg.toLocaleString()} kg (${(totalNetKg / 1000).toFixed(2)} MT)`,
      `   Total Gross Wt  : ${totalGrossKg.toLocaleString()} kg (${(totalGrossKg / 1000).toFixed(2)} MT)`,
      ...(!isPacking
        ? [
            `   Total Declared  : ${totalDisplay}`,
            `   Valuation Note  : ${valuationBreakdownNote}`,
          ]
        : []),
      '',
      '6. CUSTOMS / PHYTOSANITARY REMARKS & DECLARATION',
      `   ${customsRemarks}`,
      '',
      targetDocType === 'bill_of_lading'
        ? 'Carrier acknowledges receipt of the above agricultural goods in apparent good order and condition for transport to the named destination.'
        : targetDocType === 'packing_list'
        ? 'Shipper certifies that package counts, net weights, tare allowances, and gross weights correspond accurately to the packed agricultural cargo.'
        : 'The exporter hereby declares that the particulars stated above are true and correct, and that the goods are of stated origin and eligible for international export.',
      '========================================================================',
    ];
    return lines.join('\n');
  };

  const buildSheetHtmlFragment = (targetDocType: ExportDocType): string => {
    const targetCode = `${docCodePrefix[targetDocType]}-${refIdentifier}`;
    const targetTitle = docTitleMap[targetDocType];
    const isPacking = targetDocType === 'packing_list';

    const rowsHtml = resolvedLines
      .map((line, idx) => {
        const gradeStr = line.listing?.qualityGrade ? ` (${line.listing.qualityGrade})` : '';
        const unitVal = formatMoney(line.order.unitPricePi * activeRate, valuationCurrency);
        const lineVal = formatMoney(line.order.totalPi * activeRate, valuationCurrency);
        return `
        <tr>
          <td style="font-family:monospace">${idx + 1}. ${escapeHtml(line.order.orderNumber)}</td>
          <td>
            <strong>${escapeHtml(`${line.order.cropName}${gradeStr}`)}</strong><br />
            <span style="color:#4A5A52;font-size:11px">${escapeHtml(line.order.farmName)}</span>
          </td>
          <td style="font-family:monospace">${escapeHtml(line.hsCode)}</td>
          <td>
            ${line.packages.toLocaleString()} pkgs<br />
            <span style="color:#4A5A52;font-size:11px">~${line.palletEstimate} pallet${line.palletEstimate > 1 ? 's' : ''}</span>
          </td>
          <td class="num">${line.netKg.toLocaleString()}</td>
          <td class="num">${line.grossKg.toLocaleString()}</td>
          ${
            isPacking
              ? `<td style="font-family:monospace;font-size:11px">${escapeHtml(
                  line.order.deliveryGhanaPostGps ||
                    line.order.deliveryPlusCode ||
                    line.order.deliveryRegion
                )}<br /><span style="color:#4A5A52">Rel: ${escapeHtml(
                  line.order.escrowReleaseCode || 'N/A'
                )}</span></td>`
              : `<td class="num">${escapeHtml(unitVal)}</td>
                 <td class="num"><strong>${escapeHtml(lineVal)}</strong></td>`
          }
        </tr>`;
      })
      .join('');

    const declarationParagraph =
      targetDocType === 'bill_of_lading'
        ? 'Received in apparent good order and condition unless otherwise noted above, to be delivered to the named consignee against Agric on Pi delivery verification.'
        : targetDocType === 'packing_list'
        ? 'The shipper certifies that all package counts, tare weights, net weights, and gross weights itemized in this consolidated packing list match the sealed export units.'
        : targetDocType === 'commercial_invoice'
        ? 'We certify that this commercial invoice is true and correct in every detail, and reflects the actual Pi Network escrow settlement value of the agricultural commodities listed.'
        : 'The exporter declares that the commodity descriptions, HS tariff codes, weights, and declared shipment valuation are true and accurate for international customs clearance.';

    const settledTxSummary = resolvedLines
      .map((l) => `${l.order.orderNumber}: ${l.order.piTxId || l.order.piPaymentId || 'Pending'}`)
      .join(' · ');

    return `
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">Agric on Pi Global Agricultural Trade Exchange</div>
        <h1>${escapeHtml(targetTitle)}</h1>
      </div>
      <div class="meta">
        <div><strong>Doc Ref:</strong> ${escapeHtml(targetCode)}</div>
        <div><strong>${isBatchMode ? 'Batch ID' : 'Order'}:</strong> ${escapeHtml(refIdentifier)}</div>
        <div><strong>Issue Date:</strong> ${escapeHtml(issueDate)}</div>
        <div><strong>Terms:</strong> ${escapeHtml(incoterm)}${
      isPacking ? ` · ${totalPackages} Pkgs` : ` · ${escapeHtml(valuationCurrency)}`
    }</div>
      </div>
    </div>

    <div class="grid">
      <div class="cell">
        <div class="label">Exporter(s) / Shipper(s)</div>
        <strong>${escapeHtml(uniqueExporters.join(', '))}</strong><br />
        Origin: ${escapeHtml(originLocation)}<br />
        Pickup Locators: ${escapeHtml(uniquePickupLocators.join(', ') || 'On manifest')}
      </div>
      <div class="cell">
        <div class="label">Consignee(s) / Importer(s)</div>
        <strong>${escapeHtml(uniqueBuyers.join(', '))}</strong><br />
        Destination: ${escapeHtml(destinationLocation)}<br />
        Delivery Locators: ${escapeHtml(uniqueDropLocators.join(', ') || 'On manifest')}
      </div>
    </div>

    <div class="grid">
      <div class="cell">
        <div class="label">Carrier &amp; Routing</div>
        <strong>${escapeHtml(carrierHeading)}</strong><br />
        Mode: ${escapeHtml(transportMode)}<br />
        Batch / Seal Ref: ${escapeHtml(sealOrWaybillRef || 'N/A')}${
      primaryOrder.carrierVehiclePlate
        ? `<br />Vehicle: <span style="font-family:monospace">${escapeHtml(
            primaryOrder.carrierVehiclePlate
          )}</span>${
            primaryOrder.carrierDriverName
              ? ` · ${escapeHtml(primaryOrder.carrierDriverName)}`
              : ''
          }`
        : ''
    }${
      typeof primaryOrder.latestTempC === 'number'
        ? `<br />Cold-Chain: <strong>${primaryOrder.latestTempC.toFixed(1)} °C</strong>${
            typeof primaryOrder.latestHumidityPct === 'number'
              ? ` / ${primaryOrder.latestHumidityPct.toFixed(0)}% RH`
              : ''
          } (Excursions: ${primaryOrder.coldChainBreachCount || 0})`
        : ''
    }
      </div>
      <div class="cell">
        <div class="label">${
          isPacking ? 'Consolidated Packing Summary' : 'Pi Network Settlement Verification'
        }</div>
        ${
          isPacking
            ? `Total Units: <strong>${totalPackages.toLocaleString()} × ${escapeHtml(
                packageType
              )}</strong><br />
               Pallet Estimate: <strong>${totalPallets}</strong> Euro/ISO Pallets (~1,000 kg cap)<br />
               Net / Gross: <strong>${totalNetKg.toLocaleString()} kg / ${totalGrossKg.toLocaleString()} kg</strong>`
            : `Total Escrow: <strong>${totalPi.toFixed(2)} π</strong> across ${
                activeOrders.length
              } order${activeOrders.length > 1 ? 's' : ''}<br />
               <span style="font-family:monospace;font-size:10.5px">${escapeHtml(
                 settledTxSummary
               )}</span>`
        }
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Order Ref</th>
          <th>Description of Goods &amp; Producer</th>
          <th>HS Code</th>
          <th>Packaging (${escapeHtml(packageType)})</th>
          <th class="num">Net (kg)</th>
          <th class="num">Gross (kg)</th>
          ${
            isPacking
              ? '<th>Drop Locator / Release</th>'
              : `<th class="num">${escapeHtml(unitLabel)}</th>
                 <th class="num">Line Total</th>`
          }
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot>
        <tr style="background:#F8F8F6;font-weight:700">
          <td colspan="3">CONSOLIDATED BATCH TOTALS (${activeOrders.length} CONTRACT${
      activeOrders.length > 1 ? 'S' : ''
    })</td>
          <td>${totalPackages.toLocaleString()} pkgs (~${totalPallets} pallets)</td>
          <td class="num">${totalNetKg.toLocaleString()}</td>
          <td class="num">${totalGrossKg.toLocaleString()}</td>
          ${
            isPacking
              ? `<td>Tare +${tarePct}% (${kgPerPkg} kg/pkg)</td>`
              : `<td class="num">—</td>
                 <td class="num">${escapeHtml(totalDisplay)}</td>`
          }
        </tr>
      </tfoot>
    </table>
    ${
      !isPacking
        ? `<div class="val-note">Valuation Basis: ${escapeHtml(valuationBreakdownNote)}</div>`
        : ''
    }

    <div class="footer">
      <div class="label">Customs, Phytosanitary &amp; Handling Remarks</div>
      <p style="margin:4px 0 10px">${escapeHtml(customsRemarks)}</p>
      <p style="margin:0;color:#4A5A52">${declarationParagraph}</p>
      <div class="sigs">
        <div class="sig-line">Authorized Shipper / Exporter Signature &amp; Stamp</div>
        <div class="sig-line">Carrier / Customs Inspecting Officer &amp; Date</div>
      </div>
    </div>
  </div>`;
  };

  const buildPrintableHtmlDocument = (includeInvoiceAndPackingPack = false): string => {
    const titleLabel = includeInvoiceAndPackingPack
      ? `BATCH-${refIdentifier} — Consolidated Commercial Invoice & Packing List`
      : `${docCode} — ${docTitle}`;

    const bodyContent = includeInvoiceAndPackingPack
      ? `${buildSheetHtmlFragment('commercial_invoice')}
         <div class="page-break"></div>
         ${buildSheetHtmlFragment('packing_list')}`
      : buildSheetHtmlFragment(docType);

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(titleLabel)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #18221D; margin: 0; padding: 32px; background: #fff; }
    .sheet { max-width: 900px; margin: 0 auto 28px; border: 1.5px solid #18221D; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; padding: 18px 22px; background: #F8F8F6; border-bottom: 1.5px solid #18221D; gap: 16px; }
    .brand { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #1B4332; }
    h1 { margin: 4px 0 0; font-size: 17px; }
    .meta { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 1.5; white-space: nowrap; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #D4D8D0; }
    .cell { padding: 14px 18px; border-right: 1px solid #D4D8D0; font-size: 12px; line-height: 1.5; }
    .cell:last-child { border-right: none; }
    .label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #4A5A52; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #D4D8D0; text-align: left; vertical-align: top; }
    th { background: #F8F8F6; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #4A5A52; }
    .num { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .val-note { padding: 8px 14px; font-size: 11px; color: #4A5A52; border-bottom: 1px solid #D4D8D0; background: #FFFDF7; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .footer { padding: 16px 20px; font-size: 11.5px; line-height: 1.55; background: #F8F8F6; }
    .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 28px; }
    .sig-line { border-top: 1px solid #18221D; padding-top: 6px; font-size: 11px; color: #4A5A52; }
    .page-break { height: 24px; }
    @media print { body { padding: 0; } .sheet { margin-bottom: 0; } .page-break { page-break-before: always; height: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
${bodyContent}
</body>
</html>`;
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextDocument());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  const handleExportPdf = () => {
    setExportingPdf(true);
    try {
      exportWaybillAndDeclarationPdf({
        isBatchMode,
        batchId: effectiveBatch?.batchId,
        refIdentifier,
        issueDate,
        incoterm,
        transportMode,
        valuationCurrency,
        activeRate,
        usdRate,
        eurRate,
        packageType,
        kgPerPkg,
        tarePct,
        sealOrWaybillRef,
        originLocation,
        destinationLocation,
        customsRemarks,
        uniqueExporters,
        uniqueBuyers,
        uniqueCarriers,
        uniquePickupLocators: uniquePickupLocators.filter((v): v is string => Boolean(v)),
        uniqueDropLocators: uniqueDropLocators.filter((v): v is string => Boolean(v)),
        primaryOrder,
        resolvedLines,
        trackingEvents,
      });
    } finally {
      window.setTimeout(() => setExportingPdf(false), 350);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#18221D]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-docs-modal-title"
    >
      <div className="bg-white border border-[#E2E5DF] rounded-xl w-full max-w-5xl overflow-hidden shadow-xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#E2E5DF] bg-[#F8F8F6]">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332]">
              {isBatchMode ? <Layers className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
              <span>
                {isBatchMode
                  ? `Consolidated Batch Shipping Documentation · ${activeOrders.length} ${
                      activeOrders.length === 1 ? 'Contract' : 'Contracts'
                    }`
                  : 'International Trade & Customs Documentation'}
              </span>
            </div>
            <h3 id="export-docs-modal-title" className="text-lg font-bold text-[#18221D] mt-0.5">
              {isBatchMode
                ? `Batch Export Pack — ${effectiveBatch!.batchId}`
                : `Export Docs — ${primaryOrder.orderNumber}`}
            </h3>
            <p className="text-xs text-[#4A5A52] mt-0.5">
              {isBatchMode
                ? 'Generate consolidated Commercial Invoice, Packing List, Master Bill of Lading, and Customs Declaration across all orders in this shipment batch.'
                : 'Generate a pre-filled Bill of Lading, Customs Declaration, Commercial Invoice, or Packing List with Pi-to-Fiat customs valuation.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label="Close export documentation modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-6 space-y-5">
          {/* Switch between Single Order & Consolidated Batch when opened from a batched order */}
          {!batch && siblingBatch && siblingBatch.orders.length > 1 && order && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg text-xs">
              <div className="text-[#18221D]">
                Order <span className="font-mono font-semibold">{order.orderNumber}</span> belongs
                to Shipment Batch{' '}
                <span className="font-mono font-semibold">{siblingBatch.batchId}</span> (
                {siblingBatch.orders.length} orders).
              </div>
              <button
                type="button"
                onClick={() => setPreferBatchView((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-white border border-[#1B4332] text-[#1B4332] rounded-md hover:bg-[#1B4332] hover:text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  {preferBatchView
                    ? `Switch to Single Order (${order.orderNumber})`
                    : `Switch to Consolidated Batch (${siblingBatch.orders.length})`}
                </span>
              </button>
            </div>
          )}

          {/* Document Type Tabs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 p-1 bg-[#ECEEE8] rounded-lg">
            {(
              [
                {
                  id: 'commercial_invoice' as const,
                  label: isBatchMode ? 'Batch Commercial Invoice' : 'Commercial Invoice',
                  icon: Receipt,
                },
                {
                  id: 'packing_list' as const,
                  label: isBatchMode ? 'Batch Packing List' : 'Packing List',
                  icon: Package,
                },
                {
                  id: 'bill_of_lading' as const,
                  label: isBatchMode ? 'Master Bill of Lading' : 'Bill of Lading',
                  icon: Ship,
                },
                {
                  id: 'export_declaration' as const,
                  label: 'Customs Declaration',
                  icon: FileSpreadsheet,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDocType(tab.id)}
                  className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    docType === tab.id
                      ? 'bg-white text-[#18221D] shadow-sm'
                      : 'text-[#4A5A52] hover:text-[#18221D]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Pi-to-Fiat Valuation Converter */}
          <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-[#1B4332] shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-[#18221D]">
                    Shipment Valuation Currency Converter (Pi ↔ Fiat)
                  </div>
                  <div className="text-[11px] text-[#4A5A52]">
                    Applies across every contract line item in your invoice, waybill, and customs declaration.
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
                {onRefreshLiveRates && (
                  <button
                    type="button"
                    onClick={() => {
                      setRatesManuallyEdited(false);
                      onRefreshLiveRates();
                    }}
                    disabled={ratesLoading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${ratesLoading ? 'animate-spin' : ''}`} />
                    <span>{ratesLoading ? 'Syncing...' : 'Refresh Live Rates'}</span>
                  </button>
                )}

                <div className="inline-flex items-center gap-1 p-1 bg-[#ECEEE8] rounded-lg">
                  {(
                    [
                      { id: 'PI', label: 'Pi (π)' },
                      { id: 'USD', label: 'USD ($)' },
                      { id: 'EUR', label: 'EUR (€)' },
                    ] as const
                  ).map((curr) => (
                    <button
                      key={curr.id}
                      type="button"
                      onClick={() => setValuationCurrency(curr.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        valuationCurrency === curr.id
                          ? 'bg-white text-[#18221D] shadow-sm'
                          : 'text-[#4A5A52] hover:text-[#18221D]'
                      }`}
                    >
                      {curr.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-1">
              <div>
                <label className="block text-[11px] font-medium text-[#3F4E46] mb-1">
                  Spot Rate (1 π in USD)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[#4A5A52]">
                    $
                  </span>
                  <input
                    type="number"
                    min="0.0001"
                    step="0.0001"
                    value={usdPerPiInput}
                    onChange={(e) => {
                      setRatesManuallyEdited(true);
                      setUsdPerPiInput(e.target.value);
                    }}
                    className="w-full pl-7 pr-12 py-1.5 text-xs font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#6B7280]">
                    USD/π
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#3F4E46] mb-1">
                  Spot Rate (1 π in EUR)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[#4A5A52]">
                    €
                  </span>
                  <input
                    type="number"
                    min="0.0001"
                    step="0.0001"
                    value={eurPerPiInput}
                    onChange={(e) => {
                      setRatesManuallyEdited(true);
                      setEurPerPiInput(e.target.value);
                    }}
                    className="w-full pl-7 pr-12 py-1.5 text-xs font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#6B7280]">
                    EUR/π
                  </span>
                </div>
              </div>

              <div className="bg-white border border-[#D4D8D0] rounded-lg px-3 py-1.5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#4A5A52]">
                  {isBatchMode ? 'Consolidated Total' : 'Declared Total'}
                </span>
                <span className="font-mono text-sm font-bold text-[#B45309] tabular-nums">
                  {totalDisplay}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4A5A52]">
              <span className="font-mono tabular-nums">{valuationBreakdownNote}</span>
              <span className="text-[#6B7280]">
                {ratesManuallyEdited && liveRates ? (
                  <>
                    Manual override active ·{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setRatesManuallyEdited(false);
                        setUsdPerPiInput(formatRateInputValue(liveRates.usdPerPi));
                        setEurPerPiInput(formatRateInputValue(liveRates.eurPerPi));
                      }}
                      className="text-[#1B4332] font-medium hover:underline"
                    >
                      Reset to {liveRates.sourceLabel} ($
                      {formatRateDisplay(liveRates.usdPerPi)})
                    </button>
                  </>
                ) : liveRates ? (
                  <>
                    {liveRates.isLive ? 'Live feed' : 'Cached / fallback'}:{' '}
                    {liveRates.sourceLabel} (
                    {new Date(liveRates.fetchedAtMs).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    )
                  </>
                ) : (
                  'Offline reference rate active'
                )}
              </span>
            </div>
          </div>

          {/* Editable Shipment / Packaging Parameters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium text-[#3F4E46] mb-1">Incoterm (2020)</label>
              <select
                value={incoterm}
                onChange={(e) => setIncoterm(e.target.value as Incoterm)}
                className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              >
                {INCOTERMS.map((term) => (
                  <option key={term} value={term}>
                    {term}
                  </option>
                ))}
              </select>
            </div>

            {!isBatchMode ? (
              <div>
                <label className="block font-medium text-[#3F4E46] mb-1">HS Tariff Code</label>
                <input
                  type="text"
                  maxLength={20}
                  value={hsCode}
                  onChange={(e) => setHsCode(e.target.value)}
                  placeholder="e.g. 1005.90"
                  className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            ) : (
              <div>
                <label className="block font-medium text-[#3F4E46] mb-1">
                  Unit Weight per Package (kg)
                </label>
                <input
                  type="number"
                  min={1}
                  max={2000}
                  value={kgPerPackageInput}
                  onChange={(e) => setKgPerPackageInput(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            )}

            <div>
              <label className="block font-medium text-[#3F4E46] mb-1">Transport Mode</label>
              <select
                value={transportMode}
                onChange={(e) => setTransportMode(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              >
                {TRANSPORT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-[#3F4E46] mb-1">
                Port / Hub of Loading (Origin)
              </label>
              <input
                type="text"
                maxLength={140}
                value={originLocation}
                onChange={(e) => setOriginLocation(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            <div>
              <label className="block font-medium text-[#3F4E46] mb-1">
                Port / Hub of Discharge (Destination)
              </label>
              <input
                type="text"
                maxLength={140}
                value={destinationLocation}
                onChange={(e) => setDestinationLocation(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            <div>
              <label className="block font-medium text-[#3F4E46] mb-1">
                Container / Seal / Waybill Ref
              </label>
              <input
                type="text"
                maxLength={80}
                value={sealOrWaybillRef}
                onChange={(e) => setSealOrWaybillRef(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            {!isBatchMode ? (
              <div>
                <label className="block font-medium text-[#3F4E46] mb-1">Package Count</label>
                <input
                  type="number"
                  min={1}
                  value={packageCount}
                  onChange={(e) => setPackageCount(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            ) : (
              <div>
                <label className="block font-medium text-[#3F4E46] mb-1">
                  Packaging Tare Allowance (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  step="0.5"
                  value={tarePercentInput}
                  onChange={(e) => setTarePercentInput(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            )}

            <div>
              <label className="block font-medium text-[#3F4E46] mb-1">
                Packaging Description
              </label>
              <input
                type="text"
                maxLength={80}
                value={packageType}
                onChange={(e) => setPackageType(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            {!isBatchMode ? (
              <div>
                <label className="block font-medium text-[#3F4E46] mb-1">Gross Weight (kg)</label>
                <input
                  type="number"
                  min={1}
                  value={grossWeightKg}
                  onChange={(e) => setGrossWeightKg(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            ) : (
              <div className="bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg px-3 py-2 flex items-center justify-between">
                <span className="text-[#4A5A52] font-medium">Auto Packing Totals</span>
                <span className="font-mono font-semibold text-[#18221D] tabular-nums">
                  {totalPackages.toLocaleString()} pkgs · {totalGrossKg.toLocaleString()} kg
                </span>
              </div>
            )}

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block font-medium text-[#3F4E46] mb-1">
                Customs, Phytosanitary &amp; Handling Remarks
              </label>
              <input
                type="text"
                maxLength={240}
                value={customsRemarks}
                onChange={(e) => setCustomsRemarks(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>
          </div>

          {/* Live Formatted Trade Document Preview */}
          <div className="border border-[#18221D]/30 rounded-xl overflow-hidden bg-white">
            <div className="px-5 py-3.5 bg-[#F8F8F6] border-b border-[#E2E5DF] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#1B4332] font-semibold">
                  Agric on Pi International Trade Document Preview
                </div>
                <div className="text-sm font-bold text-[#18221D]">{docTitle}</div>
              </div>
              <div className="text-xs font-mono text-[#4A5A52] sm:text-right tabular-nums">
                <div>Ref: {docCode}</div>
                <div>
                  Issued: {issueDate} · {incoterm} ·{' '}
                  {docType === 'packing_list'
                    ? `${totalPackages.toLocaleString()} pkgs (~${totalPallets} pallets)`
                    : valuationCurrency}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E2E5DF] text-xs">
              <div className="p-4 space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4A5A52]">
                  Exporter / Shipper
                </div>
                <div className="font-semibold text-[#18221D]">{exporterHeading}</div>
                {uniqueExporters.length > 1 && (
                  <div className="text-[#4A5A52]">{uniqueExporters.join(' · ')}</div>
                )}
                <div className="text-[#4A5A52]">{originLocation}</div>
              </div>
              <div className="p-4 space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4A5A52]">
                  Consignee / Importer
                </div>
                <div className="font-semibold text-[#18221D]">{buyerHeading}</div>
                {uniqueBuyers.length > 1 && (
                  <div className="text-[#4A5A52]">{uniqueBuyers.join(' · ')}</div>
                )}
                <div className="text-[#4A5A52]">{destinationLocation}</div>
              </div>
            </div>

            <div className="border-t border-[#E2E5DF] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8F8F6] border-b border-[#E2E5DF] text-[#4A5A52]">
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Order</th>
                    <th className="py-2.5 px-3 font-medium">Commodity &amp; Shipper</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">HS Code</th>
                    <th className="py-2.5 px-3 font-medium">Packaging</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Net / Gross (kg)
                    </th>
                    {docType === 'packing_list' ? (
                      <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                        Drop Locator / Release
                      </th>
                    ) : (
                      <>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          {unitLabel}
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Line Value
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E5DF]">
                  {resolvedLines.map((line) => (
                    <tr key={line.order.id}>
                      <td className="py-3 px-3 font-mono text-[#18221D] align-top whitespace-nowrap tabular-nums">
                        {line.order.orderNumber}
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-[#18221D]">
                          {line.order.cropName}
                          {line.listing?.qualityGrade ? (
                            <span className="font-normal text-[#4A5A52]">
                              {' '}
                              ({line.listing.qualityGrade})
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-[#4A5A52]">{line.order.farmName}</div>
                      </td>
                      <td className="py-3 px-3 font-mono align-top">{line.hsCode}</td>
                      <td className="py-3 px-3 align-top">
                        <div>
                          {line.packages.toLocaleString()} × {packageType}
                        </div>
                        <div className="text-[11px] text-[#4A5A52] font-mono tabular-nums">
                          ~{line.palletEstimate} pallet{line.palletEstimate > 1 ? 's' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums align-top whitespace-nowrap">
                        {line.netKg.toLocaleString()} / {line.grossKg.toLocaleString()} kg
                      </td>
                      {docType === 'packing_list' ? (
                        <td className="py-3 px-3 font-mono text-[11px] align-top">
                          <div>
                            {line.order.deliveryGhanaPostGps ||
                              line.order.deliveryPlusCode ||
                              line.order.deliveryRegion}
                          </div>
                          <div className="text-[#4A5A52]">
                            Rel: {line.order.escrowReleaseCode || 'N/A'}
                          </div>
                        </td>
                      ) : (
                        <>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#4A5A52] align-top whitespace-nowrap">
                            {formatMoney(line.order.unitPricePi * activeRate, valuationCurrency)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-[#B45309] tabular-nums align-top whitespace-nowrap">
                            {formatMoney(line.order.totalPi * activeRate, valuationCurrency)}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[#F8F8F6] border-t border-[#D4D8D0] font-semibold text-[#18221D]">
                    <td colSpan={3} className="py-2.5 px-3">
                      {isBatchMode ? 'Consolidated Batch Totals' : 'Shipment Totals'} (
                      {activeOrders.length} {activeOrders.length === 1 ? 'contract' : 'contracts'})
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">
                      {totalPackages.toLocaleString()} pkgs · ~{totalPallets} pallets
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {totalNetKg.toLocaleString()} / {totalGrossKg.toLocaleString()} kg
                    </td>
                    {docType === 'packing_list' ? (
                      <td className="py-2.5 px-3 font-mono text-[11px] text-[#4A5A52]">
                        {kgPerPkg} kg/pkg · +{tarePct}% tare
                      </td>
                    ) : (
                      <>
                        <td className="py-2.5 px-3 text-right text-[#6B7280]">—</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[#B45309] tabular-nums whitespace-nowrap">
                          {totalDisplay}
                        </td>
                      </>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>

            {docType !== 'packing_list' && (
              <div className="px-4 py-2 border-t border-[#E2E5DF] bg-[#FFFDF7] text-[11px] font-mono text-[#4A5A52] tabular-nums">
                {valuationBreakdownNote}
              </div>
            )}

            <div className="px-4 py-3 border-t border-[#E2E5DF] bg-[#F8F8F6] text-[11px] text-[#4A5A52] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-[#18221D]">Carrier:</span> {carrierHeading} ·{' '}
                {transportMode} · Ref:{' '}
                <span className="font-mono">{sealOrWaybillRef || refIdentifier}</span>
                {primaryOrder.carrierVehiclePlate && (
                  <>
                    {' '}
                    · Vehicle <span className="font-mono">{primaryOrder.carrierVehiclePlate}</span>
                  </>
                )}
                {typeof primaryOrder.latestTempC === 'number' && (
                  <>
                    {' '}
                    · Sensor{' '}
                    <span className="font-mono">
                      {primaryOrder.latestTempC.toFixed(1)}°C
                      {typeof primaryOrder.latestHumidityPct === 'number'
                        ? `/${primaryOrder.latestHumidityPct.toFixed(0)}%`
                        : ''}
                    </span>
                  </>
                )}
              </div>
              <div className="font-mono tabular-nums">
                Escrow Total: {totalPi.toFixed(2)} π
              </div>
            </div>
          </div>

          {/* Download & Copy Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E5DF]">
            <button
              type="button"
              onClick={handleCopyText}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1B4332]" />
                  <span>Copied Text Form</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Plain Text</span>
                </>
              )}
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  triggerBlobDownload(
                    buildPlainTextDocument(),
                    'text/plain;charset=utf-8',
                    `${docCode}.txt`
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-[#1B4332]" />
                <span>Download .TXT</span>
              </button>

              {isBatchMode && (
                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      buildPrintableHtmlDocument(true),
                      'text/html;charset=utf-8',
                      `BATCH-INVOICE-PACKING-${refIdentifier}.html`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-lg hover:border-[#B45309] whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Download Invoice + Packing Pack (.HTML)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  triggerBlobDownload(
                    buildPrintableHtmlDocument(false),
                    'text/html;charset=utf-8',
                    `${docCode}.html`
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#1B4332]" />
                <span>Download Print-Ready Form (.HTML)</span>
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                disabled={exportingPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-60 whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>
                  {exportingPdf ? 'Generating PDF...' : 'Export Waybill & Declaration (.PDF)'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
