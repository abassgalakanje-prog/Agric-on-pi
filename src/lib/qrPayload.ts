import {
  decodeGhanaPostRegion,
  isValidPostalOrDigitalCode,
  normalizeGhanaPostGps,
  normalizeWhat3Words,
  parseCoordinatesInput,
  PLUS_CODE_REGEX,
  W3W_REGEX,
} from './locators';
import { PartnerType, Producer, WholesaleOrder } from '../types';

export interface ParsedOrderQr {
  raw: string;
  orderId?: string;
  orderNumber?: string;
  releaseCode?: string;
  distributorName?: string;
  cropName?: string;
  quantityKg?: number;
  deliveryRegion?: string;
  deliveryGhanaPostGps?: string;
  summary: string;
}

export interface ParsedQrLocator {
  raw: string;
  partnerId?: string;
  matchedPartner?: Producer;
  businessName?: string;
  partnerType?: PartnerType;
  ghanaPostGps?: string;
  plusCode?: string;
  what3words?: string;
  landmark?: string;
  region?: string;
  latitude?: number;
  longitude?: number;
  summary: string;
}

const EMBEDDED_GHANA_POST_REGEX = /\b([A-Z]{2})[-\s]?(\d{3,4})[-\s]?(\d{4})\b/i;

function safeNumber(val: unknown, min: number, max: number): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max) {
    return Number(val.toFixed(6));
  }
  if (typeof val === 'string' && val.trim()) {
    const n = Number(val.trim());
    if (Number.isFinite(n) && n >= min && n <= max) {
      return Number(n.toFixed(6));
    }
  }
  return undefined;
}

function findPartnerById(id: string | undefined, partners: Producer[]): Producer | undefined {
  if (!id) return undefined;
  const clean = id.trim().toLowerCase();
  if (!clean) return undefined;
  return partners.find((p) => p.id.toLowerCase() === clean);
}

function parsePartnerType(val: unknown): PartnerType | undefined {
  if (val === 'farmer' || val === 'distributor' || val === 'buyer') return val;
  if (val === 'trader' || val === 'consumer') return 'buyer';
  return undefined;
}

export function buildPartnerQrPayload(partner: Producer): string {
  const payload: Record<string, unknown> = {
    v: 1,
    partnerId: partner.id,
    businessName: partner.businessName,
    partnerType: partner.partnerType,
    region: partner.region,
  };
  if (partner.ghanaPostGps) payload.ghanaPostGps = partner.ghanaPostGps;
  if (partner.plusCode) payload.plusCode = partner.plusCode;
  if (partner.what3words) payload.what3words = partner.what3words;
  if (partner.landmark) payload.landmark = partner.landmark;
  if (typeof partner.latitude === 'number') payload.latitude = partner.latitude;
  if (typeof partner.longitude === 'number') payload.longitude = partner.longitude;
  return JSON.stringify(payload);
}

export function parseQrCodePayload(
  rawInput: string,
  partners: Producer[] = []
): ParsedQrLocator | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  let partnerId: string | undefined;
  let businessName: string | undefined;
  let partnerType: PartnerType | undefined;
  let ghanaPostGps: string | undefined;
  let plusCode: string | undefined;
  let what3words: string | undefined;
  let landmark: string | undefined;
  let region: string | undefined;
  let latitude: number | undefined;
  let longitude: number | undefined;

  // 1. JSON payload (Agric on Pi Partner / GhanaPostGPS QR)
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const obj = JSON.parse(raw) as Record<string, unknown>;
      if (typeof obj.partnerId === 'string') partnerId = obj.partnerId.trim();
      else if (typeof obj.id === 'string') partnerId = obj.id.trim();

      if (typeof obj.businessName === 'string') businessName = obj.businessName.trim();
      else if (typeof obj.name === 'string') businessName = obj.name.trim();

      partnerType = parsePartnerType(obj.partnerType ?? obj.role);

      const gpCandidate =
        typeof obj.postalCode === 'string'
          ? obj.postalCode
          : typeof obj.zip === 'string'
          ? obj.zip
          : typeof obj.postal === 'string'
          ? obj.postal
          : typeof obj.ghanaPostGps === 'string'
          ? obj.ghanaPostGps
          : typeof obj.digitalAddress === 'string'
          ? obj.digitalAddress
          : typeof obj.gp === 'string'
          ? obj.gp
          : typeof obj.gps === 'string'
          ? obj.gps
          : undefined;
      if (gpCandidate) {
        const normalized = normalizeGhanaPostGps(gpCandidate).slice(0, 20);
        if (normalized && isValidPostalOrDigitalCode(normalized)) {
          ghanaPostGps = normalized;
        }
      }

      if (typeof obj.plusCode === 'string' && obj.plusCode.trim()) {
        plusCode = obj.plusCode.trim().toUpperCase();
      }
      if (typeof obj.what3words === 'string' && obj.what3words.trim()) {
        what3words = normalizeWhat3Words(obj.what3words);
      }
      if (typeof obj.landmark === 'string' && obj.landmark.trim()) {
        landmark = obj.landmark.trim();
      }
      if (typeof obj.region === 'string' && obj.region.trim()) {
        region = obj.region.trim();
      }
      latitude = safeNumber(obj.latitude ?? obj.lat, -90, 90);
      longitude = safeNumber(obj.longitude ?? obj.lng ?? obj.lon, -180, 180);
    } catch {
      // Fall through to URI/text parsing
    }
  }

  // 2. URI / URL payloads (agripi://partner/..., https://...?partnerId=...&postal=..., geo:lat,lng)
  if (!ghanaPostGps && !partnerId) {
    if (/^geo:/i.test(raw)) {
      const coords = parseCoordinatesInput(raw.replace(/^geo:/i, '').split(/[?;]/)[0]);
      if (coords) {
        latitude = coords.latitude;
        longitude = coords.longitude;
      }
    } else if (/^(agripi|https?):\/\//i.test(raw)) {
      try {
        const parsedUrl = new URL(raw.replace(/^agripi:\/\//i, 'https://agripi.local/'));
        const pathParts = parsedUrl.pathname.split('/').filter(Boolean);
        if (pathParts[0]?.toLowerCase() === 'partner' && pathParts[1]) {
          partnerId = decodeURIComponent(pathParts[1]);
        }
        const gpParam =
          parsedUrl.searchParams.get('postal') ||
          parsedUrl.searchParams.get('postalCode') ||
          parsedUrl.searchParams.get('zip') ||
          parsedUrl.searchParams.get('digitalAddress') ||
          parsedUrl.searchParams.get('gp') ||
          parsedUrl.searchParams.get('ghanaPostGps') ||
          parsedUrl.searchParams.get('address');
        if (gpParam) {
          const normalizedParam = normalizeGhanaPostGps(gpParam).slice(0, 20);
          if (normalizedParam && isValidPostalOrDigitalCode(normalizedParam)) {
            ghanaPostGps = normalizedParam;
          }
        }
        const idParam =
          parsedUrl.searchParams.get('partnerId') || parsedUrl.searchParams.get('partner');
        if (idParam) partnerId = idParam;
        const plusParam = parsedUrl.searchParams.get('plusCode');
        if (plusParam) plusCode = plusParam.trim().toUpperCase();
        const w3wParam = parsedUrl.searchParams.get('w3w') || parsedUrl.searchParams.get('what3words');
        if (w3wParam) what3words = normalizeWhat3Words(w3wParam);
        const landmarkParam = parsedUrl.searchParams.get('landmark');
        if (landmarkParam) landmark = landmarkParam.trim();
        const regionParam = parsedUrl.searchParams.get('region');
        if (regionParam) region = regionParam.trim();
        const qParam = parsedUrl.searchParams.get('query') || parsedUrl.searchParams.get('q');
        if (qParam) {
          const coords = parseCoordinatesInput(qParam);
          if (coords) {
            latitude = coords.latitude;
            longitude = coords.longitude;
          }
        }
        const latParam = parsedUrl.searchParams.get('lat');
        const lngParam = parsedUrl.searchParams.get('lng');
        if (latParam && lngParam) {
          latitude = safeNumber(latParam, -90, 90);
          longitude = safeNumber(lngParam, -180, 180);
        }
      } catch {
        // Ignore invalid URL and continue text extraction
      }
    }
  }

  // 3. Labeled or direct Partner ID (e.g. "PARTNER:prod-ejura-maize" or exact partner ID)
  if (!partnerId) {
    const labeled = raw.match(/^(?:partner(?:\s*id)?\s*[:#]\s*)([a-zA-Z0-9_-]{3,80})$/i);
    if (labeled) {
      partnerId = labeled[1];
    } else if (/^[a-zA-Z0-9_-]{4,80}$/.test(raw)) {
      const exactMatch = findPartnerById(raw, partners);
      if (exactMatch || /^(prod|partner)-/i.test(raw)) {
        partnerId = exactMatch ? exactMatch.id : raw;
      }
    }
  }

  // 4. Plain text extraction for GhanaPostGPS, Plus Code, what3words, or lat, lng
  if (!ghanaPostGps) {
    const gpMatch = raw.match(EMBEDDED_GHANA_POST_REGEX);
    if (gpMatch) {
      ghanaPostGps = `${gpMatch[1].toUpperCase()}-${gpMatch[2]}-${gpMatch[3]}`;
    }
  }
  if (!plusCode) {
    const tokens = raw.split(/[\s,;]+/);
    const foundPlus = tokens.find((tok) => PLUS_CODE_REGEX.test(tok));
    if (foundPlus) plusCode = foundPlus.toUpperCase();
  }
  if (!what3words) {
    const tokens = raw.split(/[\s,;]+/);
    const foundW3w = tokens.find((tok) => W3W_REGEX.test(tok));
    if (foundW3w) what3words = normalizeWhat3Words(foundW3w);
  }
  if (latitude === undefined && longitude === undefined) {
    const coords = parseCoordinatesInput(raw);
    if (coords) {
      latitude = coords.latitude;
      longitude = coords.longitude;
    }
  }

  // 5. Enrich from registered partner directory when partnerId matches
  const matchedPartner = findPartnerById(partnerId, partners);
  if (matchedPartner) {
    partnerId = matchedPartner.id;
    businessName = businessName || matchedPartner.businessName;
    partnerType = partnerType || matchedPartner.partnerType;
    region = region || matchedPartner.region;
    ghanaPostGps = ghanaPostGps || matchedPartner.ghanaPostGps;
    plusCode = plusCode || matchedPartner.plusCode;
    what3words = what3words || matchedPartner.what3words;
    landmark = landmark || matchedPartner.landmark;
    if (latitude === undefined && typeof matchedPartner.latitude === 'number') {
      latitude = matchedPartner.latitude;
    }
    if (longitude === undefined && typeof matchedPartner.longitude === 'number') {
      longitude = matchedPartner.longitude;
    }
  }

  // 6. Infer region from GhanaPostGPS prefix if still missing
  if (!region && ghanaPostGps) {
    region = decodeGhanaPostRegion(ghanaPostGps)?.region;
  }

  const hasRecognizedLocator = Boolean(
    partnerId ||
      ghanaPostGps ||
      plusCode ||
      what3words ||
      (latitude !== undefined && longitude !== undefined)
  );
  if (!hasRecognizedLocator) {
    return null;
  }

  const summaryParts = [
    businessName || (partnerId ? `Partner ${partnerId}` : ''),
    ghanaPostGps,
    plusCode,
    region,
  ].filter(Boolean);

  return {
    raw,
    partnerId,
    matchedPartner,
    businessName,
    partnerType,
    ghanaPostGps,
    plusCode,
    what3words,
    landmark,
    region,
    latitude,
    longitude,
    summary: summaryParts.join(' · ') || 'Scanned locator',
  };
}

const ORDER_ID_REGEX = /\b(ord-[a-zA-Z0-9_-]{4,80})\b/i;
const ORDER_NUMBER_REGEX = /\b(AG-\d{3,8}-\d{2,6})\b/i;

export function buildOrderQrPayload(order: WholesaleOrder): string {
  const payload: Record<string, unknown> = {
    v: 1,
    type: 'agripi_order',
    orderId: order.id,
    orderNumber: order.orderNumber,
    distributorName: order.distributorName,
    cropName: order.cropName,
    quantityKg: order.quantityKg,
    deliveryRegion: order.deliveryRegion,
  };
  if (order.escrowReleaseCode) {
    payload.releaseCode = order.escrowReleaseCode;
  }
  if (order.deliveryGhanaPostGps) {
    payload.deliveryGhanaPostGps = order.deliveryGhanaPostGps;
  }
  return JSON.stringify(payload);
}

export function parseOrderQrPayload(rawInput: string): ParsedOrderQr | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  let orderId: string | undefined;
  let orderNumber: string | undefined;
  let releaseCode: string | undefined;
  let distributorName: string | undefined;
  let cropName: string | undefined;
  let quantityKg: number | undefined;
  let deliveryRegion: string | undefined;
  let deliveryGhanaPostGps: string | undefined;

  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const obj = JSON.parse(raw) as Record<string, unknown>;
      if (typeof obj.orderId === 'string' && obj.orderId.trim()) {
        orderId = obj.orderId.trim();
      }
      if (typeof obj.orderNumber === 'string' && obj.orderNumber.trim()) {
        orderNumber = obj.orderNumber.trim().toUpperCase();
      }
      const codeCandidate =
        typeof obj.releaseCode === 'string'
          ? obj.releaseCode
          : typeof obj.escrowReleaseCode === 'string'
          ? obj.escrowReleaseCode
          : typeof obj.code === 'string'
          ? obj.code
          : undefined;
      if (codeCandidate && codeCandidate.trim()) {
        releaseCode = codeCandidate.trim().toUpperCase().slice(0, 16);
      }
      if (typeof obj.distributorName === 'string' && obj.distributorName.trim()) {
        distributorName = obj.distributorName.trim();
      }
      if (typeof obj.cropName === 'string' && obj.cropName.trim()) {
        cropName = obj.cropName.trim();
      }
      if (typeof obj.quantityKg === 'number' && Number.isFinite(obj.quantityKg)) {
        quantityKg = obj.quantityKg;
      }
      if (typeof obj.deliveryRegion === 'string' && obj.deliveryRegion.trim()) {
        deliveryRegion = obj.deliveryRegion.trim();
      }
      const dropCodeCandidate =
        typeof obj.deliveryPostalCode === 'string'
          ? obj.deliveryPostalCode
          : typeof obj.deliveryGhanaPostGps === 'string'
          ? obj.deliveryGhanaPostGps
          : typeof obj.postalCode === 'string'
          ? obj.postalCode
          : undefined;
      if (dropCodeCandidate && dropCodeCandidate.trim()) {
        deliveryGhanaPostGps = normalizeGhanaPostGps(dropCodeCandidate).slice(0, 20);
      }
    } catch {
      // Fall through to URI/text matching
    }
  }

  if (!orderId && !orderNumber && /^(agripi|https?):\/\//i.test(raw)) {
    try {
      const parsedUrl = new URL(raw.replace(/^agripi:\/\//i, 'https://agripi.local/'));
      const parts = parsedUrl.pathname.split('/').filter(Boolean);
      if (parts[0]?.toLowerCase() === 'order' && parts[1]) {
        orderId = decodeURIComponent(parts[1]);
      }
      const idParam = parsedUrl.searchParams.get('orderId') || parsedUrl.searchParams.get('id');
      if (idParam) orderId = idParam.trim();
      const numParam =
        parsedUrl.searchParams.get('orderNumber') || parsedUrl.searchParams.get('order');
      if (numParam) orderNumber = numParam.trim().toUpperCase();
      const codeParam =
        parsedUrl.searchParams.get('releaseCode') || parsedUrl.searchParams.get('code');
      if (codeParam) releaseCode = codeParam.trim().toUpperCase().slice(0, 16);
    } catch {
      // Ignore malformed URL
    }
  }

  if (!orderId) {
    const idMatch = raw.match(ORDER_ID_REGEX);
    if (idMatch) orderId = idMatch[1];
  }

  if (!orderNumber) {
    const numMatch = raw.match(ORDER_NUMBER_REGEX);
    if (numMatch) orderNumber = numMatch[1].toUpperCase();
  }

  if (!releaseCode && (orderId || orderNumber)) {
    const colonOrSpaceCode = raw.match(/(?:code\s*[:=]\s*|\s+|:)([A-Z0-9]{4,12})\b/i);
    if (colonOrSpaceCode && colonOrSpaceCode[1] !== orderNumber) {
      const candidate = colonOrSpaceCode[1].toUpperCase();
      if (!candidate.startsWith('ORD') && !candidate.startsWith('AG')) {
        releaseCode = candidate;
      }
    }
  }

  if (!orderId && !orderNumber) {
    return null;
  }

  const summaryParts = [
    orderNumber || orderId,
    cropName && quantityKg ? `${quantityKg.toLocaleString()} kg ${cropName}` : cropName,
    distributorName,
  ].filter(Boolean);

  return {
    raw,
    orderId,
    orderNumber,
    releaseCode,
    distributorName,
    cropName,
    quantityKg,
    deliveryRegion,
    deliveryGhanaPostGps,
    summary: summaryParts.join(' · ') || 'Scanned wholesale order',
  };
}
