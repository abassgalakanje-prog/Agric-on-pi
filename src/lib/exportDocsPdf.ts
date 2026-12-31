import { jsPDF } from 'jspdf';
import { formatEtaDateTime, getTrackingStageMeta } from './shipmentTracking';
import { HarvestListing, ShipmentTrackingEvent, WholesaleOrder } from '../types';

export type PdfExportDocType = 'bill_of_lading' | 'export_declaration';

export interface PdfResolvedExportLine {
  order: WholesaleOrder;
  listing: HarvestListing | null;
  hsCode: string;
  packages: number;
  netKg: number;
  grossKg: number;
  palletEstimate: number;
}

export interface ShipmentPdfPayload {
  isBatchMode: boolean;
  batchId?: string;
  refIdentifier: string;
  issueDate: string;
  incoterm: string;
  transportMode: string;
  valuationCurrency: 'PI' | 'USD' | 'EUR';
  activeRate: number;
  usdRate: number;
  eurRate: number;
  packageType: string;
  kgPerPkg: number;
  tarePct: number;
  sealOrWaybillRef: string;
  originLocation: string;
  destinationLocation: string;
  customsRemarks: string;
  uniqueExporters: string[];
  uniqueBuyers: string[];
  uniqueCarriers: string[];
  uniquePickupLocators: string[];
  uniqueDropLocators: string[];
  primaryOrder: WholesaleOrder;
  resolvedLines: PdfResolvedExportLine[];
  trackingEvents: ShipmentTrackingEvent[];
}

// Built-in PDF Helvetica (WinAnsi) lacks Greek Pi and math symbols like ≤ / ↔.
function safePdfText(value: string): string {
  return String(value ?? '')
    .replace(/π/g, 'Pi')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/↔/g, '<->')
    .replace(/→/g, '->')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2022]/g, '-')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF\u2013\u2014\u2026\u20AC]/g, '');
}

function formatPdfMoney(
  amount: number,
  currency: 'PI' | 'USD' | 'EUR'
): string {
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
  return `${amount.toFixed(2)} Pi`;
}

function formatRate(rate: number): string {
  return rate < 10 ? rate.toFixed(4) : rate.toFixed(2);
}

const COLORS = {
  forest: [27, 67, 50] as [number, number, number], // #1B4332
  ink: [24, 34, 29] as [number, number, number], // #18221D
  slate: [74, 90, 82] as [number, number, number], // #4A5A52
  muted: [107, 114, 128] as [number, number, number], // #6B7280
  border: [212, 216, 208] as [number, number, number], // #D4D8D0
  surface: [248, 248, 246] as [number, number, number], // #F8F8F6
  warmBg: [255, 253, 247] as [number, number, number], // #FFFDF7
  amber: [180, 83, 9] as [number, number, number], // #B45309
  white: [255, 255, 255] as [number, number, number],
};

function renderDocumentSection(
  doc: jsPDF,
  targetDocType: PdfExportDocType,
  payload: ShipmentPdfPayload
): void {
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm A4
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm A4
  const margin = 12;
  const contentWidth = pageWidth - margin * 2; // 186mm
  const bottomLimit = pageHeight - 16;

  const isDeclaration = targetDocType === 'export_declaration';
  const docCode = `${isDeclaration ? 'EXP' : 'BL'}-${payload.refIdentifier}`;
  const docTitle = isDeclaration
    ? payload.isBatchMode
      ? 'CONSOLIDATED BATCH EXPORT CUSTOMS DECLARATION'
      : 'INTERNATIONAL EXPORT CUSTOMS DECLARATION'
    : payload.isBatchMode
      ? 'MASTER BILL OF LADING / CONSOLIDATED WAYBILL'
      : 'NON-NEGOTIABLE WAYBILL / BILL OF LADING';

  const totalNetKg = payload.resolvedLines.reduce((sum, l) => sum + l.netKg, 0);
  const totalGrossKg = payload.resolvedLines.reduce((sum, l) => sum + l.grossKg, 0);
  const totalPackages = payload.resolvedLines.reduce((sum, l) => sum + l.packages, 0);
  const totalPallets = payload.resolvedLines.reduce((sum, l) => sum + l.palletEstimate, 0);
  const totalPi = payload.resolvedLines.reduce((sum, l) => sum + l.order.totalPi, 0);
  const totalDisplay = formatPdfMoney(totalPi * payload.activeRate, payload.valuationCurrency);

  const valuationBreakdownNote =
    payload.valuationCurrency === 'PI'
      ? `Approx. ${formatPdfMoney(totalPi * payload.usdRate, 'USD')} / ${formatPdfMoney(
          totalPi * payload.eurRate,
          'EUR'
        )} (at $${formatRate(payload.usdRate)} USD / €${formatRate(payload.eurRate)} EUR per Pi)`
      : `Settled via Pi Escrow: ${totalPi.toFixed(2)} Pi @ ${
          payload.valuationCurrency === 'USD'
            ? `$${formatRate(payload.usdRate)} USD`
            : `€${formatRate(payload.eurRate)} EUR`
        } / Pi`;

  let y = margin;

  const drawContinuationHeader = () => {
    doc.setFillColor(...COLORS.forest);
    doc.rect(margin, y, contentWidth, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.white);
    doc.text(safePdfText(`${docTitle} (Continued)`), margin + 3, y + 5.2);
    doc.setFont('courier', 'bold');
    doc.text(safePdfText(docCode), pageWidth - margin - 3, y + 5.2, { align: 'right' });
    y += 12;
  };

  // Header band
  doc.setDrawColor(...COLORS.ink);
  doc.setLineWidth(0.4);
  doc.setFillColor(...COLORS.surface);
  doc.rect(margin, y, contentWidth, 24, 'FD');

  // Forest accent strip on left of header
  doc.setFillColor(...COLORS.forest);
  doc.rect(margin, y, 2.5, 24, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.forest);
  doc.text('AGRIPI GLOBAL AGRICULTURAL TRADE EXCHANGE', margin + 6, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.ink);
  const wrappedTitle = doc.splitTextToSize(safePdfText(docTitle), 116);
  doc.text(wrappedTitle.slice(0, 2), margin + 6, y + 12.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.slate);
  doc.text(
    safePdfText(
      payload.isBatchMode
        ? `Batch Export Pack · ${payload.resolvedLines.length} Wholesale Contracts`
        : `Single Contract Shipment Document · ${payload.incoterm} (2020)`
    ),
    margin + 6,
    y + 20.8
  );

  // Right-aligned metadata box inside header
  const metaRight = pageWidth - margin - 4;
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(safePdfText(`Ref: ${docCode}`), metaRight, y + 6.5, { align: 'right' });
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLORS.slate);
  doc.text(
    safePdfText(`${payload.isBatchMode ? 'Batch' : 'Order'}: ${payload.refIdentifier}`),
    metaRight,
    y + 11.2,
    { align: 'right' }
  );
  doc.text(safePdfText(`Issued: ${payload.issueDate}`), metaRight, y + 15.8, {
    align: 'right',
  });
  doc.text(
    safePdfText(`Terms: ${payload.incoterm} · ${payload.valuationCurrency}`),
    metaRight,
    y + 20.4,
    { align: 'right' }
  );

  y += 28;

  // Helper to render a 2-column info row with auto height
  const drawInfoRow = (
    left: { label: string; title: string; lines: string[] },
    right: { label: string; title: string; lines: string[] }
  ) => {
    const colWidth = contentWidth / 2;
    const textMaxW = colWidth - 8;

    doc.setFontSize(7.4);
    const leftTitleLines = doc.splitTextToSize(safePdfText(left.title), textMaxW);
    const rightTitleLines = doc.splitTextToSize(safePdfText(right.title), textMaxW);
    const leftBodyLines = left.lines.flatMap((line) =>
      doc.splitTextToSize(safePdfText(line), textMaxW)
    );
    const rightBodyLines = right.lines.flatMap((line) =>
      doc.splitTextToSize(safePdfText(line), textMaxW)
    );

    const leftHeight = 8 + leftTitleLines.length * 3.8 + leftBodyLines.length * 3.5 + 3;
    const rightHeight = 8 + rightTitleLines.length * 3.8 + rightBodyLines.length * 3.5 + 3;
    const rowHeight = Math.max(20, leftHeight, rightHeight);

    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.25);
    doc.setFillColor(...COLORS.white);
    doc.rect(margin, y, contentWidth, rowHeight, 'FD');
    doc.line(margin + colWidth, y, margin + colWidth, y + rowHeight);

    const paintCell = (
      x: number,
      label: string,
      titleLines: string[],
      bodyLines: string[]
    ) => {
      let cy = y + 4.8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...COLORS.forest);
      doc.text(safePdfText(label.toUpperCase()), x + 4, cy);
      cy += 4.2;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.ink);
      doc.text(titleLines, x + 4, cy);
      cy += titleLines.length * 3.8 + 0.5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.slate);
      doc.text(bodyLines, x + 4, cy);
    };

    paintCell(margin, left.label, leftTitleLines, leftBodyLines);
    paintCell(margin + colWidth, right.label, rightTitleLines, rightBodyLines);

    y += rowHeight + 3;
  };

  // Parties row
  drawInfoRow(
    {
      label: '1. Exporter(s) / Shipper(s)',
      title: payload.uniqueExporters.join(', ') || 'Verified Agric on Pi Producer',
      lines: [
        `Origin: ${payload.originLocation}`,
        `Pickup Codes: ${payload.uniquePickupLocators.join(', ') || 'On manifest'}`,
      ],
    },
    {
      label: '2. Consignee(s) / Importer(s)',
      title: payload.uniqueBuyers.join(', ') || 'Verified Wholesale Buyer',
      lines: [
        `Destination: ${payload.destinationLocation}`,
        `Delivery Codes: ${payload.uniqueDropLocators.join(', ') || 'On manifest'}`,
      ],
    }
  );

  // Carrier & Settlement row
  const carrierLines: string[] = [
    `Mode: ${payload.transportMode}`,
    `Waybill / Seal Ref: ${payload.sealOrWaybillRef || 'N/A'}`,
  ];
  const p = payload.primaryOrder;
  if (p.carrierVehiclePlate || p.carrierDriverName) {
    carrierLines.push(
      `Vehicle / Driver: ${p.carrierVehiclePlate || 'N/A'} · ${p.carrierDriverName || 'On manifest'}${
        p.carrierDriverPhone ? ` (${p.carrierDriverPhone})` : ''
      }`
    );
  }
  if (p.trackingStage || p.lastCheckpointLabel || p.estimatedArrivalAtMs) {
    const stageLabel = getTrackingStageMeta(p.trackingStage)?.label || 'Active transit';
    carrierLines.push(
      `Status: ${stageLabel}${p.lastCheckpointLabel ? ` - ${p.lastCheckpointLabel}` : ''}`
    );
    if (p.estimatedArrivalAtMs) {
      carrierLines.push(`Estimated ETA: ${formatEtaDateTime(p.estimatedArrivalAtMs)}`);
    }
  }
  if (typeof p.latestTempC === 'number' || typeof p.coldChainTargetMinC === 'number') {
    carrierLines.push(
      `Cold-Chain: Target ${p.coldChainTargetMinC ?? 2}..${p.coldChainTargetMaxC ?? 10} °C · Latest ${
        typeof p.latestTempC === 'number' ? `${p.latestTempC.toFixed(1)} °C` : 'N/A'
      }${
        typeof p.latestHumidityPct === 'number' ? ` / ${p.latestHumidityPct.toFixed(0)}% RH` : ''
      } (Excursions: ${p.coldChainBreachCount || 0})`
    );
  }

  const txLines = payload.resolvedLines.map(
    (l) => `${l.order.orderNumber}: ${l.order.piTxId || l.order.piPaymentId || 'Pending'}`
  );
  const settlementLines: string[] = [
    `Escrow Total: ${totalPi.toFixed(2)} Pi (${payload.resolvedLines.length} ${
      payload.resolvedLines.length === 1 ? 'contract' : 'contracts'
    })`,
    `Declared Value: ${totalDisplay}`,
    ...txLines.slice(0, 4),
    ...(txLines.length > 4 ? [`+${txLines.length - 4} additional settled contract(s)`] : []),
  ];

  drawInfoRow(
    {
      label: '3. Carrier, Routing & Transit Audit',
      title: payload.uniqueCarriers.join(', ') || 'Designated Carrier',
      lines: carrierLines,
    },
    {
      label: '4. Pi Network Settlement Verification',
      title: `Escrow Ledger (${payload.valuationCurrency})`,
      lines: settlementLines,
    }
  );

  // Manifest table header
  const cols = [
    { key: 'ref', label: 'Order Ref', w: 26, align: 'left' as const },
    { key: 'desc', label: 'Description & Producer', w: 49, align: 'left' as const },
    { key: 'hs', label: 'HS Code', w: 17, align: 'left' as const },
    { key: 'pkg', label: 'Packaging', w: 24, align: 'left' as const },
    { key: 'wt', label: 'Net / Gross (kg)', w: 25, align: 'right' as const },
    {
      key: 'unit',
      label: `Unit (${payload.valuationCurrency === 'PI' ? 'Pi' : payload.valuationCurrency}/kg)`,
      w: 21,
      align: 'right' as const,
    },
    { key: 'total', label: 'Line Total', w: 24, align: 'right' as const },
  ];

  const drawTableHeader = () => {
    doc.setFillColor(...COLORS.forest);
    doc.rect(margin, y, contentWidth, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.white);
    let cx = margin;
    for (const col of cols) {
      if (col.align === 'right') {
        doc.text(safePdfText(col.label.toUpperCase()), cx + col.w - 2, y + 4.9, {
          align: 'right',
        });
      } else {
        doc.text(safePdfText(col.label.toUpperCase()), cx + 2, y + 4.9);
      }
      cx += col.w;
    }
    y += 7.5;
  };

  drawTableHeader();

  payload.resolvedLines.forEach((line, idx) => {
    const gradeStr = line.listing?.qualityGrade ? ` (${line.listing.qualityGrade})` : '';
    const refLines = doc.splitTextToSize(
      safePdfText(`${idx + 1}. ${line.order.orderNumber}`),
      cols[0].w - 3
    );
    const descLines = doc.splitTextToSize(
      safePdfText(`${line.order.cropName}${gradeStr}`),
      cols[1].w - 4
    );
    const farmLines = doc.splitTextToSize(safePdfText(line.order.farmName), cols[1].w - 4);
    const pkgLines = doc.splitTextToSize(
      safePdfText(`${line.packages.toLocaleString()} pkgs (~${line.palletEstimate} plt)`),
      cols[3].w - 3
    );
    const rowH = Math.max(
      11,
      Math.max(
        refLines.length * 3.5 + 3,
        descLines.length * 3.4 + farmLines.length * 3.1 + 3.5,
        pkgLines.length * 3.4 + 3
      )
    );

    if (y + rowH > bottomLimit - 24) {
      doc.addPage();
      y = margin;
      drawContinuationHeader();
      drawTableHeader();
    }

    if (idx % 2 === 1) {
      doc.setFillColor(...COLORS.surface);
      doc.rect(margin, y, contentWidth, rowH, 'F');
    } else {
      doc.setFillColor(...COLORS.white);
      doc.rect(margin, y, contentWidth, rowH, 'F');
    }
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.2);
    doc.rect(margin, y, contentWidth, rowH, 'S');

    let cx = margin;
    // Order Ref
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...COLORS.ink);
    doc.text(refLines, cx + 2, y + 4.4);
    cx += cols[0].w;

    // Description & Producer
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...COLORS.ink);
    doc.text(descLines, cx + 2, y + 4.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.slate);
    doc.text(farmLines, cx + 2, y + 4.2 + descLines.length * 3.4 + 0.4);
    cx += cols[1].w;

    // HS Code
    doc.setFont('courier', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.forest);
    doc.text(safePdfText(line.hsCode), cx + 2, y + 4.5);
    cx += cols[2].w;

    // Packaging
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(...COLORS.slate);
    doc.text(pkgLines, cx + 2, y + 4.4);
    cx += cols[3].w;

    // Net / Gross
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...COLORS.ink);
    doc.text(
      safePdfText(`${line.netKg.toLocaleString()} / ${line.grossKg.toLocaleString()}`),
      cx + cols[4].w - 2,
      y + 4.5,
      { align: 'right' }
    );
    cx += cols[4].w;

    // Unit
    const unitVal = formatPdfMoney(
      line.order.unitPricePi * payload.activeRate,
      payload.valuationCurrency
    );
    doc.setTextColor(...COLORS.slate);
    doc.text(safePdfText(unitVal), cx + cols[5].w - 2, y + 4.5, { align: 'right' });
    cx += cols[5].w;

    // Line Total
    const lineVal = formatPdfMoney(
      line.order.totalPi * payload.activeRate,
      payload.valuationCurrency
    );
    doc.setFont('courier', 'bold');
    doc.setTextColor(...COLORS.amber);
    doc.text(safePdfText(lineVal), cx + cols[6].w - 2, y + 4.5, { align: 'right' });

    y += rowH;
  });

  // Totals row
  if (y + 18 > bottomLimit) {
    doc.addPage();
    y = margin;
    drawContinuationHeader();
  }

  doc.setFillColor(...COLORS.surface);
  doc.setDrawColor(...COLORS.ink);
  doc.setLineWidth(0.35);
  doc.rect(margin, y, contentWidth, 9, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLORS.ink);
  doc.text(
    safePdfText(
      `TOTALS (${payload.resolvedLines.length} ${
        payload.resolvedLines.length === 1 ? 'CONTRACT' : 'CONTRACTS'
      })`
    ),
    margin + 2,
    y + 5.7
  );

  const pkgColX = margin + cols[0].w + cols[1].w + cols[2].w;
  doc.setFont('courier', 'bold');
  doc.setFontSize(6.9);
  doc.text(
    safePdfText(`${totalPackages.toLocaleString()} pkgs / ~${totalPallets} plt`),
    pkgColX + 2,
    y + 5.7
  );

  const wtColX = pkgColX + cols[3].w;
  doc.text(
    safePdfText(`${totalNetKg.toLocaleString()} / ${totalGrossKg.toLocaleString()}`),
    wtColX + cols[4].w - 2,
    y + 5.7,
    { align: 'right' }
  );

  const totalColX = wtColX + cols[4].w + cols[5].w;
  doc.setTextColor(...COLORS.amber);
  doc.text(safePdfText(totalDisplay), totalColX + cols[6].w - 2, y + 5.7, { align: 'right' });
  y += 9;

  // Valuation note strip
  doc.setFillColor(...COLORS.warmBg);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.2);
  doc.rect(margin, y, contentWidth, 7, 'FD');
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.7);
  doc.setTextColor(...COLORS.slate);
  doc.text(
    safePdfText(
      `Valuation Basis: ${valuationBreakdownNote} · Packaging: ${payload.packageType} (${payload.kgPerPkg} kg/pkg, +${payload.tarePct}% tare)`
    ),
    margin + 3,
    y + 4.6
  );
  y += 10.5;

  // Optional recent tracking checkpoint strip (great for Waybill audits)
  if (payload.trackingEvents.length > 0 && y + 18 < bottomLimit) {
    const eventsSummary = payload.trackingEvents
      .slice(0, 4)
      .map(
        (e) =>
          `${new Date(e.recordedAtMs).toISOString().slice(0, 16)}Z ${e.checkpointLabel}${
            typeof e.temperatureC === 'number' ? ` (${e.temperatureC.toFixed(1)}°C)` : ''
          }`
      )
      .join('  |  ');
    const evLines = doc.splitTextToSize(safePdfText(eventsSummary), contentWidth - 8);
    const evBoxH = 8 + evLines.length * 3.5;
    if (y + evBoxH < bottomLimit - 34) {
      doc.setFillColor(...COLORS.white);
      doc.setDrawColor(...COLORS.border);
      doc.rect(margin, y, contentWidth, evBoxH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...COLORS.forest);
      doc.text('LOGGED TRANSIT CHECKPOINTS', margin + 4, y + 4.5);
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(...COLORS.slate);
      doc.text(evLines, margin + 4, y + 8.3);
      y += evBoxH + 3.5;
    }
  }

  // Customs Remarks + Legal Declaration + Signatures
  const declarationText = isDeclaration
    ? 'The exporter hereby declares that the commodity descriptions, HS tariff codes, net/gross weights, origin hubs, and declared shipment valuation stated above are true, accurate, and complete for international export customs clearance.'
    : 'Carrier acknowledges receipt of the agricultural goods described above in apparent good order and condition (unless otherwise noted) for transport to the named consignee against Agric on Pi delivery verification.';

  const remarksLines = doc.splitTextToSize(safePdfText(payload.customsRemarks || '-'), contentWidth - 8);
  const declLines = doc.splitTextToSize(safePdfText(declarationText), contentWidth - 8);
  const footerBoxH = 12 + remarksLines.length * 3.6 + 4 + declLines.length * 3.5 + 24;

  if (y + footerBoxH > bottomLimit) {
    doc.addPage();
    y = margin;
    drawContinuationHeader();
  }

  doc.setFillColor(...COLORS.surface);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.rect(margin, y, contentWidth, footerBoxH, 'FD');

  let fy = y + 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.7);
  doc.setTextColor(...COLORS.forest);
  doc.text('CUSTOMS, PHYTOSANITARY & HANDLING REMARKS', margin + 4, fy);
  fy += 4.3;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...COLORS.ink);
  doc.text(remarksLines, margin + 4, fy);
  fy += remarksLines.length * 3.6 + 3.5;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLORS.slate);
  doc.text(declLines, margin + 4, fy);

  const sigY = y + footerBoxH - 9.5;
  const sigW = (contentWidth - 22) / 2;
  doc.setDrawColor(...COLORS.ink);
  doc.setLineWidth(0.3);
  doc.line(margin + 4, sigY, margin + 4 + sigW, sigY);
  doc.line(margin + 18 + sigW, sigY, margin + 18 + sigW * 2, sigY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.slate);
  doc.text('Authorized Shipper / Exporter Signature & Stamp', margin + 4, sigY + 4);
  doc.text(
    isDeclaration
      ? 'Customs Inspecting Officer Signature, Stamp & Date'
      : 'Carrier / Consignee Receiving Officer & Date',
    margin + 18 + sigW,
    sigY + 4
  );
}

export function exportWaybillAndDeclarationPdf(payload: ShipmentPdfPayload): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  doc.setProperties({
    title: safePdfText(`Agric on Pi Waybill & Export Declaration - ${payload.refIdentifier}`),
    subject: 'Shipment Waybill / Bill of Lading and International Export Customs Declaration',
    author: 'Agric on Pi Wholesale Exchange',
    creator: 'Agric on Pi Wholesale Exchange',
  });

  // Page 1+: Shipment Waybill / Bill of Lading
  renderDocumentSection(doc, 'bill_of_lading', payload);

  // Page 2+: Export Customs Declaration
  doc.addPage();
  renderDocumentSection(doc, 'export_declaration', payload);

  // Page numbers & subtle footer across every rendered page
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.2);
    doc.line(12, pageHeight - 10.5, pageWidth - 12, pageHeight - 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      safePdfText(
        `Agric on Pi Wholesale Exchange · Ref ${payload.refIdentifier} · Issued ${payload.issueDate}`
      ),
      12,
      pageHeight - 6.5
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 12, pageHeight - 6.5, {
      align: 'right',
    });
  }

  const filename = `WAYBILL-DECLARATION-${payload.refIdentifier}.pdf`;
  doc.save(filename);
  return filename;
}
