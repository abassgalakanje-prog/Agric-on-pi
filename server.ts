import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import PiNetworkRaw from 'pi-backend';
import { fileURLToPath } from 'url';
import * as webpush from 'web-push';
import {
  createPiStore,
  type A2uDirection,
  type AlertDispatchChannel,
  type AlertDispatchStatus,
  type AlertTriggerType,
  type MediaAttachment,
  type MediaMimeType,
  type ServerAlertDispatch,
  type ServerAlertMarketLot,
  type ServerChatMessage,
  type ServerChatThread,
  type ServerDistributorReview,
  type ServerModerationAction,
  type ServerModerationReason,
  type ServerModerationReport,
  type ServerModerationStatus,
  type ServerModerationTargetType,
  type ServerNotificationPreferences,
  type ServerPiAlert,
  type ServerPiListing,
  type ServerPiOrder,
  type ServerPiProducer,
  type ServerPiProfile,
  type ServerPushSubscription,
  type ServerRfqQuote,
  type ServerSupportTicket,
  type ServerSupportTicketCategory,
  type ServerSupportTicketStatus,
  type ServerVerifiedPiPayment,
  type ServerShipmentTrackingEvent,
  type ShipmentTrackingEventType,
  type ShipmentTrackingStage,
  type TrackingActorRole,
  type SettledA2uPayout,
  type UploadPurpose,
  type VerifiedPiCaller,
} from './server/piStore.ts';

const PiNetwork =
  (PiNetworkRaw as unknown as { default?: typeof PiNetworkRaw }).default ?? PiNetworkRaw;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PI_API_BASE = 'https://api.minepi.com/v2';
const PI_APPSTUDIO_AUTH_URL =
  'https://backend.appstudio-u7cm9zhmha0ruwv8.piappengine.com/pi/auth/v1/login';
const TESTNET_LISTING_PREFIX = 'testnet-lot-';
const TESTNET_PARTNER_ID = 'partner-testnet-agripi';
const TESTNET_SELLER_UID = 'testnet-coop-seller';
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_UPLOAD_FILENAME_REGEX = /^upl_[a-f0-9]{16,32}\.(jpg|png|webp|pdf)$/;
const UPLOAD_URL_REGEX = /^\/api\/uploads\/upl_[a-f0-9]{16,32}\.(jpg|png|webp|pdf)$/;
const SIGNATURE_URL_REGEX = /^\/api\/uploads\/upl_[a-f0-9]{16,32}\.png$/;
const MAX_UPLOAD_RAW_BYTES = 4 * 1024 * 1024;
const CONTROL_CHAR_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const VALID_UPLOAD_PURPOSES = new Set<UploadPurpose>([
  'harvest_photo',
  'inspection_cert',
  'dispute_proof',
  'pod_photo',
  'pod_signature',
  'kyc_license',
]);

function detectBinaryMagicType(buf: Buffer): { mimeType: MediaMimeType; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mimeType: 'application/pdf', ext: 'pdf' };
  }
  return null;
}

function sanitizeDisplayFileName(raw: unknown, fallbackExt: string): string {
  const base = sanitizeText(raw, 120)
    .replace(/[/\\]+/g, '_')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .trim();
  if (!base) return `document.${fallbackExt}`;
  return base.slice(0, 120);
}

function sanitizeMediaAttachments(
  raw: unknown,
  maxLen: number,
  options?: { imagesOnly?: boolean }
): MediaAttachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: MediaAttachment[] = [];
  for (const item of raw.slice(0, maxLen)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const url = typeof rec.url === 'string' ? rec.url.trim() : '';
    const name = sanitizeText(rec.name, 120);
    const mimeType = typeof rec.mimeType === 'string' ? rec.mimeType.trim() : '';
    const sizeBytes = Number(rec.sizeBytes);
    const uploadedAtMs = Number(rec.uploadedAtMs);
    const allowedMime =
      mimeType === 'image/jpeg' ||
      mimeType === 'image/png' ||
      mimeType === 'image/webp' ||
      (!options?.imagesOnly && mimeType === 'application/pdf');
    if (
      !SAFE_ID_REGEX.test(id) ||
      !UPLOAD_URL_REGEX.test(url) ||
      url.length > 160 ||
      name.length < 1 ||
      !allowedMime ||
      !Number.isFinite(sizeBytes) ||
      sizeBytes <= 0 ||
      sizeBytes > 4_500_000 ||
      !Number.isFinite(uploadedAtMs) ||
      uploadedAtMs < 0
    ) {
      continue;
    }
    cleaned.push({
      id,
      url,
      name,
      mimeType: mimeType as MediaMimeType,
      sizeBytes: Math.round(sizeBytes),
      uploadedAtMs: Math.round(uploadedAtMs),
    });
  }
  return cleaned;
}

function sanitizeSignatureUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!SIGNATURE_URL_REGEX.test(trimmed) || trimmed.length > 160) return undefined;
  return trimmed;
}

function resolveFirebaseAppletConfig(): {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
} {
  let apiKey = (
    process.env.FIREBASE_WEB_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    ''
  ).trim();
  let projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  let firestoreDatabaseId = (process.env.FIREBASE_DATABASE_ID || '').trim();
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        apiKey?: unknown;
        projectId?: unknown;
        firestoreDatabaseId?: unknown;
      };
      if (!apiKey && typeof parsed?.apiKey === 'string' && parsed.apiKey.trim()) {
        apiKey = parsed.apiKey.trim();
      }
      if (!projectId && typeof parsed?.projectId === 'string' && parsed.projectId.trim()) {
        projectId = parsed.projectId.trim();
      }
      if (
        !firestoreDatabaseId &&
        typeof parsed?.firestoreDatabaseId === 'string' &&
        parsed.firestoreDatabaseId.trim()
      ) {
        firestoreDatabaseId = parsed.firestoreDatabaseId.trim();
      }
    }
  } catch {
    // Ignore unreadable or malformed Firebase config file
  }
  return { apiKey, projectId, firestoreDatabaseId };
}

const FIREBASE_APPLET_CONFIG = resolveFirebaseAppletConfig();
const FIREBASE_WEB_API_KEY = FIREBASE_APPLET_CONFIG.apiKey;

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_CHAR_REGEX, '').trim().slice(0, maxLen);
}

function sanitizeHttpUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const cleaned = sanitizeText(value, 2048);
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? parsed.toString()
      : '';
  } catch {
    return '';
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSupportEmail(): string {
  const configured = sanitizeText(process.env.SUPPORT_EMAIL, 120);
  if (configured && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured)) {
    return configured;
  }
  return 'support@agripi.exchange';
}

function renderComplianceHtmlPage(params: {
  title: string;
  subtitle: string;
  effectiveDate: string;
  activePath: '/terms' | '/privacy' | '/escrow-policy' | '/support';
  sections: { heading: string; paragraphs: string[] }[];
  extraBodyHtml?: string;
}): string {
  const supportEmail = escapeHtml(getSupportEmail());
  const navItems: { href: string; label: string }[] = [
    { href: '/', label: 'Open Agric on Pi App' },
    { href: '/terms', label: 'Terms of Service' },
    { href: '/privacy', label: 'Privacy Policy' },
    { href: '/escrow-policy', label: 'Escrow Policy' },
    { href: '/support', label: 'Support' },
  ];
  const navHtml = navItems
    .map((item) => {
      const isCurrent = item.href === params.activePath;
      return `<a href="${escapeHtml(item.href)}" class="${isCurrent ? 'nav-link active' : 'nav-link'}">${escapeHtml(item.label)}</a>`;
    })
    .join('');

  const sectionsHtml = params.sections
    .map(
      (sec) => `
      <section class="card">
        <h2>${escapeHtml(sec.heading)}</h2>
        ${sec.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n        ')}
      </section>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(params.title)} · Agric on Pi Wholesale Exchange</title>
  <meta name="description" content="${escapeHtml(params.subtitle)}" />
  <link rel="canonical" href="${escapeHtml(params.activePath)}" />
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #F6F6F3;
      color: #18221D;
      line-height: 1.6;
    }
    header {
      background: #FFFFFF;
      border-bottom: 1px solid #E2E5DF;
      padding: 16px 20px;
    }
    .wrap {
      max-width: 880px;
      margin: 0 auto;
    }
    .brand {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand-title {
      font-weight: 700;
      font-size: 16px;
      color: #1B4332;
      text-decoration: none;
    }
    nav {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .nav-link {
      font-size: 13px;
      font-weight: 500;
      color: #4A5A52;
      text-decoration: none;
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid transparent;
    }
    .nav-link:hover {
      border-color: #D4D8D0;
      color: #18221D;
      background: #F8F8F6;
    }
    .nav-link.active {
      background: #F0FDF4;
      color: #1B4332;
      border-color: #BBF7D0;
      font-weight: 600;
    }
    main {
      max-width: 880px;
      margin: 28px auto 56px;
      padding: 0 20px;
    }
    .hero {
      margin-bottom: 20px;
    }
    .eyebrow {
      font-size: 12px;
      font-weight: 600;
      color: #1B4332;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    h1 {
      margin: 6px 0 8px;
      font-size: 28px;
      line-height: 1.25;
      color: #18221D;
    }
    .subtitle {
      margin: 0;
      font-size: 15px;
      color: #4A5A52;
    }
    .card {
      background: #FFFFFF;
      border: 1px solid #E2E5DF;
      border-radius: 14px;
      padding: 20px 22px;
      margin-bottom: 14px;
    }
    h2 {
      margin: 0 0 8px;
      font-size: 16px;
      color: #18221D;
    }
    p {
      margin: 0 0 10px;
      font-size: 14px;
      color: #3F4E46;
    }
    p:last-child { margin-bottom: 0; }
    footer {
      border-top: 1px solid #E2E5DF;
      padding: 18px 20px 36px;
      font-size: 12px;
      color: #4A5A52;
    }
    .footer-inner {
      max-width: 880px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 10px;
    }
    a.email { color: #1B4332; font-weight: 600; }
    .form-grid { display: grid; gap: 12px; margin-top: 12px; }
    .form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    label.field-label { display: block; font-size: 12px; font-weight: 600; color: #3F4E46; margin-bottom: 4px; }
    input.field, select.field, textarea.field {
      width: 100%; padding: 9px 12px; font-size: 14px; font-family: inherit;
      border: 1px solid #D4D8D0; border-radius: 8px; background: #FFFFFF; color: #18221D;
    }
    button.submit-btn {
      padding: 10px 18px; font-size: 14px; font-weight: 600; border: none; border-radius: 8px;
      background: #1B4332; color: #FFFFFF; cursor: pointer;
    }
    button.submit-btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .status-box { font-size: 13px; padding: 10px 12px; border-radius: 8px; display: none; }
    .status-box.ok { display: block; background: #F0FDF4; border: 1px solid #BBF7D0; color: #166534; }
    .status-box.err { display: block; background: #FEF2F2; border: 1px solid #FECACA; color: #B91C1C; }
  </style>
</head>
<body>
  <header>
    <div class="wrap brand">
      <a href="/" class="brand-title">Agric on Pi Wholesale Exchange</a>
      <nav aria-label="Legal and compliance navigation">${navHtml}</nav>
    </div>
  </header>
  <main>
    <article>
      <div class="hero">
        <div class="eyebrow">Pi Network Ecosystem Compliance · Effective ${escapeHtml(params.effectiveDate)}</div>
        <h1>${escapeHtml(params.title)}</h1>
        <p class="subtitle">${escapeHtml(params.subtitle)}</p>
      </div>
      ${sectionsHtml}
      ${params.extraBodyHtml || ''}
    </article>
  </main>
  <footer>
    <div class="footer-inner">
      <span>Agric on Pi Wholesale Commodity &amp; Cold-Chain Logistics Exchange · <a class="email" href="/terms">Terms</a> · <a class="email" href="/privacy">Privacy</a> · <a class="email" href="/escrow-policy">Escrow Policy</a> · <a class="email" href="/support">Support</a></span>
      <span>Compliance Desk: <a class="email" href="mailto:${supportEmail}">${supportEmail}</a></span>
    </div>
  </footer>
</body>
</html>`;
}

const CHAT_SESSION_SECRET =
  process.env.CHAT_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const VALID_ROLES = new Set(['farmer', 'trader', 'distributor', 'consumer', 'buyer']);
const VALID_CONTEXT_TYPES = new Set(['direct', 'listing', 'order', 'partner']);

function signChatToken(uid: string, username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      username,
      exp: Date.now() + 1000 * 60 * 60 * 12,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', CHAT_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyChatToken(token: string): VerifiedPiCaller | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', CHAT_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (
      typeof parsed?.uid !== 'string' ||
      !SAFE_ID_REGEX.test(parsed.uid) ||
      typeof parsed?.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      uid: parsed.uid,
      username: typeof parsed.username === 'string' ? parsed.username.slice(0, 64) : '',
    };
  } catch {
    return null;
  }
}

const VALID_LISTING_CATEGORIES = new Set([
  'Grains & Cereals',
  'Fresh Produce',
  'Root & Tubers',
  'Cash Crops',
  'Finished Products',
  'Farm Inputs',
]);
const VALID_QUALITY_GRADES = new Set(['Grade A Export', 'Organic Certified', 'Standard Bulk']);
const VALID_IMAGE_KEYS = new Set([
  'maize',
  'tomatoes',
  'coffee',
  'cassava',
  'hero',
  'finished_flour',
  'finished_oils',
  'farm_seeds',
  'farm_equipment',
]);
const VALID_PARTNER_TYPES = new Set(['farmer', 'distributor', 'buyer']);

const PLACEHOLDER_VALUE_PATTERNS = [
  /^MY_/i,
  /^YOUR_/i,
  /^REPLACE_/i,
  /^CHANGEME/i,
  /^PLACEHOLDER/i,
  /^<.*>$/,
];

function isConfiguredEnvSecret(raw: string | undefined): string {
  const val = (raw || '').trim();
  if (!val) return '';
  if (PLACEHOLDER_VALUE_PATTERNS.some((re) => re.test(val))) {
    return '';
  }
  return val;
}

function resolvePiApiKey(): string {
  let val = isConfiguredEnvSecret(process.env.PI_API_KEY);
  if (!val) return '';
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  val = val.replace(/^(?:Key|Bearer)\s+/i, '').trim();
  return isConfiguredEnvSecret(val);
}

function resolveAppUrl(): string {
  const raw = isConfiguredEnvSecret(process.env.APP_URL);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed APP_URL
  }
  return '';
}

function resolvePiValidationKeyInfo(): {
  key: string;
  source: 'env' | 'file' | 'missing';
} {
  const candidateFiles = [
    path.resolve(__dirname, 'public', 'validation-key.txt'),
    path.resolve(__dirname, 'dist', 'validation-key.txt'),
    path.resolve(__dirname, 'validation-key.txt'),
  ];
  for (const filePath of candidateFiles) {
    if (fs.existsSync(filePath)) {
      try {
        const rawContent = fs.readFileSync(filePath, 'utf8');
        const cleaned = rawContent
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0 && !line.startsWith('#'))
          .join('\n')
          .trim();
        if (cleaned && !PLACEHOLDER_VALUE_PATTERNS.some((re) => re.test(cleaned))) {
          return { key: cleaned, source: 'file' };
        }
      } catch {
        // Ignore unreadable file and continue checking fallbacks
      }
    }
  }
  const envKey = isConfiguredEnvSecret(process.env.PI_VALIDATION_KEY);
  if (envKey) {
    return { key: envKey, source: 'env' };
  }
  return { key: '', source: 'missing' };
}

function resolvePiValidationKey(): string {
  return resolvePiValidationKeyInfo().key;
}

function resolvePiWalletSeed(): string {
  return isConfiguredEnvSecret(process.env.PI_WALLET_PRIVATE_SEED);
}

function isValidPiWalletSeedFormat(seed: string): boolean {
  return /^S[A-Z2-7]{55}$/.test(seed);
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function isValidStellarSecretChecksum(seed: string): boolean {
  if (!isValidPiWalletSeedFormat(seed)) return false;
  const bytes = new Uint8Array(35);
  let buffer = 0;
  let bits = 0;
  let outIndex = 0;

  for (let i = 0; i < seed.length; i += 1) {
    const val = BASE32_ALPHABET.indexOf(seed[i]);
    if (val < 0) return false;
    buffer = (buffer << 5) | val;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[outIndex] = (buffer >>> bits) & 0xff;
      outIndex += 1;
    }
  }

  if (outIndex !== 35 || bytes[0] !== 18 << 3) {
    return false;
  }

  let crc = 0x0000;
  for (let i = 0; i < 33; i += 1) {
    crc ^= (bytes[i] << 8) & 0xffff;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }

  const expectedLo = crc & 0xff;
  const expectedHi = (crc >>> 8) & 0xff;
  return bytes[33] === expectedLo && bytes[34] === expectedHi;
}

function resolvePiAppValidationInfo(): {
  configured: boolean;
  byteLength: number;
  formatValid: boolean;
  path: string;
} {
  const candidateFiles = [
    path.resolve(__dirname, 'public', 'pi-app-validation.txt'),
    path.resolve(__dirname, 'dist', 'pi-app-validation.txt'),
  ];
  for (const filePath of candidateFiles) {
    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const byteLength = Buffer.byteLength(raw, 'utf8');
        const formatValid = /^[A-Za-z0-9_-]{8,256}$/.test(raw);
        return {
          configured: byteLength > 0,
          byteLength,
          formatValid,
          path: '/pi-app-validation.txt',
        };
      } catch {
        // Continue checking fallback candidate
      }
    }
  }
  return {
    configured: false,
    byteLength: 0,
    formatValid: false,
    path: '/pi-app-validation.txt',
  };
}

function getPiNetworkStatus() {
  const piSandbox = false;
  const serverKeyConfigured = Boolean(resolvePiApiKey());
  const walletSeed = resolvePiWalletSeed();
  const a2uWalletConfigured = Boolean(
    serverKeyConfigured && walletSeed && isValidStellarSecretChecksum(walletSeed)
  );
  const appStudioValidation = resolvePiAppValidationInfo();
  const dataDirExplicit = Boolean((process.env.PI_DATA_DIR || '').trim());
  return {
    network: 'Pi Mainnet',
    sandbox: piSandbox,
    sdkVersion: '2.0',
    piApiBase: PI_API_BASE,
    appStudioAuthConfigured: true,
    serverKeyConfigured,
    a2uWalletConfigured,
    validationKeyConfigured: Boolean(resolvePiValidationKey()),
    appStudioValidationConfigured: appStudioValidation.configured && appStudioValidation.formatValid,
    dataDirExplicit,
  };
}

function buildAdminPiReadiness() {
  const baseStatus = getPiNetworkStatus();
  const validationInfo = resolvePiValidationKeyInfo();
  const appStudioValidation = resolvePiAppValidationInfo();
  const walletSeed = resolvePiWalletSeed();
  const appUrl = resolveAppUrl();

  return {
    ...baseStatus,
    piSandboxExplicit: true,
    piSandboxEnvValue: 'false' as const,
    nodeEnv: process.env.NODE_ENV || 'development',
    appUrlConfigured: Boolean(appUrl),
    appUrl,
    validationKeySource: validationInfo.source,
    validationKeyLength: validationInfo.key.length,
    validationKeyPath: '/validation-key.txt',
    appStudioValidationLength: appStudioValidation.byteLength,
    appStudioValidationFormatValid: appStudioValidation.formatValid,
    appStudioValidationPath: appStudioValidation.path,
    a2uSeedPresent: Boolean(walletSeed),
    a2uSeedFormatValid: Boolean(walletSeed && isValidPiWalletSeedFormat(walletSeed)),
    a2uSeedChecksumValid: Boolean(walletSeed && isValidStellarSecretChecksum(walletSeed)),
  };
}

async function createServer() {
  const piStore = createPiStore();
  const uploadsDir = path.resolve(piStore.dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self)');
    if (process.env.NODE_ENV === 'production' && !['/support', '/help', '/support-desk'].includes(req.path)) {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self' https://sdk.minepi.com https://apis.google.com https://maps.googleapis.com https://maps.gstatic.com",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' data: https://fonts.gstatic.com",
          "img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com https://*.googleapis.com https://*.ggpht.com https://*.googleusercontent.com",
          "media-src 'self' blob:",
          "connect-src 'self' https://socialchain.app https://api.minepi.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebase.googleapis.com https://firebaseinstallations.googleapis.com https://apis.google.com https://www.googleapis.com https://accounts.google.com https://maps.googleapis.com https://maps.gstatic.com",
          "frame-src 'self' https://*.minepi.com https://*.pinet.com https://*.firebaseapp.com https://accounts.google.com https://apis.google.com",
          "worker-src 'self' blob:",
          "frame-ancestors 'self' https://*.pinet.com https://*.minepi.com",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
      );
    }
    next();
  });
  app.use((req, res, next) => {
    if (req.path === '/api/uploads' && req.method === 'POST') {
      next();
      return;
    }
    express.json({ limit: '64kb' })(req, res, next);
  });

  // Pi Developer Portal domain verification endpoints (must respond before SPA fallback)
  const serveValidationKey = (_req: express.Request, res: express.Response) => {
    const validationKey = resolvePiValidationKey();
    if (!validationKey) {
      res.setHeader('Cache-Control', 'no-store');
      res
        .status(404)
        .type('text/plain; charset=utf-8')
        .send('PI_VALIDATION_KEY is not configured yet.');
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).type('text/plain; charset=utf-8').send(validationKey);
  };
  app.get('/validation-key.txt', serveValidationKey);
  app.get('/.well-known/validation-key.txt', serveValidationKey);

  // Ecosystem deployment & reverse-proxy readiness healthcheck (never exposes secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'agripi-exchange',
      ...getPiNetworkStatus(),
    });
  });

  // Pi Network environment readiness check (supports Pi Sandbox & Pi Mainnet; never exposes secrets)
  app.get('/api/pi/config', (_req, res) => {
    res.json(getPiNetworkStatus());
  });

  app.get('/api/support-config', (_req, res) => {
    res.json({
      supportEmail: getSupportEmail(),
      legalRoutes: {
        terms: '/terms',
        privacy: '/privacy',
        escrowPolicy: '/escrow-policy',
        support: '/support',
      },
    });
  });

  // Google Maps JavaScript API browser key config (never hardcodes keys)
  app.get('/api/maps/config', (_req, res) => {
    const rawKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    const apiKey = rawKey && rawKey !== 'MY_GOOGLE_MAPS_API_KEY' ? rawKey : '';
    res.json({ apiKey });
  });

  // Fallback server-side verification against official Pi Platform /v2/me (used ONLY when App Studio returns 404).
  const verifyPiAccessTokenWithPlatform = async (
    accessToken: string
  ): Promise<
    | { ok: true; uid: string; username: string }
    | { ok: false; status: number; error: string }
  > => {
    if (!accessToken || /[\r\n\s]/.test(accessToken)) {
      return { ok: false, status: 400, error: 'Invalid Pi access token.' };
    }
    try {
      const response = await fetch(`${PI_API_BASE}/me`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(3500),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        uid?: unknown;
        username?: unknown;
        error?: unknown;
        message?: unknown;
      };
      const rawUid = typeof payload?.uid === 'string' ? payload.uid.trim() : '';
      if (!response.ok || !rawUid || !SAFE_ID_REGEX.test(rawUid)) {
        const msg =
          typeof payload?.error === 'string' && payload.error.trim()
            ? payload.error.trim()
            : typeof payload?.message === 'string' && payload.message.trim()
              ? payload.message.trim()
              : 'Invalid Pi access token.';
        return {
          ok: false,
          status: response.ok ? 401 : response.status || 401,
          error: msg,
        };
      }
      const username = sanitizeText(
        typeof payload?.username === 'string' ? payload.username : '',
        64
      );
      return {
        ok: true,
        uid: rawUid,
        username,
      };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: err instanceof Error ? err.message : 'Unable to reach Pi Platform API.',
      };
    }
  };

  // Exchange Pi Network accessToken returned by Pi.authenticate() via App Studio backend first.
  const exchangePiAccessTokenWithAppStudio = async (
    accessToken: string,
    options?: { sandboxHint?: boolean }
  ): Promise<
    | {
        ok: true;
        uid: string;
        username: string;
        sessionToken?: string;
        verifiedVia: 'appstudio' | 'pi_platform';
      }
    | {
        ok: false;
        status: number;
        error: string;
        code?: string;
        upstreamStatus?: number;
      }
  > => {
    try {
      let response: Response;
      try {
        response = await fetch(PI_APPSTUDIO_AUTH_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ accessToken }),
          signal: AbortSignal.timeout(2500),
        });
      } catch (appStudioErr) {
        // If App Studio auth times out or is transiently unreachable, verify directly via official Pi Platform /v2/me
        console.warn('[pi-auth] App Studio token exchange timed out/failed; trying Pi Platform /v2/me', {
          sandboxHint: Boolean(options?.sandboxHint),
          message: appStudioErr instanceof Error ? appStudioErr.message : 'fetch_failed',
        });
        const platformAuth = await verifyPiAccessTokenWithPlatform(accessToken);
        if (platformAuth.ok) {
          return {
            ok: true,
            uid: platformAuth.uid,
            username: platformAuth.username,
            verifiedVia: 'pi_platform',
          };
        }
        return {
          ok: false,
          status: platformAuth.status,
          upstreamStatus: platformAuth.status,
          code: platformAuth.status === 401 || platformAuth.status === 403 ? 'pi_invalid_token' : 'pi_appstudio_unreachable',
          error: platformAuth.error,
        };
      }
      const rawText = await response.text().catch(() => '');
      let payload: {
        sessionToken?: unknown;
        message?: unknown;
        error?: unknown;
        user?: { uid?: unknown; username?: unknown } | null;
      } = {};
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText);
          if (parsed && typeof parsed === 'object') {
            payload = parsed as typeof payload;
          }
        } catch {
          // Non-JSON upstream error body (e.g. nginx HTML 404 page)
        }
      }
      const rawUid = typeof payload?.user?.uid === 'string' ? payload.user.uid.trim() : '';
      if (!response.ok || !rawUid || !SAFE_ID_REGEX.test(rawUid)) {
        const upstreamMsg =
          typeof payload?.error === 'string'
            ? payload.error.trim()
            : typeof payload?.message === 'string'
              ? payload.message.trim()
              : '';
        const shouldFallbackToPlatform =
          response.status === 404 ||
          response.status >= 500 ||
          /resource not found/i.test(upstreamMsg);

        // Log non-secret diagnostic details for server troubleshooting (never log accessToken)
        console.warn('[pi-auth] App Studio token exchange failed', {
          upstreamStatus: response.status,
          sandboxHint: Boolean(options?.sandboxHint),
          message: upstreamMsg || rawText.slice(0, 120) || 'empty',
        });

        if (shouldFallbackToPlatform) {
          // App Studio returned 404/5xx. Verify cryptographically via Pi Platform API.
          const platformAuth = await verifyPiAccessTokenWithPlatform(accessToken);
          if (platformAuth.ok) {
            console.warn('[pi-auth] Verified Pi session via official Pi Platform fallback', {
              upstreamStatus: response.status,
              sandboxHint: Boolean(options?.sandboxHint),
            });
            return {
              ok: true,
              uid: platformAuth.uid,
              username: platformAuth.username,
              verifiedVia: 'pi_platform',
            };
          }
          // If Pi Platform itself rejected the token (401/403), return that rejection rather than masking it.
          if (platformAuth.status === 401 || platformAuth.status === 403) {
            return {
              ok: false,
              status: platformAuth.status,
              upstreamStatus: platformAuth.status,
              code: 'pi_invalid_token',
              error: platformAuth.error,
            };
          }
          const envHint = ' Open this live app URL inside Pi Browser on Pi Mainnet.';
          return {
            ok: false,
            status: response.status >= 500 ? 502 : 404,
            upstreamStatus: response.status,
            code: 'pi_appstudio_not_found',
            error: `Pi App Studio could not match your Pi session (${response.status}: ${
              upstreamMsg || 'Resource not found.'
            }). Confirm this app URL is verified with /pi-app-validation.txt in Pi App Studio and linked to the same Pi account/app.${envHint}`,
          };
        }

        const msg = upstreamMsg || 'Unable to verify Pi Network user token.';
        return {
          ok: false,
          status: response.ok ? 401 : response.status || 401,
          upstreamStatus: response.status,
          error: msg,
        };
      }
      const username = sanitizeText(
        typeof payload?.user?.username === 'string' ? payload.user.username : '',
        64
      );
      const sessionToken =
        typeof payload?.sessionToken === 'string' && payload.sessionToken.trim()
          ? payload.sessionToken.trim()
          : undefined;
      return {
        ok: true,
        uid: rawUid,
        username,
        ...(sessionToken ? { sessionToken } : {}),
        verifiedVia: 'appstudio',
      };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        code: 'pi_appstudio_unreachable',
        error: err instanceof Error ? err.message : 'Unable to reach Pi App Studio auth service.',
      };
    }
  };

  const extractBearerToken = (req: express.Request): string => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : '';
  };

  const hasAuthorizationHeader = (req: express.Request): boolean => {
    return typeof req.headers.authorization === 'string' && req.headers.authorization.trim().length > 0;
  };

  const verifyAndCreatePiSession = async (
    accessToken: string,
    sandboxHint: boolean
  ): Promise<
    | {
        ok: true;
        payload: {
          verified: true;
          verifiedVia: 'appstudio' | 'pi_platform';
          uid: string;
          username: string;
          user: { uid: string; username: string };
          chatToken: string;
          sessionToken?: string;
        };
      }
    | {
        ok: false;
        status: number;
        body: {
          error: string;
          step: string;
          code?: string;
          upstreamStatus?: number;
        };
      }
  > => {
    if (
      !accessToken ||
      accessToken.length < 10 ||
      accessToken.length > 4096 ||
      /[\r\n\s]/.test(accessToken)
    ) {
      return {
        ok: false,
        status: 400,
        body: { error: 'Invalid Pi access token.', step: 'request_validation' },
      };
    }

    const auth = await exchangePiAccessTokenWithAppStudio(accessToken, { sandboxHint });
    if (!auth.ok) {
      return {
        ok: false,
        status: auth.status,
        body: {
          error: auth.error,
          step: 'appstudio_exchange',
          ...(auth.code ? { code: auth.code } : {}),
          ...(typeof auth.upstreamStatus === 'number'
            ? { upstreamStatus: auth.upstreamStatus }
            : {}),
        },
      };
    }

    const now = Date.now();
    const chatToken = signChatToken(auth.uid, auth.username);
    piStore.savePiSessionToken(accessToken, auth.uid, auth.username, now + 1000 * 60 * 60 * 6);
    piStore.savePiSessionToken(chatToken, auth.uid, auth.username, now + 1000 * 60 * 60 * 12);
    if (auth.sessionToken && auth.sessionToken !== accessToken && auth.sessionToken !== chatToken) {
      piStore.savePiSessionToken(
        auth.sessionToken,
        auth.uid,
        auth.username,
        now + 1000 * 60 * 60 * 12
      );
    }

    return {
      ok: true,
      payload: {
        verified: true,
        verifiedVia: auth.verifiedVia,
        uid: auth.uid,
        username: auth.username,
        user: { uid: auth.uid, username: auth.username },
        chatToken,
        ...(auth.sessionToken ? { sessionToken: auth.sessionToken } : {}),
      },
    };
  };

  // Verify Pi Network accessToken returned by Pi.authenticate() (ignores any client-supplied uid/username)
  app.post('/api/pi/me', async (req, res) => {
    const bodyToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    const accessToken = bodyToken || extractBearerToken(req);
    const sandboxHint = false;
    const result = await verifyAndCreatePiSession(accessToken, sandboxHint);
    if (!result.ok) {
      res.status(result.status).json(result.body);
      return;
    }
    res.json(result.payload);
  });

  // Pi Network quickstart-compatible verify route (expects Authorization: Bearer <accessToken>)
  app.post('/api/verify', async (req, res) => {
    const accessToken = extractBearerToken(req);
    if (!accessToken) {
      res.status(401).json({ error: 'Unauthorized: Bearer Pi access token required.' });
      return;
    }
    const sandboxHint = false;
    const result = await verifyAndCreatePiSession(accessToken, sandboxHint);
    if (!result.ok) {
      res.status(result.status).json(result.body);
      return;
    }
    res.json(result.payload);
  });

  // Inspect live Pi Network payment status (Sandbox & Mainnet)
  app.get('/api/pi/payments/:paymentId', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required to inspect Pi payment status.' });
      return;
    }

    const paymentId = typeof req.params?.paymentId === 'string' ? req.params.paymentId.trim() : '';
    if (!SAFE_ID_REGEX.test(paymentId)) {
      res.status(400).json({ error: 'Invalid Pi paymentId format.' });
      return;
    }

    const piApiKey = resolvePiApiKey();
    if (!piApiKey) {
      res.status(503).json({
        error: 'Server PI_API_KEY is not configured.',
      });
      return;
    }

    try {
      const response = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Key ${piApiKey}`,
        },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        res.status(response.status).json({ error: payload?.message || 'Unable to fetch Pi payment.' });
        return;
      }
      if (!(await callerMatchesPiUid(caller, payload?.user_uid))) {
        res.status(403).json({ error: 'Forbidden: payment belongs to another Pi account.' });
        return;
      }
      res.json({ payment: payload });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach Pi Network API.',
      });
    }
  });

  const parsePiAmount = (raw: unknown): number | null => {
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string' && raw.trim() !== '') {
      const parsed = Number(raw.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
    return null;
  };

  const detectAuthoritativePiNetwork = (
    info: Record<string, unknown> | null | undefined
  ): 'sandbox' | 'mainnet' | null => {
    if (!info || typeof info !== 'object') return null;
    const rawNet = typeof info.network === 'string' ? info.network.trim().toLowerCase() : '';
    if (rawNet === 'pi testnet' || rawNet === 'testnet' || rawNet === 'pi sandbox' || rawNet === 'sandbox') {
      return 'sandbox';
    }
    if (rawNet === 'pi network' || rawNet === 'pi mainnet' || rawNet === 'mainnet') {
      return 'mainnet';
    }
    return null;
  };

  const isTestTaggedPaymentMeta = (info: Record<string, unknown> | null | undefined): boolean => {
    if (!info || typeof info !== 'object') return false;
    const meta =
      info.metadata && typeof info.metadata === 'object'
        ? (info.metadata as { testPayment?: unknown; listingId?: unknown })
        : null;
    return (
      meta?.testPayment === true ||
      (typeof meta?.listingId === 'string' && meta.listingId.startsWith(TESTNET_LISTING_PREFIX))
    );
  };

  const evaluatePiPaymentNetworkAllowance = (
    info: Record<string, unknown> | null | undefined,
    _serverSandbox: boolean
  ): { allowed: boolean; authNetwork: 'sandbox' | 'mainnet' | null; metaSandbox: boolean | null; isTestTagged: boolean } => {
    const authNetwork = detectAuthoritativePiNetwork(info);
    const meta =
      info && typeof info === 'object' && info.metadata && typeof info.metadata === 'object'
        ? (info.metadata as { sandbox?: unknown })
        : null;
    const metaSandbox = typeof meta?.sandbox === 'boolean' ? meta.sandbox : null;
    const isTestTagged = isTestTaggedPaymentMeta(info);

    // Strictly Pi Mainnet: reject all Sandbox/Testnet or test-tagged payments.
    if (authNetwork === 'sandbox') {
      return {
        allowed: false,
        authNetwork,
        metaSandbox,
        isTestTagged,
      };
    }
    if (authNetwork === 'mainnet') {
      return {
        allowed: !isTestTagged,
        authNetwork,
        metaSandbox,
        isTestTagged,
      };
    }
    // Fallback only if Pi API omitted `network`: reject explicit sandbox/test hints.
    const allowed = metaSandbox !== true && !isTestTagged;
    return { allowed, authNetwork, metaSandbox, isTestTagged };
  };

  // Shared idempotent Pi Network Server-Side Payment Approval handler
  const handlePiPaymentApprove = async (req: express.Request, res: express.Response) => {
    const startedAt = Date.now();
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      console.warn('[pi-approve] rejected', {
        step: 'caller_auth',
        status: 401,
        elapsedMs: Date.now() - startedAt,
        hasAuthHeader: hasAuthorizationHeader(req),
        hasXPiToken: typeof req.headers['x-pi-token'] === 'string' && req.headers['x-pi-token'].trim().length > 0,
      });
      res.status(401).json({
        error: 'Verified authentication required to approve Pi Network payments.',
        step: 'caller_auth',
      });
      return;
    }
    if (caller.authType !== 'pi' && !caller.piUid) {
      console.warn('[pi-approve] rejected', {
        step: 'pi_scope_gate',
        status: 403,
        elapsedMs: Date.now() - startedAt,
        callerAuthType: caller.authType,
      });
      res.status(403).json({
        error: 'Pi-only payment gate: verified Pi Network authentication is required for payment approval.',
        step: 'pi_scope_gate',
      });
      return;
    }

    const paymentId = typeof req.body?.paymentId === 'string' ? req.body.paymentId.trim() : '';
    const expectedOrderId =
      typeof req.body?.expectedOrderId === 'string' ? req.body.expectedOrderId.trim() : '';
    const expectedAmountPi =
      typeof req.body?.expectedAmountPi === 'number' && Number.isFinite(req.body.expectedAmountPi)
        ? req.body.expectedAmountPi
        : null;

    if (!SAFE_ID_REGEX.test(paymentId)) {
      console.warn('[pi-approve] rejected', { step: 'payment_id_validation', status: 400 });
      res.status(400).json({ error: 'Invalid Pi paymentId format.', step: 'payment_id_validation' });
      return;
    }
    if (expectedOrderId && !SAFE_ID_REGEX.test(expectedOrderId)) {
      console.warn('[pi-approve] rejected', { step: 'order_id_validation', status: 400 });
      res.status(400).json({ error: 'Invalid expectedOrderId format.', step: 'order_id_validation' });
      return;
    }

    const piApiKey = resolvePiApiKey();
    if (!piApiKey) {
      console.warn('[pi-approve] rejected', { step: 'missing_api_key', status: 503 });
      res.status(503).json({
        error: 'Server PI_API_KEY is not configured. Add PI_API_KEY in Secrets to approve live Pi Network payments.',
        step: 'missing_api_key',
      });
      return;
    }

    try {
      // Fail closed: always inspect payment ownership & details against Pi Network before approving
      const inspectRes = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: { Authorization: `Key ${piApiKey}` },
        signal: AbortSignal.timeout(4500),
      });
      const paymentInfo = await inspectRes.json().catch(() => ({}));
      if (!inspectRes.ok) {
        const upstreamMsg =
          typeof paymentInfo?.message === 'string' && paymentInfo.message.trim()
            ? paymentInfo.message.trim()
            : 'Unable to verify Pi payment details prior to approval.';
        console.warn('[pi-approve] rejected', {
          step: 'pi_inspect',
          status: inspectRes.status || 502,
          piApiStatus: inspectRes.status,
          message: upstreamMsg,
        });
        res.status(inspectRes.status || 502).json({
          error: upstreamMsg,
          step: 'pi_inspect',
          upstreamStatus: inspectRes.status,
        });
        return;
      }
      if (!(await callerMatchesPiUid(caller, paymentInfo?.user_uid))) {
        console.warn('[pi-approve] rejected', {
          step: 'ownership_mismatch',
          status: 403,
          callerAuthType: caller.authType,
        });
        res.status(403).json({
          error: 'Forbidden: payment belongs to another Pi account.',
          step: 'ownership_mismatch',
        });
        return;
      }
      if (paymentInfo?.direction === 'app_to_user') {
        console.warn('[pi-approve] rejected', { step: 'invalid_direction', status: 400 });
        res.status(400).json({
          error: 'Invalid Pi payment direction for checkout approval.',
          step: 'invalid_direction',
        });
        return;
      }
      if (paymentInfo?.status?.cancelled === true || paymentInfo?.status?.user_cancelled === true) {
        console.warn('[pi-approve] rejected', { step: 'already_cancelled', status: 409 });
        res.status(409).json({
          error: 'Pi payment has already been cancelled.',
          step: 'already_cancelled',
        });
        return;
      }

      const infoAmount = parsePiAmount(paymentInfo?.amount);
      if (
        expectedAmountPi !== null &&
        (infoAmount === null || Math.abs(infoAmount - expectedAmountPi) > 0.01)
      ) {
        console.warn('[pi-approve] rejected', {
          step: 'amount_mismatch',
          status: 400,
          expectedAmountPi,
          actualAmountType: typeof paymentInfo?.amount,
          actualAmountPi: infoAmount,
        });
        res.status(400).json({
          error: `Pi payment amount mismatch (expected ${expectedAmountPi}, got ${paymentInfo?.amount}).`,
          step: 'amount_mismatch',
        });
        return;
      }

      const metaOrderId =
        typeof paymentInfo?.metadata?.orderId === 'string'
          ? paymentInfo.metadata.orderId.trim()
          : '';
      if (expectedOrderId && metaOrderId !== expectedOrderId) {
        console.warn('[pi-approve] rejected', {
          step: 'order_id_metadata_mismatch',
          status: 400,
          hasOrderIdMeta: Boolean(metaOrderId),
        });
        res.status(400).json({
          error: 'Pi payment orderId metadata mismatch.',
          step: 'order_id_metadata_mismatch',
        });
        return;
      }

      const networkStatus = getPiNetworkStatus();
      const networkCheck = evaluatePiPaymentNetworkAllowance(paymentInfo, networkStatus.sandbox);
      if (!networkCheck.allowed) {
        console.warn('[pi-approve] rejected', {
          step: 'network_mismatch',
          status: 409,
          serverSandbox: networkStatus.sandbox,
          authNetwork: networkCheck.authNetwork,
          metaSandbox: networkCheck.metaSandbox,
          isTestTagged: networkCheck.isTestTagged,
        });
        res.status(409).json({
          error: `Pi payment network mismatch: expected ${networkStatus.network}.`,
          step: 'network_mismatch',
        });
        return;
      }

      // Idempotent guard: Pi SDK retries approval callbacks every ~10 seconds
      if (paymentInfo?.status?.developer_approved === true || paymentInfo?.status?.developer_completed === true) {
        res.json({
          approved: true,
          alreadyApproved: true,
          ...(paymentInfo?.status?.developer_completed === true ? { alreadyCompleted: true } : {}),
          payment: paymentInfo,
        });
        return;
      }

      const response = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/approve`, {
        method: 'POST',
        headers: {
          Authorization: `Key ${piApiKey}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(4500),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const upstreamMsg =
          typeof payload?.message === 'string' && payload.message.trim()
            ? payload.message.trim()
            : 'Pi approval failed';
        console.warn('[pi-approve] rejected', {
          step: 'pi_approve_post',
          status: response.status,
          piApiStatus: response.status,
          elapsedMs: Date.now() - startedAt,
          authNetwork: networkCheck.authNetwork,
          message: upstreamMsg,
        });
        res.status(response.status).json({
          error: upstreamMsg,
          step: 'pi_approve_post',
          upstreamStatus: response.status,
          details: payload,
        });
        return;
      }
      console.info('[pi-approve] approved', {
        elapsedMs: Date.now() - startedAt,
        authNetwork: networkCheck.authNetwork,
      });
      res.json({ approved: true, payment: payload });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Pi Network API.';
      const isTimeout = err instanceof Error && err.name === 'TimeoutError';
      console.warn('[pi-approve] rejected', {
        step: isTimeout ? 'upstream_timeout' : 'network_exception',
        status: isTimeout ? 504 : 502,
        elapsedMs: Date.now() - startedAt,
        message: msg,
      });
      res.status(isTimeout ? 504 : 502).json({
        error: isTimeout
          ? 'Pi Network API timed out during payment approval. Please retry.'
          : msg,
        step: isTimeout ? 'upstream_timeout' : 'network_exception',
      });
    }
  };

  // Pi Network Server-Side Payment Approval with ownership, amount & order validation
  app.post('/api/pi/approve', handlePiPaymentApprove);
  // Pi Network quickstart-compatible approval alias
  app.post('/api/payments/approve', handlePiPaymentApprove);

  // Shared idempotent Pi Network Server-Side Payment Completion handler
  const handlePiPaymentComplete = async (
    req: express.Request,
    res: express.Response,
    options: { allowUnauthenticatedIncomplete: boolean }
  ) => {
    const authProvided = hasAuthorizationHeader(req);
    let caller: SettlementCaller | null = null;

    if (authProvided || !options.allowUnauthenticatedIncomplete) {
      caller = await requireSettlementCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Verified authentication required to complete Pi Network payments.' });
        return;
      }
      if (caller.authType !== 'pi' && !caller.piUid) {
        res.status(403).json({
          error: 'Pi-only payment gate: verified Pi Network authentication is required for payment completion.',
        });
        return;
      }
    }

    const paymentId = typeof req.body?.paymentId === 'string' ? req.body.paymentId.trim() : '';
    const requestedTxid = typeof req.body?.txid === 'string' ? req.body.txid.trim() : '';

    if (!SAFE_ID_REGEX.test(paymentId)) {
      res.status(400).json({ error: 'Invalid paymentId format.' });
      return;
    }
    if (requestedTxid && !SAFE_ID_REGEX.test(requestedTxid)) {
      res.status(400).json({ error: 'Invalid txid format.' });
      return;
    }
    if (!requestedTxid && caller) {
      res.status(400).json({ error: 'Invalid paymentId or txid format.' });
      return;
    }

    const piApiKey = resolvePiApiKey();
    if (!piApiKey) {
      res.status(503).json({
        error: 'Server PI_API_KEY is not configured. Add PI_API_KEY in Secrets to complete live Pi Network payments.',
      });
      return;
    }

    try {
      // Look up payment with server PI_API_KEY (proves payment belongs to this Pi app)
      const inspectRes = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: { Authorization: `Key ${piApiKey}` },
      });
      const inspectPayload = await inspectRes.json().catch(() => ({}));
      if (!inspectRes.ok) {
        res.status(inspectRes.status || 502).json({
          error: inspectPayload?.message || 'Unable to verify Pi payment ownership prior to completion.',
        });
        return;
      }
      if (caller && !(await callerMatchesPiUid(caller, inspectPayload?.user_uid))) {
        res.status(403).json({ error: 'Forbidden: payment belongs to another Pi account.' });
        return;
      }
      if (inspectPayload?.direction === 'app_to_user') {
        res.status(400).json({ error: 'Invalid Pi payment direction for checkout completion.' });
        return;
      }
      const completeNetworkStatus = getPiNetworkStatus();
      const completeNetworkCheck = evaluatePiPaymentNetworkAllowance(
        inspectPayload,
        completeNetworkStatus.sandbox
      );
      if (!completeNetworkCheck.allowed) {
        console.warn('[pi-complete] rejected', {
          step: 'network_mismatch',
          status: 409,
          serverSandbox: completeNetworkStatus.sandbox,
          authNetwork: completeNetworkCheck.authNetwork,
          metaSandbox: completeNetworkCheck.metaSandbox,
          isTestTagged: completeNetworkCheck.isTestTagged,
        });
        res.status(409).json({
          error: `Pi payment network mismatch: expected ${completeNetworkStatus.network}.`,
          step: 'network_mismatch',
        });
        return;
      }
      if (inspectPayload?.status?.cancelled || inspectPayload?.status?.user_cancelled) {
        res.status(409).json({ error: 'Pi payment has already been cancelled.' });
        return;
      }

      const apiTxid =
        typeof inspectPayload?.transaction?.txid === 'string'
          ? inspectPayload.transaction.txid.trim()
          : '';
      if (apiTxid && requestedTxid && apiTxid !== requestedTxid) {
        res.status(409).json({ error: 'Pi payment txid does not match on-chain payment record.' });
        return;
      }

      // When unauthenticated (onIncompletePayment during Pi.authenticate), require on-chain txid verified by Pi API
      const effectiveTxid = caller ? apiTxid || requestedTxid : apiTxid;
      if (!effectiveTxid || !SAFE_ID_REGEX.test(effectiveTxid)) {
        res.status(409).json({
          error: 'No verified on-chain txid found on Pi payment record yet; authenticate to cancel or retry once broadcast.',
        });
        return;
      }

      // Idempotent guard: Pi SDK retries completion callbacks every ~10 seconds
      if (inspectPayload?.status?.developer_completed === true) {
        const recorded = recordPiPaymentPayload(inspectPayload, effectiveTxid);
        const verified =
          recorded?.verified ?? inspectPayload?.status?.transaction_verified !== false;
        const userUid =
          typeof inspectPayload?.user_uid === 'string' && SAFE_ID_REGEX.test(inspectPayload.user_uid.trim())
            ? inspectPayload.user_uid.trim()
            : undefined;
        res.json({
          completed: true,
          alreadyCompleted: true,
          paymentId,
          txid: effectiveTxid,
          verified,
          ...(caller ? { ...(userUid ? { userUid } : {}), payment: inspectPayload } : {}),
        });
        return;
      }

      const response = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/complete`, {
        method: 'POST',
        headers: {
          Authorization: `Key ${piApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ txid: effectiveTxid }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        res.status(response.status).json({ error: payload?.message || 'Pi completion failed', details: payload });
        return;
      }
      const recorded = recordPiPaymentPayload(payload, effectiveTxid);
      const verified = recorded?.verified ?? (
        payload?.status?.transaction_verified !== false &&
        payload?.status?.developer_completed !== false
      );
      const userUid =
        typeof payload?.user_uid === 'string' && SAFE_ID_REGEX.test(payload.user_uid.trim())
          ? payload.user_uid.trim()
          : undefined;
      res.json({
        completed: true,
        paymentId,
        txid: effectiveTxid,
        verified,
        ...(caller ? { ...(userUid ? { userUid } : {}), payment: payload } : {}),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach Pi Network API.',
      });
    }
  };

  // Pi Network Server-Side Payment Completion (authenticated, Sandbox & Mainnet)
  app.post('/api/pi/complete', (req, res) =>
    handlePiPaymentComplete(req, res, { allowUnauthenticatedIncomplete: false })
  );
  // Pi Network quickstart-compatible completion alias (supports unauthenticated onIncompletePayment verified via Pi API)
  app.post('/api/payments/complete', (req, res) =>
    handlePiPaymentComplete(req, res, { allowUnauthenticatedIncomplete: true })
  );

  // Verify Pi Developer Ad Network rewarded ad status server-side before granting any reward
  const claimedRewardedAdIds = new Set<string>();
  const MAX_CLAIMED_AD_IDS = 5000;

  const queryPiRewardedAdStatus = async (
    adId: string,
    piApiKey: string
  ): Promise<
    | { ok: true; mediatorAckStatus: string; rewarded: boolean }
    | { ok: false; status: number; error: string; step: string }
  > => {
    try {
      const response = await fetch(`${PI_API_BASE}/ads_network/status/${encodeURIComponent(adId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Key ${piApiKey}`,
        },
        signal: AbortSignal.timeout(5000),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        identifier?: unknown;
        mediator_ack_status?: unknown;
        message?: unknown;
        error?: unknown;
      };
      if (!response.ok) {
        const msg =
          typeof payload?.error === 'string' && payload.error.trim()
            ? payload.error.trim()
            : typeof payload?.message === 'string' && payload.message.trim()
              ? payload.message.trim()
              : 'Unable to verify rewarded ad status.';
        console.warn('[pi-ads] status check rejected', {
          step: 'pi_ads_status',
          status: response.status,
          message: msg,
        });
        return { ok: false, status: response.status || 502, error: msg, step: 'pi_ads_status' };
      }
      const mediatorAckStatus =
        typeof payload?.mediator_ack_status === 'string'
          ? payload.mediator_ack_status.trim()
          : 'unknown';
      return {
        ok: true,
        mediatorAckStatus,
        rewarded: mediatorAckStatus === 'granted',
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'TimeoutError';
      const msg = isTimeout
        ? 'Pi Ad Network verification timed out. Please retry.'
        : err instanceof Error
          ? err.message
          : 'Unable to reach Pi Platform API.';
      console.warn('[pi-ads] status check error', {
        step: isTimeout ? 'upstream_timeout' : 'network_exception',
        message: msg,
      });
      return {
        ok: false,
        status: isTimeout ? 504 : 502,
        error: msg,
        step: isTimeout ? 'upstream_timeout' : 'network_exception',
      };
    }
  };

  const handlePiAdStatusCheck = async (req: express.Request, res: express.Response) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required to verify rewarded ads.', step: 'caller_auth' });
      return;
    }

    const adId = typeof req.params?.adId === 'string' ? req.params.adId.trim() : '';
    if (!SAFE_ID_REGEX.test(adId)) {
      res.status(400).json({ error: 'Invalid adId format.', step: 'ad_id_validation' });
      return;
    }

    const piApiKey = resolvePiApiKey();
    if (!piApiKey) {
      res.status(503).json({
        error: 'Server PI_API_KEY is not configured. Add PI_API_KEY in Secrets to verify rewarded ads.',
        step: 'missing_api_key',
      });
      return;
    }

    const result = await queryPiRewardedAdStatus(adId, piApiKey);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, step: result.step });
      return;
    }
    res.json({
      verified: true,
      rewarded: result.rewarded,
      alreadyClaimed: claimedRewardedAdIds.has(adId),
      adId,
      mediator_ack_status: result.mediatorAckStatus,
    });
  };

  app.get('/api/pi/ads/status/:adId', handlePiAdStatusCheck);
  app.get('/api/ads_network/status/:adId', handlePiAdStatusCheck);

  // Atomically verify & claim a rewarded ad so a spoofed/replayed adId cannot grant duplicate rewards
  app.post('/api/pi/ads/claim', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required to claim rewarded ads.', step: 'caller_auth' });
      return;
    }

    const adId = typeof req.body?.adId === 'string' ? req.body.adId.trim() : '';
    if (!SAFE_ID_REGEX.test(adId)) {
      res.status(400).json({ error: 'Invalid adId format.', step: 'ad_id_validation' });
      return;
    }

    if (claimedRewardedAdIds.has(adId)) {
      res.status(409).json({
        verified: false,
        rewarded: false,
        alreadyClaimed: true,
        adId,
        error: 'This rewarded ad has already been claimed.',
        step: 'already_claimed',
      });
      return;
    }

    const piApiKey = resolvePiApiKey();
    if (!piApiKey) {
      res.status(503).json({
        error: 'Server PI_API_KEY is not configured. Add PI_API_KEY in Secrets to verify rewarded ads.',
        step: 'missing_api_key',
      });
      return;
    }

    const result = await queryPiRewardedAdStatus(adId, piApiKey);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, step: result.step });
      return;
    }
    if (!result.rewarded) {
      res.json({
        verified: true,
        rewarded: false,
        alreadyClaimed: false,
        adId,
        mediator_ack_status: result.mediatorAckStatus,
      });
      return;
    }

    if (claimedRewardedAdIds.size >= MAX_CLAIMED_AD_IDS) {
      const oldest = claimedRewardedAdIds.values().next().value;
      if (oldest) claimedRewardedAdIds.delete(oldest);
    }
    claimedRewardedAdIds.add(adId);

    res.json({
      verified: true,
      rewarded: true,
      alreadyClaimed: false,
      adId,
      mediator_ack_status: result.mediatorAckStatus,
    });
  });

  // Cancel a pending/abandoned Pi payment cleanly so Sandbox/Mainnet checkout isn't blocked
  app.post('/api/pi/cancel', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required to cancel Pi payments.' });
      return;
    }

    const paymentId = typeof req.body?.paymentId === 'string' ? req.body.paymentId.trim() : '';
    if (!SAFE_ID_REGEX.test(paymentId)) {
      res.status(400).json({ error: 'Invalid Pi paymentId format.' });
      return;
    }

    const piApiKey = resolvePiApiKey();
    if (!piApiKey) {
      res.status(503).json({ error: 'Server PI_API_KEY is not configured.' });
      return;
    }

    try {
      const inspectRes = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: { Authorization: `Key ${piApiKey}` },
      });
      const inspectPayload = await inspectRes.json().catch(() => ({}));
      if (!inspectRes.ok) {
        res.status(inspectRes.status || 502).json({
          error: inspectPayload?.message || 'Unable to verify Pi payment ownership before cancellation.',
        });
        return;
      }
      if (!(await callerMatchesPiUid(caller, inspectPayload?.user_uid))) {
        res.status(403).json({ error: 'Forbidden: payment belongs to another Pi account.' });
        return;
      }

      const cancelRes = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/cancel`, {
        method: 'POST',
        headers: {
          Authorization: `Key ${piApiKey}`,
          'Content-Type': 'application/json',
        },
      });
      const payload = await cancelRes.json().catch(() => ({}));
      if (!cancelRes.ok) {
        res.status(cancelRes.status).json({ error: payload?.message || 'Unable to cancel Pi payment.' });
        return;
      }
      res.json({ cancelled: true, payment: payload });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach Pi Network API.',
      });
    }
  });

  // Recover or clear incomplete Pi payment found during Pi.authenticate() (Sandbox & Mainnet)
  app.post('/api/pi/incomplete', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required to recover incomplete Pi payments.' });
      return;
    }

    const paymentId = typeof req.body?.paymentId === 'string' ? req.body.paymentId.trim() : '';
    const hintTxidRaw = typeof req.body?.txid === 'string' ? req.body.txid.trim() : '';
    const hintTxid = hintTxidRaw && SAFE_ID_REGEX.test(hintTxidRaw) ? hintTxidRaw : '';
    if (!SAFE_ID_REGEX.test(paymentId)) {
      res.status(400).json({ error: 'Invalid Pi paymentId format.' });
      return;
    }

    const piApiKey = resolvePiApiKey();
    if (!piApiKey) {
      res.status(503).json({ error: 'Server PI_API_KEY is not configured.' });
      return;
    }

    try {
      const inspectRes = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: { Authorization: `Key ${piApiKey}` },
      });
      const paymentInfo = await inspectRes.json().catch(() => ({}));
      if (!inspectRes.ok) {
        res.status(inspectRes.status).json({ error: paymentInfo?.message || 'Unable to inspect incomplete payment.' });
        return;
      }
      if (!(await callerMatchesPiUid(caller, paymentInfo?.user_uid))) {
        res.status(403).json({ error: 'Forbidden: payment belongs to another Pi account.' });
        return;
      }

      const apiTxid =
        typeof paymentInfo?.transaction?.txid === 'string'
          ? paymentInfo.transaction.txid.trim()
          : '';
      const txid = apiTxid || hintTxid;
      if (txid && !paymentInfo?.status?.developer_completed) {
        const completeRes = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/complete`, {
          method: 'POST',
          headers: {
            Authorization: `Key ${piApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ txid }),
        });
        const completedPayload = await completeRes.json().catch(() => ({}));
        if (!completeRes.ok) {
          res.status(completeRes.status).json({ error: completedPayload?.message || 'Failed to complete incomplete payment.' });
          return;
        }
        recordPiPaymentPayload(completedPayload, txid);
        res.json({ recovered: true, action: 'completed', payment: completedPayload });
        return;
      }

      if (txid && paymentInfo?.status?.developer_completed && paymentInfo?.status?.transaction_verified) {
        recordPiPaymentPayload(paymentInfo, txid);
      }

      // If there is no on-chain txid yet and payment isn't already cancelled/completed, cancel it
      // so future Pi.createPayment() calls in Sandbox or Mainnet are not blocked.
      if (
        !txid &&
        !paymentInfo?.status?.developer_completed &&
        !paymentInfo?.status?.cancelled &&
        !paymentInfo?.status?.user_cancelled
      ) {
        const cancelRes = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/cancel`, {
          method: 'POST',
          headers: {
            Authorization: `Key ${piApiKey}`,
            'Content-Type': 'application/json',
          },
        });
        const cancelledPayload = await cancelRes.json().catch(() => ({}));
        if (cancelRes.ok) {
          res.json({ recovered: true, action: 'cancelled', payment: cancelledPayload });
          return;
        }
      }

      res.json({ recovered: true, action: 'inspected', payment: paymentInfo });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach Pi Network API.',
      });
    }
  });

  // Fail-closed server-side verification gate before marking any wholesale order escrow_funded
  app.post('/api/pi/verify-order-funding', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required to confirm escrow funding.' });
      return;
    }
    if (caller.authType !== 'pi' && !caller.piUid) {
      res.status(403).json({
        error: 'Pi-only payment gate: verified Pi Network authentication is required to verify escrow funding.',
      });
      return;
    }

    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    const paymentId = typeof req.body?.paymentId === 'string' ? req.body.paymentId.trim() : '';
    const txid = typeof req.body?.txid === 'string' ? req.body.txid.trim() : '';
    const amountPi = Number(req.body?.amountPi);

    if (!SAFE_ID_REGEX.test(orderId) || !Number.isFinite(amountPi) || amountPi <= 0) {
      res.status(400).json({ error: 'Invalid orderId or Pi escrow amount.' });
      return;
    }

    const verification = await verifyCompletedEscrowPayment({
      paymentId,
      txid,
      orderId,
      expectedAmountPi: amountPi,
      caller,
    });
    if (!verification.ok || !verification.payment) {
      res.status(verification.statusCode || 400).json({
        error: verification.error || 'Unable to verify Pi escrow payment.',
      });
      return;
    }

    const fundedOrder =
      piStore.getOrder(orderId) ||
      (caller.firebaseIdToken ? await fetchFirestoreOrderDoc(orderId, caller.firebaseIdToken) : null);
    if (fundedOrder) {
      void deliverTradeLifecycleNotification({
        recipients: [
          { uid: fundedOrder.farmerId, linkedUid: fundedOrder.farmerPiUid },
          ...(fundedOrder.logisticsMode === 'local_distributor' && fundedOrder.distributorOwnerId
            ? [{ uid: fundedOrder.distributorOwnerId }]
            : []),
        ],
        excludeUids: getCallerUids(caller),
        alertId: `order-${fundedOrder.id}`,
        triggerKey: `order:funded:${fundedOrder.id}`,
        triggerType: 'order_escrow',
        title: `Pi Escrow Funded · ${fundedOrder.orderNumber}`,
        body: `${fundedOrder.buyerName} locked ${fundedOrder.totalPi.toFixed(2)} π in escrow for ${fundedOrder.quantityKg.toLocaleString()} kg ${fundedOrder.cropName}. Ready for dispatch.`,
        url: '/#orders',
        metadata: {
          orderId: fundedOrder.id,
          orderNumber: fundedOrder.orderNumber,
          cropName: fundedOrder.cropName,
          event: 'escrow_funded',
        },
      });
    }

    res.json({ verified: true, payment: verification.payment });
  });

  // Live regional agricultural weather forecast (Google Maps Weather API + Open-Meteo fallback)
  const describeWmoCode = (code: number): string => {
    if (code === 0) return 'Clear sky';
    if (code === 1 || code === 2) return 'Partly cloudy';
    if (code === 3) return 'Overcast';
    if (code === 45 || code === 48) return 'Morning fog / mist';
    if (code >= 51 && code <= 57) return 'Light drizzle';
    if (code >= 61 && code <= 65) return 'Rain showers';
    if (code >= 66 && code <= 67) return 'Heavy rain';
    if (code >= 80 && code <= 82) return 'Convective rain showers';
    if (code >= 95 && code <= 99) return 'Thunderstorm activity';
    return 'Variable tropical clouds';
  };

  interface ServerWeatherSnapshot {
    source: 'google_weather' | 'open_meteo';
    quotaExceeded: boolean;
    fetchedAt: string;
    current: {
      tempC: number;
      feelsLikeC: number;
      humidityPct: number;
      windKmh: number;
      precipMm: number;
      precipProbPct: number;
      conditionText: string;
    };
    daily: Array<{
      date: string;
      tempMaxC: number;
      tempMinC: number;
      precipMm: number;
      precipProbPct: number;
      windMaxKmh: number;
      conditionText: string;
    }>;
    publicAlerts: Array<{
      alertId: string;
      title: string;
      severity: string;
      areaName: string;
      description: string;
      instruction: string[];
      dataSourceName: string;
      dataSourceUri: string;
    }>;
  }

  const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
  const serverWeatherCache = new Map<
    string,
    { fetchedAtMs: number; snapshot: ServerWeatherSnapshot }
  >();

  const fetchServerWeatherSnapshot = async (
    lat: number,
    lng: number
  ): Promise<ServerWeatherSnapshot> => {
    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const nowMs = Date.now();
    const cached = serverWeatherCache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < WEATHER_CACHE_TTL_MS) {
      return cached.snapshot;
    }

    const rawKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    const apiKey = rawKey && rawKey !== 'MY_GOOGLE_MAPS_API_KEY' ? rawKey.trim() : '';
    let quotaExceeded = false;

    if (apiKey) {
      try {
        const headers = { 'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio' };
        const currentUrl = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
        currentUrl.searchParams.set('key', apiKey);
        currentUrl.searchParams.set('location.latitude', String(lat));
        currentUrl.searchParams.set('location.longitude', String(lng));

        const dailyUrl = new URL('https://weather.googleapis.com/v1/forecast/days:lookup');
        dailyUrl.searchParams.set('key', apiKey);
        dailyUrl.searchParams.set('location.latitude', String(lat));
        dailyUrl.searchParams.set('location.longitude', String(lng));
        dailyUrl.searchParams.set('days', '5');
        dailyUrl.searchParams.set('pageSize', '5');

        const alertsUrl = new URL('https://weather.googleapis.com/v1/publicAlerts:lookup');
        alertsUrl.searchParams.set('key', apiKey);
        alertsUrl.searchParams.set('location.latitude', String(lat));
        alertsUrl.searchParams.set('location.longitude', String(lng));
        alertsUrl.searchParams.set('languageCode', 'en');

        const [currentRes, dailyRes, alertsRes] = await Promise.all([
          fetch(currentUrl.toString(), { headers, signal: AbortSignal.timeout(6000) }),
          fetch(dailyUrl.toString(), { headers, signal: AbortSignal.timeout(6000) }),
          fetch(alertsUrl.toString(), { headers, signal: AbortSignal.timeout(6000) }),
        ]);

        if (currentRes.status === 429 || dailyRes.status === 429 || alertsRes.status === 429) {
          quotaExceeded = true;
        }

        if (currentRes.ok && dailyRes.ok) {
          const currentData = await currentRes.json().catch(() => ({}));
          const dailyData = await dailyRes.json().catch(() => ({}));
          const alertsData = alertsRes.ok ? await alertsRes.json().catch(() => ({})) : {};

          const forecastDays = Array.isArray(dailyData?.forecastDays) ? dailyData.forecastDays : [];
          const normalizedDaily = forecastDays.slice(0, 5).map((day: any) => {
            const d = day?.displayDate;
            const dateStr =
              d?.year && d?.month && d?.day
                ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`
                : String(day?.interval?.startTime || '').slice(0, 10);
            const daytime = day?.daytimeForecast || {};
            return {
              date: dateStr,
              tempMaxC: Number(day?.maxTemperature?.degrees ?? 32),
              tempMinC: Number(day?.minTemperature?.degrees ?? 22),
              precipMm: Number(daytime?.precipitation?.qpf?.quantity ?? 0),
              precipProbPct: Number(daytime?.precipitation?.probability?.percent ?? 0),
              windMaxKmh: Number(daytime?.wind?.speed?.value ?? 10),
              conditionText: String(daytime?.weatherCondition?.description?.text || 'Clear'),
            };
          });

          const rawAlerts = Array.isArray(alertsData?.weatherAlerts) ? alertsData.weatherAlerts : [];
          const publicAlerts = rawAlerts.map((alert: any) => ({
            alertId: sanitizeText(alert?.alertId || '', 120),
            title: sanitizeText(alert?.alertTitle?.text || 'Regional Weather Advisory', 160),
            severity: sanitizeText(alert?.severity || 'MODERATE', 40),
            areaName: sanitizeText(alert?.areaName || '', 120),
            description: sanitizeText(alert?.description || '', 800),
            instruction: Array.isArray(alert?.instruction)
              ? alert.instruction.map((item: unknown) => sanitizeText(item, 300)).filter(Boolean)
              : [],
            dataSourceName: sanitizeText(alert?.dataSource?.name || '', 120),
            dataSourceUri: sanitizeHttpUrl(alert?.dataSource?.authorityUri),
          }));

          const snapshot: ServerWeatherSnapshot = {
            source: 'google_weather',
            quotaExceeded: false,
            fetchedAt: new Date().toISOString(),
            current: {
              tempC: Number(currentData?.temperature?.degrees ?? 28),
              feelsLikeC: Number(currentData?.feelsLikeTemperature?.degrees ?? 30),
              humidityPct: Number(currentData?.relativeHumidity ?? 65),
              windKmh: Number(currentData?.wind?.speed?.value ?? 10),
              precipMm: Number(currentData?.precipitation?.qpf?.quantity ?? 0),
              precipProbPct: Number(currentData?.precipitation?.probability?.percent ?? 0),
              conditionText: String(currentData?.weatherCondition?.description?.text || 'Fair'),
            },
            daily: normalizedDaily,
            publicAlerts,
          };
          serverWeatherCache.set(cacheKey, { fetchedAtMs: nowMs, snapshot });
          return snapshot;
        } else if (!quotaExceeded) {
          const errPayload = await currentRes.json().catch(() => ({}));
          const statusMsg = String(errPayload?.error?.status || errPayload?.error?.message || '');
          if (statusMsg.includes('RESOURCE_EXHAUSTED')) {
            quotaExceeded = true;
          }
        }
      } catch {
        // Proceed cleanly to live Open-Meteo fallback
      }
    }

    const omUrl = new URL('https://api.open-meteo.com/v1/forecast');
    omUrl.searchParams.set('latitude', String(lat));
    omUrl.searchParams.set('longitude', String(lng));
    omUrl.searchParams.set(
      'current',
      'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m'
    );
    omUrl.searchParams.set(
      'daily',
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max'
    );
    omUrl.searchParams.set('forecast_days', '5');
    omUrl.searchParams.set('timezone', 'auto');

    const omRes = await fetch(omUrl.toString(), { signal: AbortSignal.timeout(7000) });
    const omData = await omRes.json().catch(() => ({}));
    if (!omRes.ok || !omData?.current || !omData?.daily) {
      throw new Error('Unable to retrieve regional weather forecast.');
    }

    const dates: string[] = Array.isArray(omData.daily.time) ? omData.daily.time : [];
    const daily = dates.slice(0, 5).map((date, idx) => ({
      date,
      tempMaxC: Number(omData.daily.temperature_2m_max?.[idx] ?? 32),
      tempMinC: Number(omData.daily.temperature_2m_min?.[idx] ?? 22),
      precipMm: Number(omData.daily.precipitation_sum?.[idx] ?? 0),
      precipProbPct: Number(omData.daily.precipitation_probability_max?.[idx] ?? 0),
      windMaxKmh: Number(omData.daily.wind_speed_10m_max?.[idx] ?? 10),
      conditionText: describeWmoCode(Number(omData.daily.weather_code?.[idx] ?? 1)),
    }));

    const snapshot: ServerWeatherSnapshot = {
      source: 'open_meteo',
      quotaExceeded,
      fetchedAt: new Date().toISOString(),
      current: {
        tempC: Number(omData.current.temperature_2m ?? 28),
        feelsLikeC: Number(omData.current.apparent_temperature ?? 30),
        humidityPct: Number(omData.current.relative_humidity_2m ?? 65),
        windKmh: Number(omData.current.wind_speed_10m ?? 10),
        precipMm: Number(omData.current.precipitation ?? 0),
        precipProbPct: Number(omData.daily.precipitation_probability_max?.[0] ?? 0),
        conditionText: describeWmoCode(Number(omData.current.weather_code ?? 1)),
      },
      daily,
      publicAlerts: [],
    };
    serverWeatherCache.set(cacheKey, { fetchedAtMs: nowMs, snapshot });
    return snapshot;
  };

  app.get('/api/weather', async (req, res) => {
    const lat = Number(req.query?.lat);
    const lng = Number(req.query?.lng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
      return;
    }

    try {
      const snapshot = await fetchServerWeatherSnapshot(lat, lng);
      res.json(snapshot);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Regional weather service unavailable.',
      });
    }
  });

  // Live Pi Network / Fiat Exchange Rate Feed (CoinGecko primary + OKX/Frankfurter fallback + SQLite cache)
  const RATES_TTL_MS = 5 * 60 * 1000;
  const RATES_REFRESH_COOLDOWN_MS = 10 * 1000;
  const COINGECKO_PI_URL =
    'https://api.coingecko.com/api/v3/simple/price?ids=pi-network&vs_currencies=usd,eur&include_24hr_change=true&include_last_updated_at=true';
  const OKX_PI_TICKER_URL = 'https://www.okx.com/api/v5/market/ticker?instId=PI-USDT';
  const FRANKFURTER_USD_EUR_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR';

  let memoryRatesCache: {
    usdPerPi: number;
    eurPerPi: number;
    change24hUsdPct: number | null;
    source: 'coingecko' | 'okx_frankfurter' | 'cached' | 'reference_fallback';
    sourceLabel: string;
    fetchedAtMs: number;
    fetchedAt: string;
  } | null = null;
  let lastUpstreamRateAttemptMs = 0;

  const isPlausiblePiRate = (val: unknown): val is number =>
    typeof val === 'number' && Number.isFinite(val) && val > 0 && val < 100000;

  app.get('/api/market/rates', async (req, res) => {
    const forceRefresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
    const nowMs = Date.now();

    if (!memoryRatesCache) {
      const persisted = piStore.getMarketRatesCache();
      if (persisted && isPlausiblePiRate(persisted.usdPerPi) && isPlausiblePiRate(persisted.eurPerPi)) {
        memoryRatesCache = persisted;
      }
    }

    const memAgeMs = memoryRatesCache ? nowMs - memoryRatesCache.fetchedAtMs : Infinity;
    const withinTtl = memoryRatesCache && memAgeMs >= 0 && memAgeMs < RATES_TTL_MS;
    const withinRefreshCooldown = nowMs - lastUpstreamRateAttemptMs < RATES_REFRESH_COOLDOWN_MS;

    if (memoryRatesCache && ((!forceRefresh && withinTtl) || (forceRefresh && withinRefreshCooldown))) {
      res.json({
        ...memoryRatesCache,
        isLive: memoryRatesCache.source === 'coingecko' || memoryRatesCache.source === 'okx_frankfurter',
        cacheAgeSeconds: Math.max(0, Math.round(memAgeMs / 1000)),
      });
      return;
    }

    lastUpstreamRateAttemptMs = nowMs;
    const errors: string[] = [];

    // 1. Primary: CoinGecko Public Simple Price API
    try {
      const cgRes = await fetch(COINGECKO_PI_URL, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (cgRes.ok) {
        const cgJson = (await cgRes.json().catch(() => null)) as {
          'pi-network'?: {
            usd?: number;
            eur?: number;
            usd_24h_change?: number;
            last_updated_at?: number;
          };
        } | null;
        const piData = cgJson?.['pi-network'];
        const usd = Number(piData?.usd);
        const eur = Number(piData?.eur);
        if (isPlausiblePiRate(usd) && isPlausiblePiRate(eur)) {
          const change24h =
            typeof piData?.usd_24h_change === 'number' && Number.isFinite(piData.usd_24h_change)
              ? Number(piData.usd_24h_change.toFixed(2))
              : null;
          const fetchedAtMs = Date.now();
          const fresh = {
            usdPerPi: Number(usd.toFixed(4)),
            eurPerPi: Number(eur.toFixed(4)),
            change24hUsdPct: change24h,
            source: 'coingecko' as const,
            sourceLabel: 'CoinGecko Pi/USD & EUR Spot',
            fetchedAtMs,
            fetchedAt: new Date(fetchedAtMs).toISOString(),
          };
          memoryRatesCache = fresh;
          piStore.upsertMarketRatesCache(fresh);
          res.json({ ...fresh, isLive: true, cacheAgeSeconds: 0 });
          return;
        }
        errors.push('CoinGecko returned invalid Pi rate payload');
      } else {
        errors.push(`CoinGecko HTTP ${cgRes.status}`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'CoinGecko fetch error');
    }

    // 2. Secondary: OKX PI-USDT Spot + Frankfurter ECB USD/EUR FX
    try {
      const [okxRes, fxRes] = await Promise.all([
        fetch(OKX_PI_TICKER_URL, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        }),
        fetch(FRANKFURTER_USD_EUR_URL, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        }).catch(() => null),
      ]);

      if (okxRes.ok) {
        const okxJson = (await okxRes.json().catch(() => null)) as {
          data?: Array<{ last?: string; open24h?: string }>;
        } | null;
        const ticker = Array.isArray(okxJson?.data) ? okxJson.data[0] : undefined;
        const lastUsd = Number(ticker?.last);
        const open24h = Number(ticker?.open24h);
        if (isPlausiblePiRate(lastUsd)) {
          let usdToEur = 0.92;
          let fxLive = false;
          if (fxRes && fxRes.ok) {
            const fxJson = (await fxRes.json().catch(() => null)) as {
              rates?: { EUR?: number };
            } | null;
            const fetchedEur = Number(fxJson?.rates?.EUR);
            if (Number.isFinite(fetchedEur) && fetchedEur > 0.3 && fetchedEur < 3) {
              usdToEur = fetchedEur;
              fxLive = true;
            }
          }
          const change24h =
            Number.isFinite(open24h) && open24h > 0
              ? Number((((lastUsd - open24h) / open24h) * 100).toFixed(2))
              : null;
          const fetchedAtMs = Date.now();
          const fresh = {
            usdPerPi: Number(lastUsd.toFixed(4)),
            eurPerPi: Number((lastUsd * usdToEur).toFixed(4)),
            change24hUsdPct: change24h,
            source: 'okx_frankfurter' as const,
            sourceLabel: fxLive
              ? 'OKX PI-USDT + Frankfurter ECB FX'
              : 'OKX PI-USDT Spot',
            fetchedAtMs,
            fetchedAt: new Date(fetchedAtMs).toISOString(),
          };
          memoryRatesCache = fresh;
          piStore.upsertMarketRatesCache(fresh);
          res.json({ ...fresh, isLive: true, cacheAgeSeconds: 0 });
          return;
        }
        errors.push('OKX returned invalid PI-USDT ticker');
      } else {
        errors.push(`OKX HTTP ${okxRes.status}`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'OKX/Frankfurter fetch error');
    }

    // 3. Last-known SQLite / memory cache (explicitly flagged isLive: false)
    if (memoryRatesCache) {
      const ageSec = Math.max(0, Math.round((nowMs - memoryRatesCache.fetchedAtMs) / 1000));
      res.json({
        ...memoryRatesCache,
        source: 'cached' as const,
        sourceLabel: `Cached Spot Rate (${memoryRatesCache.sourceLabel})`,
        isLive: false,
        cacheAgeSeconds: ageSec,
        upstreamNote: `Upstream rate feed unavailable (${errors.join('; ')}); serving cached exchange rate.`,
      });
      return;
    }

    // 4. Offline reference fallback when no upstream API nor cache exists
    res.json({
      usdPerPi: 0.62,
      eurPerPi: 0.57,
      change24hUsdPct: null,
      source: 'reference_fallback' as const,
      sourceLabel: 'Offline Reference Fallback',
      isLive: false,
      fetchedAtMs: nowMs,
      fetchedAt: new Date(nowMs).toISOString(),
      cacheAgeSeconds: 0,
      upstreamNote: `Live spot exchange feed unreachable (${errors.join('; ') || 'offline'}); verify manual export valuation before filing.`,
    });
  });

  app.get('/api/market/price-history', (req, res) => {
    const daysRaw = Number(req.query?.days);
    const days = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(365, Math.floor(daysRaw)) : 90;
    const cropKey =
      typeof req.query?.cropKey === 'string' && req.query.cropKey.trim()
        ? req.query.cropKey.trim().toLowerCase().slice(0, 80)
        : undefined;
    const trades = piStore.listMarketPriceHistory(days, cropKey, 500);
    res.json({
      trades,
      days,
      fetchedAt: new Date().toISOString(),
    });
  });

  // Real-time Server-Synced Chat Relay for Pi System Sandbox / Standalone Pi Auth sessions
  const sseSubscribers = new Map<string, Set<express.Response>>();

  const requirePiChatAuth = async (req: express.Request): Promise<VerifiedPiCaller | null> => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || token.length < 10 || token.length > 4096) {
      return null;
    }

    const signed = verifyChatToken(token);
    if (signed) return signed;

    const persisted = piStore.getPiSessionByToken(token);
    if (persisted) {
      return persisted;
    }

    const auth = await exchangePiAccessTokenWithAppStudio(token);
    if (!auth.ok) return null;
    piStore.savePiSessionToken(token, auth.uid, auth.username, Date.now() + 1000 * 60 * 60 * 6);
    return { uid: auth.uid, username: auth.username };
  };

  const emitToParticipants = (
    participantAId: string,
    participantBId: string,
    eventName: string,
    data: unknown
  ) => {
    const targets = new Set([participantAId, participantBId]);
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const uid of targets) {
      const subs = sseSubscribers.get(uid);
      if (!subs) continue;
      for (const clientRes of subs) {
        try {
          clientRes.write(payload);
        } catch {
          subs.delete(clientRes);
        }
      }
    }
  };

  app.get('/api/chats/stream', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required for real-time chat.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ uid: caller.uid })}\n\n`);

    let subs = sseSubscribers.get(caller.uid);
    if (!subs) {
      subs = new Set();
      sseSubscribers.set(caller.uid, subs);
    }
    subs.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      subs?.delete(res);
      if (subs && subs.size === 0) {
        sseSubscribers.delete(caller.uid);
      }
    });
  });

  app.get('/api/chats', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }

    const threads = piStore.listChatsForUser(caller.uid);
    res.json({ threads });
  });

  app.post('/api/chats', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }

    const participantBId = sanitizeText(req.body?.participantBId, 128);
    const participantBName = sanitizeText(req.body?.participantBName, 100);
    const participantBRole =
      typeof req.body?.participantBRole === 'string' && VALID_ROLES.has(req.body.participantBRole)
        ? req.body.participantBRole
        : 'farmer';
    const participantANameRaw = sanitizeText(req.body?.participantAName, 100);
    const participantAName = participantANameRaw || (caller.username ? `@${caller.username}` : 'Pi Trader');
    const participantARole =
      typeof req.body?.participantARole === 'string' && VALID_ROLES.has(req.body.participantARole)
        ? req.body.participantARole
        : 'trader';
    const contextType =
      typeof req.body?.contextType === 'string' && VALID_CONTEXT_TYPES.has(req.body.contextType)
        ? (req.body.contextType as ServerChatThread['contextType'])
        : 'direct';
    const contextId = sanitizeText(req.body?.contextId, 128) || undefined;
    const contextLabel = sanitizeText(req.body?.contextLabel, 140) || undefined;

    if (!SAFE_ID_REGEX.test(participantBId) || participantBName.length < 1) {
      res.status(400).json({ error: 'Valid recipient partner ID and name are required.' });
      return;
    }

    const existing = piStore.findChatBetweenParticipants(caller.uid, participantBId);

    if (existing) {
      if (contextLabel) {
        existing.contextType = contextType;
        existing.contextId = contextId;
        existing.contextLabel = contextLabel;
        piStore.upsertChatThread(existing);
        emitToParticipants(existing.participantAId, existing.participantBId, 'thread_updated', existing);
      }
      res.json({ thread: existing });
      return;
    }

    const chatId = `chat-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const thread: ServerChatThread = {
      id: chatId,
      participantAId: caller.uid,
      participantAName,
      participantARole,
      participantBId,
      participantBName,
      participantBRole,
      contextType,
      ...(contextId ? { contextId } : {}),
      ...(contextLabel ? { contextLabel } : {}),
      lastMessageText: '',
      lastSenderId: '',
      lastMessageAtMs: Date.now(),
    };
    piStore.upsertChatThread(thread);
    emitToParticipants(thread.participantAId, thread.participantBId, 'thread_updated', thread);
    res.status(201).json({ thread });
  });

  app.get('/api/chats/:chatId/messages', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }

    const chatId = typeof req.params?.chatId === 'string' ? req.params.chatId.trim() : '';
    if (!SAFE_ID_REGEX.test(chatId)) {
      res.status(400).json({ error: 'Invalid chat ID.' });
      return;
    }

    const thread = piStore.getChatThread(chatId);
    if (!thread) {
      res.status(404).json({ error: 'Chat thread not found.' });
      return;
    }
    if (thread.participantAId !== caller.uid && thread.participantBId !== caller.uid) {
      res.status(403).json({ error: 'Forbidden: you are not a participant in this chat.' });
      return;
    }

    res.json({ messages: piStore.listChatMessages(chatId, 500) });
  });

  app.post('/api/chats/:chatId/messages', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }

    const chatId = typeof req.params?.chatId === 'string' ? req.params.chatId.trim() : '';
    if (!SAFE_ID_REGEX.test(chatId)) {
      res.status(400).json({ error: 'Invalid chat ID.' });
      return;
    }

    const thread = piStore.getChatThread(chatId);
    if (!thread) {
      res.status(404).json({ error: 'Chat thread not found.' });
      return;
    }
    if (thread.participantAId !== caller.uid && thread.participantBId !== caller.uid) {
      res.status(403).json({ error: 'Forbidden: you are not a participant in this chat.' });
      return;
    }

    const requestedType = req.body?.messageType === 'rfq_quote' ? 'rfq_quote' : 'text';
    const senderName =
      sanitizeText(req.body?.senderName, 100) ||
      (caller.username ? `@${caller.username}` : 'Pi Partner');
    const senderRole =
      typeof req.body?.senderRole === 'string' && VALID_ROLES.has(req.body.senderRole)
        ? req.body.senderRole
        : thread.participantAId === caller.uid
        ? thread.participantARole
        : thread.participantBRole;

    const nowMs = Date.now();

    if (requestedType === 'rfq_quote') {
      const rawQuote = req.body?.quote;
      if (!rawQuote || typeof rawQuote !== 'object') {
        res.status(400).json({ error: 'RFQ quote details are required.' });
        return;
      }

      const listingId =
        typeof rawQuote.listingId === 'string' ? rawQuote.listingId.trim() : '';
      const farmerId = typeof rawQuote.farmerId === 'string' ? rawQuote.farmerId.trim() : '';
      const buyerId = typeof rawQuote.buyerId === 'string' ? rawQuote.buyerId.trim() : '';
      if (!SAFE_ID_REGEX.test(listingId) || !SAFE_ID_REGEX.test(farmerId) || !SAFE_ID_REGEX.test(buyerId)) {
        res.status(400).json({ error: 'Valid listing, farmer, and buyer identifiers are required.' });
        return;
      }
      if (farmerId === buyerId) {
        res.status(400).json({ error: 'Producer and buyer must be distinct accounts on an RFQ quote.' });
        return;
      }
      const participantPairValid =
        (farmerId === thread.participantAId && buyerId === thread.participantBId) ||
        (farmerId === thread.participantBId && buyerId === thread.participantAId);
      if (!participantPairValid) {
        res.status(403).json({
          error: 'RFQ farmerId and buyerId must match the two participants in this chat thread.',
        });
        return;
      }

      const serverListing = piStore.getListing(listingId);
      if (serverListing) {
        if (serverListing.farmerId !== farmerId) {
          res.status(403).json({ error: 'RFQ farmerId does not match the listing producer.' });
          return;
        }
        if (serverListing.status !== 'active' || serverListing.availableKg <= 0) {
          res.status(409).json({
            error: `"${serverListing.cropName}" is currently sold out or paused.`,
          });
          return;
        }
      }

      const quantityKg = Number(rawQuote.quantityKg);
      const unitPricePi = Math.round(Number(rawQuote.unitPricePi) * 100) / 100;
      const listedUnitPricePiRaw = serverListing
        ? serverListing.pricePerKgPi
        : Number(rawQuote.listedUnitPricePi);
      const listedUnitPricePi = Math.round(listedUnitPricePiRaw * 100) / 100;

      if (
        !Number.isFinite(quantityKg) ||
        quantityKg <= 0 ||
        quantityKg > 10000000 ||
        !Number.isFinite(unitPricePi) ||
        unitPricePi <= 0 ||
        unitPricePi > 100000 ||
        !Number.isFinite(listedUnitPricePi) ||
        listedUnitPricePi <= 0 ||
        listedUnitPricePi > 100000
      ) {
        res.status(400).json({ error: 'Invalid RFQ quantity or Pi/kg price.' });
        return;
      }
      if (serverListing && quantityKg > serverListing.availableKg) {
        res.status(409).json({
          error: `Quoted ${quantityKg.toLocaleString()} kg exceeds remaining ${serverListing.availableKg.toLocaleString()} kg.`,
        });
        return;
      }

      const totalPi = Math.round(quantityKg * unitPricePi * 100) / 100;
      if (!Number.isFinite(totalPi) || totalPi <= 0 || totalPi > 100000000) {
        res.status(400).json({ error: 'Invalid RFQ total Pi contract value.' });
        return;
      }

      const cropName = sanitizeText(serverListing?.cropName || rawQuote.cropName, 100);
      const farmName = sanitizeText(serverListing?.farmName || rawQuote.farmName, 100);
      if (cropName.length < 2 || farmName.length < 2) {
        res.status(400).json({ error: 'Valid crop name and farm name are required.' });
        return;
      }

      const logisticsMode =
        rawQuote.logisticsMode === 'farm_pickup' ? 'farm_pickup' : 'local_distributor';
      const escrowInspectionHoursRaw = Number(rawQuote.escrowInspectionHours);
      const escrowInspectionHours =
        Number.isFinite(escrowInspectionHoursRaw) &&
        escrowInspectionHoursRaw >= 1 &&
        escrowInspectionHoursRaw <= 336
          ? Math.round(escrowInspectionHoursRaw)
          : 48;
      const notes = sanitizeText(rawQuote.notes, 240);

      const counterToMessageId =
        typeof req.body?.counterToMessageId === 'string' ? req.body.counterToMessageId.trim() : '';
      let previousCounteredMessage: ServerChatMessage | undefined;
      if (counterToMessageId) {
        if (!SAFE_ID_REGEX.test(counterToMessageId)) {
          res.status(400).json({ error: 'Invalid counterToMessageId.' });
          return;
        }
        const prev = piStore.getChatMessage(chatId, counterToMessageId);
        if (!prev || prev.messageType !== 'rfq_quote' || !prev.quote) {
          res.status(404).json({ error: 'Original RFQ quote to counter was not found.' });
          return;
        }
        if (prev.quote.status !== 'open') {
          res.status(409).json({ error: 'Only an open RFQ quote can be countered.' });
          return;
        }
        if (prev.senderId === caller.uid) {
          res.status(403).json({ error: 'Wait for your counterparty to respond before countering again.' });
          return;
        }
        previousCounteredMessage = {
          ...prev,
          quote: {
            ...prev.quote,
            status: 'countered',
            respondedByUid: caller.uid,
            respondedAtMs: nowMs,
          },
          updatedAtMs: nowMs,
        };
      }

      const quote: ServerRfqQuote = {
        listingId,
        cropName,
        farmName,
        farmerId,
        buyerId,
        quantityKg,
        unitPricePi,
        listedUnitPricePi,
        totalPi,
        logisticsMode,
        escrowInspectionHours,
        ...(notes ? { notes } : {}),
        status: 'open',
      };

      const body =
        sanitizeText(req.body?.body, 1000) ||
        `${previousCounteredMessage ? 'Counter-Offer' : 'RFQ Quote'}: ${cropName} — ${quantityKg.toLocaleString()} kg @ ${unitPricePi.toFixed(2)} π/kg (Total ${totalPi.toFixed(2)} π)`;

      const message: ServerChatMessage = {
        id: `msg-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        chatId,
        participantAId: thread.participantAId,
        participantBId: thread.participantBId,
        senderId: caller.uid,
        senderName,
        senderRole,
        body,
        messageType: 'rfq_quote',
        quote,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };

      thread.lastMessageText = body;
      thread.lastSenderId = caller.uid;
      thread.lastMessageAtMs = nowMs;
      piStore.appendRfqCounterMessage(thread, message, previousCounteredMessage);

      if (previousCounteredMessage) {
        emitToParticipants(
          thread.participantAId,
          thread.participantBId,
          'message_updated',
          previousCounteredMessage
        );
      }
      emitToParticipants(thread.participantAId, thread.participantBId, 'message_created', message);
      emitToParticipants(thread.participantAId, thread.participantBId, 'thread_updated', thread);

      const rfqRecipientUid =
        thread.participantAId === caller.uid ? thread.participantBId : thread.participantAId;
      void deliverTradeLifecycleNotification({
        recipients: [
          {
            uid: rfqRecipientUid,
            linkedUid:
              rfqRecipientUid === farmerId ? serverListing?.farmerPiUid : undefined,
          },
        ],
        excludeUids: [caller.uid],
        alertId: `chat-${chatId}`,
        triggerKey: previousCounteredMessage
          ? `rfq:counter:${message.id}`
          : `rfq:new:${message.id}`,
        triggerType: 'rfq_update',
        title: previousCounteredMessage
          ? `RFQ Counter-Offer · ${cropName}`
          : `New RFQ Quote · ${cropName}`,
        body: `${senderName} ${
          previousCounteredMessage ? 'sent a counter-offer' : 'proposed an RFQ quote'
        }: ${quantityKg.toLocaleString()} kg @ ${unitPricePi.toFixed(2)} π/kg (${totalPi.toFixed(2)} π).`,
        url: '/#network',
        metadata: {
          chatId,
          cropName,
          event: previousCounteredMessage ? 'rfq_countered' : 'rfq_created',
        },
      });

      res.status(201).json({
        message,
        thread,
        ...(previousCounteredMessage ? { counteredMessage: previousCounteredMessage } : {}),
      });
      return;
    }

    const body = sanitizeText(req.body?.body, 1000);
    if (!body) {
      res.status(400).json({ error: 'Message body cannot be empty.' });
      return;
    }

    const message: ServerChatMessage = {
      id: `msg-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      chatId,
      participantAId: thread.participantAId,
      participantBId: thread.participantBId,
      senderId: caller.uid,
      senderName,
      senderRole,
      body,
      messageType: 'text',
      createdAtMs: nowMs,
    };

    thread.lastMessageText = body;
    thread.lastSenderId = caller.uid;
    thread.lastMessageAtMs = nowMs;
    piStore.appendChatMessage(thread, message);

    emitToParticipants(thread.participantAId, thread.participantBId, 'message_created', message);
    emitToParticipants(thread.participantAId, thread.participantBId, 'thread_updated', thread);

    const chatRecipientUid =
      thread.participantAId === caller.uid ? thread.participantBId : thread.participantAId;
    void deliverTradeLifecycleNotification({
      recipients: [chatRecipientUid],
      excludeUids: [caller.uid],
      alertId: `chat-${chatId}`,
      triggerKey: `chat:msg:${message.id}`,
      triggerType: 'chat_message',
      title: `New Message · ${senderName}`,
      body: body.length > 160 ? `${body.slice(0, 157)}...` : body,
      url: '/#network',
      metadata: { chatId, event: 'chat_message' },
      cooldownMs: 3000,
    });

    res.status(201).json({ message, thread });
  });

  app.post('/api/chats/:chatId/messages/:messageId/respond', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }

    const chatId = typeof req.params?.chatId === 'string' ? req.params.chatId.trim() : '';
    const messageId = typeof req.params?.messageId === 'string' ? req.params.messageId.trim() : '';
    if (!SAFE_ID_REGEX.test(chatId) || !SAFE_ID_REGEX.test(messageId)) {
      res.status(400).json({ error: 'Invalid chat or message ID.' });
      return;
    }

    const thread = piStore.getChatThread(chatId);
    if (!thread) {
      res.status(404).json({ error: 'Chat thread not found.' });
      return;
    }
    if (thread.participantAId !== caller.uid && thread.participantBId !== caller.uid) {
      res.status(403).json({ error: 'Forbidden: you are not a participant in this chat.' });
      return;
    }

    const msg = piStore.getChatMessage(chatId, messageId);
    if (!msg || msg.messageType !== 'rfq_quote' || !msg.quote) {
      res.status(404).json({ error: 'RFQ quote message not found.' });
      return;
    }
    if (msg.quote.status !== 'open') {
      res.status(409).json({
        error: `RFQ quote is already "${msg.quote.status}" and cannot be updated.`,
      });
      return;
    }

    const action = req.body?.action;
    if (action !== 'accept' && action !== 'decline') {
      res.status(400).json({ error: 'Action must be "accept" or "decline".' });
      return;
    }
    if (action === 'accept' && msg.senderId === caller.uid) {
      res.status(403).json({ error: 'You cannot self-accept your own RFQ quote.' });
      return;
    }

    const nowMs = Date.now();
    const nextStatus = action === 'accept' ? 'accepted' : 'declined';
    const updatedMessage: ServerChatMessage = {
      ...msg,
      quote: {
        ...msg.quote,
        status: nextStatus,
        respondedByUid: caller.uid,
        respondedAtMs: nowMs,
      },
      updatedAtMs: nowMs,
    };

    const actionVerb =
      action === 'accept'
        ? 'Accepted RFQ'
        : msg.senderId === caller.uid
        ? 'Withdrew RFQ'
        : 'Declined RFQ';
    thread.lastMessageText = `${actionVerb}: ${msg.quote.cropName} @ ${msg.quote.unitPricePi.toFixed(2)} π/kg`;
    thread.lastSenderId = caller.uid;
    thread.lastMessageAtMs = nowMs;

    piStore.updateChatMessage(thread, updatedMessage);
    emitToParticipants(thread.participantAId, thread.participantBId, 'message_updated', updatedMessage);
    emitToParticipants(thread.participantAId, thread.participantBId, 'thread_updated', thread);

    const rfqRespRecipientUid =
      thread.participantAId === caller.uid ? thread.participantBId : thread.participantAId;
    void deliverTradeLifecycleNotification({
      recipients: [rfqRespRecipientUid],
      excludeUids: [caller.uid],
      alertId: `chat-${chatId}`,
      triggerKey: `rfq:resp:${messageId}:${nextStatus}`,
      triggerType: 'rfq_update',
      title: `${actionVerb} · ${msg.quote.cropName}`,
      body: `${msg.quote.quantityKg.toLocaleString()} kg ${msg.quote.cropName} @ ${msg.quote.unitPricePi.toFixed(
        2
      )} π/kg (${msg.quote.totalPi.toFixed(2)} π).`,
      url: '/#network',
      metadata: {
        chatId,
        cropName: msg.quote.cropName,
        event: `rfq_${nextStatus}`,
      },
    });

    res.json({ message: updatedMessage, thread });
  });

  app.post('/api/chats/:chatId/messages/:messageId/convert-escrow', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }

    const chatId = typeof req.params?.chatId === 'string' ? req.params.chatId.trim() : '';
    const messageId = typeof req.params?.messageId === 'string' ? req.params.messageId.trim() : '';
    if (!SAFE_ID_REGEX.test(chatId) || !SAFE_ID_REGEX.test(messageId)) {
      res.status(400).json({ error: 'Invalid chat or message ID.' });
      return;
    }

    const msg = piStore.getChatMessage(chatId, messageId);
    if (!msg || msg.messageType !== 'rfq_quote' || !msg.quote) {
      res.status(404).json({ error: 'RFQ quote message not found.' });
      return;
    }

    const quote = msg.quote;
    const serverListing = piStore.getListing(quote.listingId);
    const totalPi = Math.round(quote.quantityKg * quote.unitPricePi * 100) / 100;
    const nowMs = Date.now();
    const orderId = `ord-rfq-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const orderNumber = `AGP-RFQ-${String(nowMs).slice(-6)}`;
    const escrowReleaseCode = crypto.randomBytes(4).toString('hex').toUpperCase();

    const cleanBatchId =
      typeof req.body?.shipmentBatchId === 'string'
        ? sanitizeText(req.body.shipmentBatchId, 32).toUpperCase()
        : '';
    const distributorId =
      typeof req.body?.distributorId === 'string' && SAFE_ID_REGEX.test(req.body.distributorId.trim())
        ? req.body.distributorId.trim()
        : undefined;
    const distributorOwnerId =
      typeof req.body?.distributorOwnerId === 'string' &&
      SAFE_ID_REGEX.test(req.body.distributorOwnerId.trim())
        ? req.body.distributorOwnerId.trim()
        : undefined;
    const distributorName =
      quote.logisticsMode === 'farm_pickup'
        ? 'Farm Gate Pickup'
        : sanitizeText(req.body?.distributorName, 100) || 'Local Distributor';
    const deliveryRegion =
      sanitizeText(req.body?.deliveryRegion, 100) ||
      serverListing?.region ||
      'Accra Terminal Hub';
    const pickupGhanaPostGps =
      sanitizeText(req.body?.pickupGhanaPostGps, 20) || serverListing?.ghanaPostGps || '';
    const deliveryGhanaPostGps = sanitizeText(req.body?.deliveryGhanaPostGps, 20);
    const deliveryPlusCode = sanitizeText(req.body?.deliveryPlusCode, 32);
    const deliveryLandmark = sanitizeText(req.body?.deliveryLandmark, 120);
    const buyerName =
      sanitizeText(req.body?.buyerName, 100) ||
      (caller.username ? `@${caller.username}` : 'Wholesale Buyer');

    const order: ServerPiOrder = {
      id: orderId,
      orderNumber,
      ...(cleanBatchId.length >= 4 && SAFE_ID_REGEX.test(cleanBatchId)
        ? { shipmentBatchId: cleanBatchId }
        : {}),
      buyerId: quote.buyerId,
      buyerName,
      farmerId: quote.farmerId,
      ...(serverListing?.farmerPiUid ? { farmerPiUid: serverListing.farmerPiUid } : {}),
      farmName: quote.farmName,
      listingId: quote.listingId,
      cropName: quote.cropName,
      quantityKg: quote.quantityKg,
      unitPricePi: quote.unitPricePi,
      totalPi,
      logisticsMode: quote.logisticsMode,
      ...(quote.logisticsMode === 'local_distributor' && distributorId ? { distributorId } : {}),
      ...(quote.logisticsMode === 'local_distributor' && distributorOwnerId
        ? { distributorOwnerId }
        : {}),
      distributorName,
      deliveryRegion,
      ...(pickupGhanaPostGps ? { pickupGhanaPostGps } : {}),
      ...(deliveryGhanaPostGps ? { deliveryGhanaPostGps } : {}),
      ...(deliveryPlusCode ? { deliveryPlusCode } : {}),
      ...(deliveryLandmark ? { deliveryLandmark } : {}),
      status: 'pending_pi_payment',
      piPaymentId: '',
      piTxId: '',
      escrowInspectionHours: quote.escrowInspectionHours,
      escrowReleaseCode,
      ...(caller.username ? { buyerPiUsername: caller.username } : {}),
      buyerPiUid: caller.uid,
      rfqChatId: chatId,
      rfqMessageId: messageId,
      fundingSlaHours: 24,
      dispatchSlaHours: 72,
      createdAtMs: nowMs,
      fundingDeadlineAtMs: nowMs + 24 * 3_600_000,
      updatedAtMs: nowMs,
    };

    const result = piStore.convertRfqQuoteToEscrow({
      chatId,
      messageId,
      callerUid: caller.uid,
      order,
      lastMessageText: `Converted RFQ to Escrow ${orderNumber}: ${quote.quantityKg.toLocaleString()} kg ${quote.cropName} @ ${quote.unitPricePi.toFixed(2)} π/kg`,
    });

    if (result.error) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }

    if (result.message && result.thread) {
      emitToParticipants(
        result.thread.participantAId,
        result.thread.participantBId,
        'message_updated',
        result.message
      );
      emitToParticipants(
        result.thread.participantAId,
        result.thread.participantBId,
        'thread_updated',
        result.thread
      );
    }

    void deliverTradeLifecycleNotification({
      recipients: [{ uid: order.farmerId, linkedUid: order.farmerPiUid }],
      excludeUids: [caller.uid],
      alertId: `order-${order.id}`,
      triggerKey: `order:created:${order.id}`,
      triggerType: 'order_escrow',
      title: `New RFQ Escrow Contract · ${order.orderNumber}`,
      body: `${order.buyerName} converted an accepted RFQ into ${order.orderNumber} (${order.quantityKg.toLocaleString()} kg ${order.cropName} · ${order.totalPi.toFixed(2)} π).`,
      url: '/#orders',
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        cropName: order.cropName,
        event: 'order_created',
      },
    });

    res.status(201).json(result);
  });

  // Distributor Ratings & Reviews endpoints for Pi Sandbox standalone sessions
  app.get('/api/reviews', (_req, res) => {
    const reviews = piStore.listReviews();
    res.json({ reviews });
  });

  app.post('/api/reviews', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi or Google authentication required to submit a review.' });
      return;
    }
    const callerUids = getCallerUids(caller);

    const orderId = sanitizeText(req.body?.orderId, 128);
    const orderNumber = sanitizeText(req.body?.orderNumber, 32);
    const distributorId = sanitizeText(req.body?.distributorId, 128);
    const distributorName = sanitizeText(req.body?.distributorName, 100);
    const farmerNameRaw = sanitizeText(req.body?.farmerName, 100);
    const farmerName =
      farmerNameRaw || (caller.piUsername ? `@${caller.piUsername}` : 'Verified Farmer');
    const deliveryRegion = sanitizeText(req.body?.deliveryRegion, 100);
    const comment = sanitizeText(req.body?.comment, 400);
    const ratingNum = Number(req.body?.rating);

    if (
      !SAFE_ID_REGEX.test(orderId) ||
      orderNumber.length < 4 ||
      !SAFE_ID_REGEX.test(distributorId) ||
      distributorName.length < 2 ||
      deliveryRegion.length < 2 ||
      comment.length < 3 ||
      !Number.isInteger(ratingNum) ||
      ratingNum < 1 ||
      ratingNum > 5
    ) {
      res.status(400).json({ error: 'Invalid review payload or rating bounds (1-5 stars, 3-400 chars).' });
      return;
    }

    const reviewId = `review-${orderId}`;
    if (!SAFE_ID_REGEX.test(reviewId)) {
      res.status(400).json({ error: 'Invalid order reference ID.' });
      return;
    }
    if (piStore.hasReview(reviewId)) {
      res.status(409).json({ error: 'A distributor review has already been submitted for this order.' });
      return;
    }

    const orderRecord =
      piStore.getOrder(orderId) ||
      (caller.authType === 'firebase' && caller.firebaseIdToken
        ? await fetchFirestoreOrderDoc(orderId, caller.firebaseIdToken)
        : null);
    if (!orderRecord) {
      res.status(404).json({ error: 'Delivered order not found for review verification.' });
      return;
    }
    if (!callerUids.includes(orderRecord.farmerId)) {
      res.status(403).json({ error: 'Forbidden: only the producing farmer on this order can rate the distributor.' });
      return;
    }
    if (orderRecord.status !== 'delivered' || orderRecord.logisticsMode !== 'local_distributor') {
      res.status(409).json({
        error: 'Distributor ratings can only be submitted after a local-distributor order is delivered.',
      });
      return;
    }
    if (
      orderRecord.orderNumber !== orderNumber ||
      orderRecord.distributorName.trim().toLowerCase() !== distributorName.trim().toLowerCase()
    ) {
      res.status(400).json({ error: 'Review order details do not match the delivered contract.' });
      return;
    }

    const review: ServerDistributorReview = {
      id: reviewId,
      orderId,
      orderNumber: orderRecord.orderNumber,
      distributorId: orderRecord.distributorId || distributorId,
      distributorName: orderRecord.distributorName,
      farmerId: caller.uid,
      farmerName,
      rating: ratingNum,
      comment,
      deliveryRegion: orderRecord.deliveryRegion || deliveryRegion,
      createdAtMs: Date.now(),
    };

    piStore.createReview(review);
    res.status(201).json({ review });
  });

  // Pi Sandbox / Mainnet Wholesale Order, QR Delivery & App-to-User (A2U) Settlement
  interface SettlementCaller {
    uid: string;
    authType: 'pi' | 'firebase';
    piUid?: string;
    piUsername?: string;
    email?: string;
    emailVerified?: boolean;
    firebaseIdToken?: string;
  }

  interface VerifiedFirebaseIdentity {
    uid: string;
    email?: string;
    emailVerified: boolean;
    expiresAt: number;
  }

  const BOOTSTRAP_ADMIN_EMAIL = 'abassgalakanje@gmail.com';
  const ENV_ADMIN_EMAILS = new Set(
    (process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  ENV_ADMIN_EMAILS.add(BOOTSTRAP_ADMIN_EMAIL);
  const ENV_ADMIN_PI_UIDS = new Set(
    (process.env.ADMIN_PI_UIDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const ENV_ADMIN_PI_USERNAMES = new Set(
    (process.env.ADMIN_PI_USERNAMES || '')
      .split(',')
      .map((s) => s.trim().replace(/^@+/, '').toLowerCase())
      .filter(Boolean)
  );

  const verifiedFirebaseTokens = new Map<string, VerifiedFirebaseIdentity>();
  const verifiedAdminCache = new Map<string, { isAdmin: boolean; expiresAt: number }>();
  let a2uQueueTail: Promise<void> = Promise.resolve();

  const runSerializedA2u = async <T>(task: () => Promise<T>): Promise<T> => {
    const prev = a2uQueueTail;
    let releaseQueue!: () => void;
    a2uQueueTail = new Promise<void>((resolve) => {
      releaseQueue = resolve;
    });
    await prev;
    try {
      return await task();
    } finally {
      releaseQueue();
    }
  };

  const looksLikeSignedChatToken = (token: string): boolean => {
    const parts = token.split('.');
    return parts.length === 2 && parts[0].length > 8 && parts[1].length > 20;
  };

  const verifyPiTokenString = async (token: string): Promise<VerifiedPiCaller | null> => {
    if (!token || token.length < 10 || token.length > 4096) {
      return null;
    }
    const signed = verifyChatToken(token);
    if (signed) return signed;

    const persisted = piStore.getPiSessionByToken(token);
    if (persisted) {
      return persisted;
    }

    // Never send a failed HMAC chatToken to external App Studio / Pi Platform APIs
    if (looksLikeSignedChatToken(token)) {
      return null;
    }

    const auth = await exchangePiAccessTokenWithAppStudio(token);
    if (!auth.ok) return null;
    piStore.savePiSessionToken(token, auth.uid, auth.username, Date.now() + 1000 * 60 * 60 * 6);
    return { uid: auth.uid, username: auth.username };
  };

  const verifyFirebaseIdToken = async (
    idToken: string
  ): Promise<Omit<VerifiedFirebaseIdentity, 'expiresAt'> | null> => {
    if (!FIREBASE_WEB_API_KEY || !idToken || idToken.length < 20 || idToken.length > 8192) {
      return null;
    }
    const digest = crypto.createHash('sha256').update(idToken).digest('hex');
    const now = Date.now();
    const cached = verifiedFirebaseTokens.get(digest);
    if (cached && cached.expiresAt > now) {
      return {
        uid: cached.uid,
        ...(cached.email ? { email: cached.email } : {}),
        emailVerified: cached.emailVerified,
      };
    }

    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
          FIREBASE_WEB_API_KEY
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
          signal: AbortSignal.timeout(3500),
        }
      );
      if (!lookupRes.ok) return null;
      const payload = (await lookupRes.json().catch(() => ({}))) as {
        users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
      };
      const userRec = payload?.users?.[0];
      const uid = typeof userRec?.localId === 'string' ? userRec.localId.trim() : '';
      if (!uid || !SAFE_ID_REGEX.test(uid)) return null;
      const email =
        typeof userRec?.email === 'string' ? userRec.email.trim().toLowerCase() : undefined;
      const emailVerified = userRec?.emailVerified === true;

      if (verifiedFirebaseTokens.size > 1000) {
        for (const [k, v] of verifiedFirebaseTokens.entries()) {
          if (v.expiresAt <= now) verifiedFirebaseTokens.delete(k);
        }
      }
      verifiedFirebaseTokens.set(digest, {
        uid,
        ...(email ? { email } : {}),
        emailVerified,
        expiresAt: now + 1000 * 60 * 30,
      });
      return {
        uid,
        ...(email ? { email } : {}),
        emailVerified,
      };
    } catch {
      return null;
    }
  };

  const requireSettlementCaller = async (
    req: express.Request
  ): Promise<SettlementCaller | null> => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) return null;

    const xPiTokenRaw = req.headers['x-pi-token'];
    const xPiToken = typeof xPiTokenRaw === 'string' ? xPiTokenRaw.trim() : '';
    const looksLikeJwt = bearer.startsWith('eyJ') && bearer.split('.').length === 3;

    // Fast path: locally verified HMAC chatToken requires zero external network calls
    if (!looksLikeJwt) {
      const signedCaller = verifyChatToken(bearer);
      if (signedCaller) {
        return {
          uid: signedCaller.uid,
          authType: 'pi',
          piUid: signedCaller.uid,
          piUsername: signedCaller.username,
        };
      }
    }

    const verifiedXPi = xPiToken ? await verifyPiTokenString(xPiToken) : null;

    // Route 3-segment JWTs directly to Firebase verification to avoid wasted external Pi auth calls.
    if (looksLikeJwt) {
      const fbIdentity = await verifyFirebaseIdToken(bearer);
      if (fbIdentity) {
        return {
          uid: fbIdentity.uid,
          authType: 'firebase',
          ...(fbIdentity.email ? { email: fbIdentity.email } : {}),
          emailVerified: fbIdentity.emailVerified,
          firebaseIdToken: bearer,
          ...(verifiedXPi ? { piUid: verifiedXPi.uid, piUsername: verifiedXPi.username } : {}),
        };
      }
      if (verifiedXPi) {
        return {
          uid: verifiedXPi.uid,
          authType: 'pi',
          piUid: verifiedXPi.uid,
          piUsername: verifiedXPi.username,
        };
      }
      return null;
    }

    // If X-Pi-Token already verified cleanly (and bearer was not a Firebase JWT), avoid a second external round trip
    if (verifiedXPi) {
      return {
        uid: verifiedXPi.uid,
        authType: 'pi',
        piUid: verifiedXPi.uid,
        piUsername: verifiedXPi.username,
      };
    }

    const piCaller = await verifyPiTokenString(bearer);
    if (piCaller) {
      return {
        uid: piCaller.uid,
        authType: 'pi',
        piUid: piCaller.uid,
        piUsername: piCaller.username,
      };
    }

    const fbIdentity = await verifyFirebaseIdToken(bearer);
    if (fbIdentity) {
      return {
        uid: fbIdentity.uid,
        authType: 'firebase',
        ...(fbIdentity.email ? { email: fbIdentity.email } : {}),
        emailVerified: fbIdentity.emailVerified,
        firebaseIdToken: bearer,
      };
    }

    return null;
  };

  const isAdminCaller = async (caller: SettlementCaller): Promise<boolean> => {
    if (
      caller.authType === 'firebase' &&
      caller.emailVerified === true &&
      caller.email &&
      ENV_ADMIN_EMAILS.has(caller.email.toLowerCase())
    ) {
      return true;
    }

    const candidatePiUid = caller.piUid || (caller.authType === 'pi' ? caller.uid : '');
    if (candidatePiUid && ENV_ADMIN_PI_UIDS.has(candidatePiUid)) {
      return true;
    }
    if (
      caller.piUsername &&
      ENV_ADMIN_PI_USERNAMES.has(caller.piUsername.trim().replace(/^@+/, '').toLowerCase())
    ) {
      return true;
    }

    if (
      caller.authType === 'firebase' &&
      caller.emailVerified === true &&
      caller.firebaseIdToken &&
      FIREBASE_APPLET_CONFIG.projectId &&
      FIREBASE_APPLET_CONFIG.firestoreDatabaseId
    ) {
      const now = Date.now();
      const cached = verifiedAdminCache.get(caller.uid);
      if (cached && cached.expiresAt > now) {
        return cached.isAdmin;
      }

      try {
        const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          FIREBASE_APPLET_CONFIG.projectId
        )}/databases/${encodeURIComponent(
          FIREBASE_APPLET_CONFIG.firestoreDatabaseId
        )}/documents/admins/${encodeURIComponent(caller.uid)}`;
        const adminDocRes = await fetch(docUrl, {
          method: 'GET',
          headers: { Authorization: `Bearer ${caller.firebaseIdToken}` },
        });
        const granted = adminDocRes.ok;
        verifiedAdminCache.set(caller.uid, {
          isAdmin: granted,
          expiresAt: now + (granted ? 1000 * 60 * 5 : 1000 * 60),
        });
        return granted;
      } catch {
        return false;
      }
    }

    return false;
  };

  const getCallerUids = (caller: SettlementCaller): string[] => {
    const out = [caller.uid];
    if (caller.piUid && caller.piUid !== caller.uid) {
      out.push(caller.piUid);
    }
    return out;
  };

  type FirestoreRestFields = Record<
    string,
    {
      stringValue?: unknown;
      integerValue?: unknown;
      doubleValue?: unknown;
      booleanValue?: unknown;
      timestampValue?: unknown;
    }
  >;

  const readFsStr = (fields: FirestoreRestFields | undefined, key: string): string => {
    const val = fields?.[key]?.stringValue;
    return typeof val === 'string' ? val.trim() : '';
  };

  const readFsNum = (fields: FirestoreRestFields | undefined, key: string): number => {
    const raw = fields?.[key]?.doubleValue ?? fields?.[key]?.integerValue;
    const num = Number(raw);
    return Number.isFinite(num) ? num : NaN;
  };

  const readFsTimestampMs = (
    fields: FirestoreRestFields | undefined,
    key: string
  ): number | undefined => {
    const raw = fields?.[key]?.timestampValue;
    if (typeof raw !== 'string') return undefined;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) && ms > 0 ? ms : undefined;
  };

  const fetchFirestoreDocFields = async (
    collection: string,
    docId: string,
    bearerToken?: string
  ): Promise<FirestoreRestFields | null> => {
    if (
      !FIREBASE_APPLET_CONFIG.projectId ||
      !FIREBASE_APPLET_CONFIG.firestoreDatabaseId ||
      !SAFE_ID_REGEX.test(docId)
    ) {
      return null;
    }
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        FIREBASE_APPLET_CONFIG.projectId
      )}/databases/${encodeURIComponent(
        FIREBASE_APPLET_CONFIG.firestoreDatabaseId
      )}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
      const headers: Record<string, string> = {};
      if (bearerToken) {
        headers.Authorization = `Bearer ${bearerToken}`;
      }
      const res = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      const payload = (await res.json().catch(() => null)) as {
        fields?: FirestoreRestFields;
      } | null;
      return payload?.fields && typeof payload.fields === 'object' ? payload.fields : null;
    } catch {
      return null;
    }
  };

  const fetchFirestoreOrderDoc = async (
    orderId: string,
    firebaseIdToken: string
  ): Promise<ServerPiOrder | null> => {
    const fields = await fetchFirestoreDocFields('orders', orderId, firebaseIdToken);
    if (!fields) return null;
    const buyerId = readFsStr(fields, 'buyerId');
    const farmerId = readFsStr(fields, 'farmerId');
    const listingId = readFsStr(fields, 'listingId');
    const orderNumber = readFsStr(fields, 'orderNumber');
    const status = readFsStr(fields, 'status');
    const quantityKg = readFsNum(fields, 'quantityKg');
    const unitPricePi = readFsNum(fields, 'unitPricePi');
    const totalPi = readFsNum(fields, 'totalPi');
    if (
      !buyerId ||
      !farmerId ||
      !listingId ||
      !orderNumber ||
      !status ||
      !Number.isFinite(quantityKg) ||
      !Number.isFinite(unitPricePi) ||
      !Number.isFinite(totalPi)
    ) {
      return null;
    }
    const distributorId = readFsStr(fields, 'distributorId');
    const distributorOwnerId = readFsStr(fields, 'distributorOwnerId');
    const farmerPiUid = readFsStr(fields, 'farmerPiUid');
    const buyerPiUid = readFsStr(fields, 'buyerPiUid');
    const paymentMode = readFsStr(fields, 'paymentMode');
    const piPaymentId = readFsStr(fields, 'piPaymentId');
    const piTxId = readFsStr(fields, 'piTxId');
    const escrowInspectionHours = readFsNum(fields, 'escrowInspectionHours');
    const fundingSlaHours = readFsNum(fields, 'fundingSlaHours');
    const dispatchSlaHours = readFsNum(fields, 'dispatchSlaHours');
    const createdAtMs = readFsTimestampMs(fields, 'createdAt');
    const escrowFundedAtMs = readFsTimestampMs(fields, 'escrowFundedAt');
    const dispatchedAtMs = readFsTimestampMs(fields, 'dispatchedAt');
    const escrowClosedAtMs = readFsTimestampMs(fields, 'escrowClosedAt');
    const slaEnforcedAtMs = readFsTimestampMs(fields, 'slaEnforcedAt');
    const slaOutcomeRaw = readFsStr(fields, 'slaOutcome');
    const slaOutcome =
      slaOutcomeRaw === 'auto_cancelled_unpaid' ||
      slaOutcomeRaw === 'auto_refunded_dispatch_overdue' ||
      slaOutcomeRaw === 'auto_released_inspection_expired'
        ? slaOutcomeRaw
        : undefined;
    return {
      id: orderId,
      orderNumber,
      buyerId,
      buyerName: readFsStr(fields, 'buyerName') || 'Wholesale Buyer',
      farmerId,
      ...(farmerPiUid ? { farmerPiUid } : {}),
      farmName: readFsStr(fields, 'farmName') || 'Partner Farm',
      listingId,
      cropName: readFsStr(fields, 'cropName') || 'Produce',
      quantityKg,
      unitPricePi,
      totalPi,
      logisticsMode:
        readFsStr(fields, 'logisticsMode') === 'farm_pickup'
          ? 'farm_pickup'
          : 'local_distributor',
      ...(distributorId ? { distributorId } : {}),
      ...(distributorOwnerId ? { distributorOwnerId } : {}),
      distributorName: readFsStr(fields, 'distributorName') || 'Local Distributor',
      deliveryRegion: readFsStr(fields, 'deliveryRegion') || 'International Corridor',
      status,
      piPaymentId,
      piTxId,
      ...(paymentMode ? { paymentMode } : {}),
      ...(buyerPiUid ? { buyerPiUid } : {}),
      ...(Number.isFinite(escrowInspectionHours) && escrowInspectionHours > 0
        ? { escrowInspectionHours }
        : {}),
      ...(Number.isFinite(fundingSlaHours) && fundingSlaHours > 0 ? { fundingSlaHours } : {}),
      ...(Number.isFinite(dispatchSlaHours) && dispatchSlaHours > 0 ? { dispatchSlaHours } : {}),
      ...(createdAtMs ? { createdAtMs } : {}),
      ...(escrowFundedAtMs ? { escrowFundedAtMs } : {}),
      ...(dispatchedAtMs ? { dispatchedAtMs } : {}),
      ...(escrowClosedAtMs ? { escrowClosedAtMs } : {}),
      ...(slaOutcome ? { slaOutcome } : {}),
      ...(slaEnforcedAtMs ? { slaEnforcedAtMs } : {}),
      updatedAtMs: escrowClosedAtMs || dispatchedAtMs || escrowFundedAtMs || createdAtMs || Date.now(),
    };
  };

  const DEFAULT_FUNDING_SLA_HOURS = 24;
  const DEFAULT_DISPATCH_SLA_HOURS = 72;
  const FARM_PICKUP_GRACE_HOURS = 48;
  const SLA_HOUR_MS = 3_600_000;

  const evaluateServerOrderSla = (
    order: ServerPiOrder,
    nowMs = Date.now()
  ): {
    stage: 'funding_window' | 'dispatch_window' | 'inspection_window' | 'dispute_hold' | 'closed';
    breached: boolean;
    recommendedAction: 'none' | 'auto_cancel_unpaid' | 'sla_refund_buyer' | 'sla_release_producer';
    deadlineAtMs?: number;
  } => {
    if (['delivered', 'refunded', 'cancelled'].includes(order.status)) {
      return { stage: 'closed', breached: false, recommendedAction: 'none' };
    }
    if (order.status === 'disputed') {
      return { stage: 'dispute_hold', breached: false, recommendedAction: 'none' };
    }
    const fundingHours =
      typeof order.fundingSlaHours === 'number' &&
      Number.isFinite(order.fundingSlaHours) &&
      order.fundingSlaHours > 0
        ? order.fundingSlaHours
        : DEFAULT_FUNDING_SLA_HOURS;
    const dispatchHours =
      typeof order.dispatchSlaHours === 'number' &&
      Number.isFinite(order.dispatchSlaHours) &&
      order.dispatchSlaHours > 0
        ? order.dispatchSlaHours
        : DEFAULT_DISPATCH_SLA_HOURS;
    const inspectionHours =
      typeof order.escrowInspectionHours === 'number' &&
      Number.isFinite(order.escrowInspectionHours) &&
      order.escrowInspectionHours > 0
        ? order.escrowInspectionHours
        : 48;

    if (order.status === 'pending_pi_payment') {
      const baseMs = order.createdAtMs || order.updatedAtMs || nowMs;
      const deadlineAtMs = order.fundingDeadlineAtMs || baseMs + fundingHours * SLA_HOUR_MS;
      const breached = nowMs >= deadlineAtMs;
      return {
        stage: 'funding_window',
        breached,
        recommendedAction: breached ? 'auto_cancel_unpaid' : 'none',
        deadlineAtMs,
      };
    }

    if (order.status === 'escrow_funded' && order.logisticsMode === 'local_distributor') {
      const baseMs = order.escrowFundedAtMs || order.updatedAtMs || nowMs;
      const deadlineAtMs = order.dispatchDeadlineAtMs || baseMs + dispatchHours * SLA_HOUR_MS;
      const breached = nowMs >= deadlineAtMs;
      return {
        stage: 'dispatch_window',
        breached,
        recommendedAction: breached ? 'sla_refund_buyer' : 'none',
        deadlineAtMs,
      };
    }

    if (
      order.status === 'in_transit' ||
      (order.status === 'escrow_funded' && order.logisticsMode === 'farm_pickup')
    ) {
      const isFarmPickup =
        order.logisticsMode === 'farm_pickup' && order.status === 'escrow_funded';
      const baseMs = isFarmPickup
        ? order.escrowFundedAtMs || order.updatedAtMs || nowMs
        : order.dispatchedAtMs || order.escrowFundedAtMs || order.updatedAtMs || nowMs;
      const totalHours = isFarmPickup
        ? inspectionHours + FARM_PICKUP_GRACE_HOURS
        : inspectionHours;
      const deadlineAtMs = order.inspectionDeadlineAtMs || baseMs + totalHours * SLA_HOUR_MS;
      const breached = nowMs >= deadlineAtMs;
      return {
        stage: 'inspection_window',
        breached,
        recommendedAction: breached ? 'sla_release_producer' : 'none',
        deadlineAtMs,
      };
    }

    return { stage: 'closed', breached: false, recommendedAction: 'none' };
  };

  const fetchFirestoreListingDoc = async (
    listingId: string,
    bearerToken?: string
  ): Promise<ServerPiListing | null> => {
    const fields = await fetchFirestoreDocFields('listings', listingId, bearerToken);
    if (!fields) return null;
    const farmerId = readFsStr(fields, 'farmerId');
    const cropName = readFsStr(fields, 'cropName');
    const farmName = readFsStr(fields, 'farmName');
    const statusRaw = readFsStr(fields, 'status');
    const pricePerKgPi = readFsNum(fields, 'pricePerKgPi');
    const moqKg = readFsNum(fields, 'moqKg');
    const availableKg = readFsNum(fields, 'availableKg');
    if (
      !farmerId ||
      !cropName ||
      !Number.isFinite(pricePerKgPi) ||
      !Number.isFinite(moqKg) ||
      !Number.isFinite(availableKg)
    ) {
      return null;
    }
    const farmerPiUid = readFsStr(fields, 'farmerPiUid');
    const farmerPiUsername = readFsStr(fields, 'farmerPiUsername');
    const status: ServerPiListing['status'] =
      statusRaw === 'paused' ? 'paused' : statusRaw === 'sold_out' ? 'sold_out' : 'active';
    return {
      id: listingId,
      farmerId,
      ...(farmerPiUid ? { farmerPiUid } : {}),
      ...(farmerPiUsername ? { farmerPiUsername } : {}),
      farmName: farmName || 'Partner Farm',
      cropName,
      category: readFsStr(fields, 'category') || 'Grains & Cereals',
      qualityGrade: readFsStr(fields, 'qualityGrade') || 'Standard Bulk',
      pricePerKgPi,
      moqKg,
      availableKg,
      harvestDate: readFsStr(fields, 'harvestDate') || '2026-01-01',
      region: readFsStr(fields, 'region') || 'Ghana',
      imageKey: readFsStr(fields, 'imageKey') || 'maize',
      packagingNotes: readFsStr(fields, 'packagingNotes') || '',
      status,
      createdAtMs: Date.now(),
    };
  };

  const callerIsOrgMatchedFirestoreDistributor = async (
    caller: SettlementCaller,
    order: ServerPiOrder
  ): Promise<boolean> => {
    if (order.logisticsMode !== 'local_distributor' || !order.distributorName) {
      return false;
    }
    const piProfile = piStore.getPiProfile(caller.uid);
    if (
      piProfile?.role === 'distributor' &&
      piProfile.organization.trim().toLowerCase() === order.distributorName.trim().toLowerCase()
    ) {
      return true;
    }
    if (caller.authType === 'firebase' && caller.firebaseIdToken) {
      const userFields = await fetchFirestoreDocFields('users', caller.uid, caller.firebaseIdToken);
      if (userFields) {
        const role = readFsStr(userFields, 'role');
        const org = readFsStr(userFields, 'organization').toLowerCase();
        if (role === 'distributor' && org === order.distributorName.trim().toLowerCase()) {
          return true;
        }
      }
    }
    return false;
  };

  const callerMatchesPiUid = async (
    caller: SettlementCaller,
    targetUid: unknown
  ): Promise<boolean> => {
    const cleanTarget = typeof targetUid === 'string' ? targetUid.trim() : '';
    if (!cleanTarget) return true;
    if (caller.uid === cleanTarget || caller.piUid === cleanTarget) return true;
    return isAdminCaller(caller);
  };

  const truncateUtf8Bytes = (input: string, maxBytes: number): string => {
    if (Buffer.byteLength(input, 'utf8') <= maxBytes) return input;
    let out = '';
    for (const ch of input) {
      const candidate = out + ch;
      if (Buffer.byteLength(candidate, 'utf8') > maxBytes) break;
      out = candidate;
    }
    return out.trim();
  };

  const recordPiPaymentPayload = (
    payload: unknown,
    fallbackTxid?: string
  ): ServerVerifiedPiPayment | null => {
    const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    if (!obj) return null;
    const paymentId = typeof obj.identifier === 'string' ? obj.identifier.trim() : '';
    if (!SAFE_ID_REGEX.test(paymentId)) return null;
    const txObj =
      obj.transaction && typeof obj.transaction === 'object'
        ? (obj.transaction as { txid?: unknown })
        : null;
    const txidRaw = typeof txObj?.txid === 'string' ? txObj.txid.trim() : fallbackTxid || '';
    if (!txidRaw || !SAFE_ID_REGEX.test(txidRaw)) return null;
    const metaObj =
      obj.metadata && typeof obj.metadata === 'object'
        ? (obj.metadata as { orderId?: unknown; sandbox?: unknown })
        : null;
    const statusObj =
      obj.status && typeof obj.status === 'object'
        ? (obj.status as {
            developer_completed?: unknown;
            transaction_verified?: unknown;
            cancelled?: unknown;
            user_cancelled?: unknown;
          })
        : null;
    const orderId =
      typeof metaObj?.orderId === 'string' && SAFE_ID_REGEX.test(metaObj.orderId.trim())
        ? metaObj.orderId.trim()
        : undefined;
    const userUid =
      typeof obj.user_uid === 'string' && SAFE_ID_REGEX.test(obj.user_uid.trim())
        ? obj.user_uid.trim()
        : undefined;
    const parsedAmount = parsePiAmount(obj.amount);
    const amountPi = parsedAmount !== null ? parsedAmount : undefined;
    const authNetwork = detectAuthoritativePiNetwork(obj);
    const network: 'sandbox' | 'mainnet' =
      authNetwork ??
      (typeof metaObj?.sandbox === 'boolean'
        ? metaObj.sandbox
          ? 'sandbox'
          : 'mainnet'
        : getPiNetworkStatus().sandbox
        ? 'sandbox'
        : 'mainnet');
    const verified =
      !statusObj?.cancelled &&
      !statusObj?.user_cancelled &&
      statusObj?.developer_completed !== false &&
      statusObj?.transaction_verified !== false;

    const record: ServerVerifiedPiPayment = {
      paymentId,
      txid: txidRaw,
      ...(orderId ? { orderId } : {}),
      ...(userUid ? { userUid } : {}),
      ...(amountPi !== undefined ? { amountPi } : {}),
      network,
      verified,
      completedAtMs: Date.now(),
    };
    piStore.recordVerifiedPayment(record);
    return record;
  };

  const verifyCompletedEscrowPayment = async (params: {
    paymentId: string;
    txid: string;
    orderId: string;
    expectedAmountPi: number;
    caller: SettlementCaller;
  }): Promise<{
    ok: boolean;
    statusCode?: number;
    error?: string;
    payment?: ServerVerifiedPiPayment;
  }> => {
    const cleanPaymentId = params.paymentId.trim();
    const cleanTxid = params.txid.trim();
    if (
      !cleanPaymentId ||
      !cleanTxid ||
      !SAFE_ID_REGEX.test(cleanPaymentId) ||
      !SAFE_ID_REGEX.test(cleanTxid) ||
      cleanPaymentId.startsWith('PI-PREVIEW-') ||
      cleanTxid.startsWith('PREVIEW-ESCROW-')
    ) {
      return {
        ok: false,
        statusCode: 400,
        error: 'A valid verified Pi Network paymentId and txid are required to fund escrow. Preview payments are not permitted.',
      };
    }

    let cached = piStore.getVerifiedPayment(cleanPaymentId);
    if (!cached || !cached.verified) {
      const piApiKey = resolvePiApiKey();
      if (!piApiKey) {
        return {
          ok: false,
          statusCode: 503,
          error: 'Server PI_API_KEY is not configured to verify Pi escrow settlement.',
        };
      }

      try {
        const inspectRes = await fetch(
          `${PI_API_BASE}/payments/${encodeURIComponent(cleanPaymentId)}`,
          {
            method: 'GET',
            headers: { Authorization: `Key ${piApiKey}` },
          }
        );
        const info = (await inspectRes.json().catch(() => ({}))) as {
          identifier?: unknown;
          direction?: unknown;
          amount?: unknown;
          user_uid?: unknown;
          metadata?: { orderId?: unknown; sandbox?: unknown };
          transaction?: { txid?: unknown } | null;
          status?: {
            developer_completed?: unknown;
            transaction_verified?: unknown;
            cancelled?: unknown;
            user_cancelled?: unknown;
          };
          message?: string;
        };
        if (!inspectRes.ok || !info?.identifier) {
          return {
            ok: false,
            statusCode: inspectRes.status >= 400 ? inspectRes.status : 502,
            error: info?.message || 'Unable to verify Pi escrow payment against Pi Network.',
          };
        }
        if (info.direction === 'app_to_user') {
          return {
            ok: false,
            statusCode: 400,
            error: 'App-to-User payout cannot be used to fund buyer escrow.',
          };
        }
        if (
          info.status?.cancelled ||
          info.status?.user_cancelled ||
          info.status?.developer_completed !== true ||
          info.status?.transaction_verified !== true
        ) {
          return {
            ok: false,
            statusCode: 409,
            error: 'Pi payment is not verified and completed on the Pi blockchain yet.',
          };
        }
        const recorded = recordPiPaymentPayload(info, cleanTxid);
        if (!recorded || !recorded.verified) {
          return {
            ok: false,
            statusCode: 409,
            error: 'Pi payment verification failed.',
          };
        }
        cached = recorded;
      } catch (err) {
        return {
          ok: false,
          statusCode: 502,
          error: err instanceof Error ? err.message : 'Unable to reach Pi Network verification API.',
        };
      }
    }

    if (cached.txid && cached.txid !== cleanTxid) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Submitted txid does not match the verified Pi blockchain transaction.',
      };
    }
    const expectedNetwork: 'mainnet' = 'mainnet';
    if (cached.network !== expectedNetwork) {
      return {
        ok: false,
        statusCode: 409,
        error: `Pi payment network mismatch: payment was verified on ${cached.network}, but this app accepts Pi Mainnet payments only.`,
      };
    }
    if (cached.orderId && cached.orderId !== params.orderId) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Pi payment orderId metadata does not match this wholesale contract.',
      };
    }
    if (
      typeof cached.amountPi === 'number' &&
      Math.abs(cached.amountPi - params.expectedAmountPi) > 0.01
    ) {
      return {
        ok: false,
        statusCode: 400,
        error: `Pi payment amount (${cached.amountPi} π) does not match order total (${params.expectedAmountPi} π).`,
      };
    }
    if (!(await callerMatchesPiUid(params.caller, cached.userUid))) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Forbidden: Pi escrow payment belongs to a different Pi account.',
      };
    }

    return { ok: true, payment: cached };
  };

  const findProducerForUids = (uids: string[]): ServerPiProducer | undefined => {
    for (const uid of uids) {
      const owned = piStore.listProducersByOwner(uid);
      if (owned.length > 0) {
        return owned.find((p) => p.verificationStatus === 'verified') || owned[0];
      }
    }
    return undefined;
  };

  // Authenticated Product / Certificate / Dispute / Proof-of-Delivery Upload & Serving
  app.post('/api/uploads', express.json({ limit: '6mb' }), async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi or Google sign-in required to upload documents and photos.' });
      return;
    }

    const rawBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64.trim() : '';
    const purposeRaw = typeof req.body?.purpose === 'string' ? req.body.purpose.trim() : 'harvest_photo';
    const purpose: UploadPurpose = VALID_UPLOAD_PURPOSES.has(purposeRaw as UploadPurpose)
      ? (purposeRaw as UploadPurpose)
      : 'harvest_photo';

    if (!rawBase64 || rawBase64.length > 6_000_000) {
      res.status(400).json({ error: 'Invalid or oversized file payload (max 4 MB).' });
      return;
    }

    const stripped = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
    if (!/^[A-Za-z0-9+/=\s]+$/.test(stripped)) {
      res.status(400).json({ error: 'Malformed base64 media payload.' });
      return;
    }

    const binary = Buffer.from(stripped, 'base64');
    if (binary.length === 0 || binary.length > MAX_UPLOAD_RAW_BYTES) {
      res.status(400).json({ error: 'File must be between 1 byte and 4 MB.' });
      return;
    }

    const detected = detectBinaryMagicType(binary);
    if (!detected) {
      res.status(400).json({
        error: 'Unsupported or invalid file signature. Only JPEG, PNG, WEBP images and PDF certificates are permitted.',
      });
      return;
    }

    if (
      (purpose === 'harvest_photo' || purpose === 'pod_photo') &&
      detected.mimeType === 'application/pdf'
    ) {
      res.status(400).json({ error: 'Photos must be JPEG, PNG, or WEBP image files.' });
      return;
    }

    if (purpose === 'pod_signature' && detected.mimeType !== 'image/png') {
      res.status(400).json({ error: 'Proof-of-delivery signatures must be PNG raster captures.' });
      return;
    }

    const idHex = crypto.randomBytes(12).toString('hex');
    const id = `upl_${idHex}`;
    const fileNameOnDisk = `${id}.${detected.ext}`;
    const targetPath = path.resolve(uploadsDir, fileNameOnDisk);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload storage path.' });
      return;
    }

    try {
      fs.writeFileSync(targetPath, binary, { flag: 'wx' });
    } catch {
      res.status(500).json({ error: 'Unable to persist uploaded file cleanly.' });
      return;
    }

    const nowMs = Date.now();
    const url = `/api/uploads/${fileNameOnDisk}`;
    const cleanName = sanitizeDisplayFileName(req.body?.fileName, detected.ext);
    const sha256 = crypto.createHash('sha256').update(binary).digest('hex');

    piStore.saveUploadedMedia(
      {
        id,
        ownerId: caller.uid,
        url,
        name: cleanName,
        mimeType: detected.mimeType,
        sizeBytes: binary.length,
        sha256,
        purpose,
        fileNameOnDisk,
        uploadedAtMs: nowMs,
      },
      binary
    );

    const attachment: MediaAttachment = {
      id,
      url,
      name: cleanName,
      mimeType: detected.mimeType,
      sizeBytes: binary.length,
      uploadedAtMs: nowMs,
    };

    res.status(201).json({ attachment });
  });

  app.get('/api/uploads/:fileName', async (req, res) => {
    const fileName = typeof req.params?.fileName === 'string' ? req.params.fileName.trim() : '';
    if (!SAFE_UPLOAD_FILENAME_REGEX.test(fileName)) {
      res.status(400).json({ error: 'Invalid upload reference.' });
      return;
    }

    const meta = piStore.getUploadedMediaByFileName(fileName);
    if (meta?.purpose === 'kyc_license') {
      const caller = await requireSettlementCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Sign in as the partner owner or an administrator to inspect KYC documents.' });
        return;
      }
      if (caller.uid !== meta.ownerId && !(await isAdminCaller(caller))) {
        res.status(403).json({ error: 'Forbidden: KYC registration licenses are restricted to the owner and compliance desk.' });
        return;
      }
    }

    const targetPath = path.resolve(uploadsDir, fileName);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload reference.' });
      return;
    }

    const ext = fileName.split('.').pop()?.toLowerCase();
    const fallbackMime =
      ext === 'jpg'
        ? 'image/jpeg'
        : ext === 'png'
        ? 'image/png'
        : ext === 'webp'
        ? 'image/webp'
        : 'application/pdf';
    const contentType = meta?.mimeType || fallbackMime;

    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Cache-Control',
      meta?.purpose === 'kyc_license' ? 'private, no-store' : 'private, max-age=31536000, immutable'
    );
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.type(contentType);

    if (fs.existsSync(targetPath)) {
      res.sendFile(targetPath);
      return;
    }

    const blobRecord = piStore.getUploadedBlobByFileName(fileName);
    if (!blobRecord) {
      res.status(404).json({ error: 'Uploaded file not found.' });
      return;
    }

    // Best-effort rehydrate local disk cache from durable SQLite BLOB storage
    try {
      fs.writeFileSync(targetPath, blobRecord.binary, { flag: 'wx' });
    } catch {
      // Safe to serve directly from SQLite buffer if file already written concurrently
    }
    res.send(blobRecord.binary);
  });

  const VALID_ORDER_STATUSES = new Set([
    'pending_pi_payment',
    'escrow_funded',
    'in_transit',
    'disputed',
    'delivered',
    'refunded',
    'cancelled',
  ]);

  const executePiA2uTransfer = async (params: {
    orderId: string;
    orderNumber: string;
    sourcePaymentId: string;
    direction: A2uDirection;
    amountPi: number;
    recipientUid?: string;
    memo?: string;
    itemName?: string;
    quantityKg?: number;
    farmName?: string;
    thumbnailUrl?: string;
  }): Promise<SettledA2uPayout> => {
    const { orderId, orderNumber, sourcePaymentId, direction } = params;
    const roundedAmount = Number(params.amountPi.toFixed(4));

    const existingForOrder = piStore.getA2uPayoutByOrderId(orderId);
    if (existingForOrder) {
      if (existingForOrder.direction !== direction) {
        const conflictErr = new Error(
          `Order ${orderNumber} has already been settled via ${existingForOrder.direction}.`
        );
        (conflictErr as { statusCode?: number }).statusCode = 409;
        throw conflictErr;
      }
      return existingForOrder;
    }

    const existingBySource = piStore.getA2uPayoutBySourcePaymentId(sourcePaymentId);
    if (existingBySource) {
      if (existingBySource.direction === direction) {
        return existingBySource;
      }
      const replayErr = new Error(
        `Source escrow payment ${sourcePaymentId} has already been settled via ${existingBySource.direction}.`
      );
      (replayErr as { statusCode?: number }).statusCode = 409;
      throw replayErr;
    }

    const piApiKey = resolvePiApiKey();
    if (!piApiKey) {
      const cfgErr = new Error(
        'Server PI_API_KEY is not configured. Configure Pi API credentials to execute A2U payouts.'
      );
      (cfgErr as { statusCode?: number }).statusCode = 503;
      throw cfgErr;
    }

    const walletSeed = resolvePiWalletSeed();
    if (!walletSeed || !isValidStellarSecretChecksum(walletSeed)) {
      const seedErr = new Error(
        'Server PI_WALLET_PRIVATE_SEED is not configured with a valid Pi App Wallet seed (56-char Stellar secret starting with S). Add it to server Secrets to enable live Pi A2U payouts & refunds.'
      );
      (seedErr as { statusCode?: number }).statusCode = 503;
      throw seedErr;
    }

    // Fail closed: verify the original User-to-App escrow payment against Pi Network first
    const u2aRes = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(sourcePaymentId)}`, {
      method: 'GET',
      headers: { Authorization: `Key ${piApiKey}` },
    });
    const u2aInfo = (await u2aRes.json().catch(() => ({}))) as {
      identifier?: string;
      user_uid?: string;
      amount?: number;
      direction?: string;
      metadata?: { orderId?: string };
      status?: {
        developer_completed?: boolean;
        transaction_verified?: boolean;
        cancelled?: boolean;
        user_cancelled?: boolean;
      };
      message?: string;
    };
    if (!u2aRes.ok || !u2aInfo?.identifier) {
      const verifyErr = new Error(
        u2aInfo?.message || 'Unable to verify original Pi escrow payment before initiating A2U settlement.'
      );
      (verifyErr as { statusCode?: number }).statusCode = u2aRes.status >= 400 ? u2aRes.status : 502;
      throw verifyErr;
    }
    if (u2aInfo.direction === 'app_to_user') {
      const dirErr = new Error('Source payment cannot itself be an App-to-User payment.');
      (dirErr as { statusCode?: number }).statusCode = 400;
      throw dirErr;
    }
    if (
      u2aInfo.status?.cancelled ||
      u2aInfo.status?.user_cancelled ||
      !u2aInfo.status?.developer_completed ||
      !u2aInfo.status?.transaction_verified
    ) {
      const stateErr = new Error(
        'Original Pi escrow payment is not verified and completed on the Pi blockchain yet.'
      );
      (stateErr as { statusCode?: number }).statusCode = 409;
      throw stateErr;
    }
    if (
      typeof u2aInfo.metadata?.orderId === 'string' &&
      u2aInfo.metadata.orderId.trim() &&
      u2aInfo.metadata.orderId.trim() !== orderId
    ) {
      const mismatchErr = new Error(
        'Source Pi payment orderId metadata does not match the target wholesale contract.'
      );
      (mismatchErr as { statusCode?: number }).statusCode = 400;
      throw mismatchErr;
    }
    if (
      typeof u2aInfo.amount !== 'number' ||
      Math.abs(u2aInfo.amount - roundedAmount) > 0.01
    ) {
      const amtErr = new Error(
        `A2U payout amount (${roundedAmount} π) does not match verified escrow deposit (${u2aInfo.amount} π).`
      );
      (amtErr as { statusCode?: number }).statusCode = 400;
      throw amtErr;
    }

    let resolvedRecipientUid = '';
    if (direction === 'buyer_refund') {
      resolvedRecipientUid =
        typeof u2aInfo.user_uid === 'string' && SAFE_ID_REGEX.test(u2aInfo.user_uid.trim())
          ? u2aInfo.user_uid.trim()
          : '';
      if (!resolvedRecipientUid) {
        const uidErr = new Error(
          'Unable to determine the original buyer Pi UID from the verified escrow payment.'
        );
        (uidErr as { statusCode?: number }).statusCode = 400;
        throw uidErr;
      }
    } else {
      resolvedRecipientUid =
        typeof params.recipientUid === 'string' && SAFE_ID_REGEX.test(params.recipientUid.trim())
          ? params.recipientUid.trim()
          : '';
      if (!resolvedRecipientUid) {
        const uidErr = new Error(
          'Producer verified Pi UID is required to send live Pi A2U payout. Ask the farmer to connect their Pi account in Profile / Escrow details.'
        );
        (uidErr as { statusCode?: number }).statusCode = 400;
        throw uidErr;
      }
    }

    const rawMemo =
      sanitizeText(params.memo, 120) ||
      (direction === 'buyer_refund'
        ? `AgricPi Refund ${orderNumber}`
        : `AgricPi Payout ${orderNumber}`);
    const cleanMemo =
      truncateUtf8Bytes(rawMemo, 28) || truncateUtf8Bytes(`AgricPi ${orderNumber}`, 28);

    const appUrl = resolveAppUrl();
    const safeItemName = sanitizeText(params.itemName, 100);
    const safeFarmName = sanitizeText(params.farmName, 100);
    const safeQtyKg =
      typeof params.quantityKg === 'number' && Number.isFinite(params.quantityKg) && params.quantityKg > 0
        ? params.quantityKg
        : undefined;
    const resolveSafeThumbnailUrl = (candidate?: string): string | undefined => {
      const raw = typeof candidate === 'string' ? candidate.trim() : '';
      if (raw) {
        if (raw.startsWith('/uploads/') || raw.startsWith('/icons/')) {
          return appUrl ? `${appUrl}${raw}` : undefined;
        }
        try {
          const parsed = new URL(raw);
          if (parsed.protocol === 'https:') {
            return parsed.toString();
          }
        } catch {
          // Ignore malformed thumbnail URL
        }
      }
      return appUrl ? `${appUrl}/icons/icon-192.png` : undefined;
    };
    const thumbnailUrl = resolveSafeThumbnailUrl(params.thumbnailUrl);
    const a2uMetadata: Record<string, unknown> = {
      appName: 'Agric on Pi',
      orderId,
      orderNumber,
      sourcePaymentId,
      direction,
      transactionType: direction === 'buyer_refund' ? 'refund' : 'payout',
      network: 'Pi Network',
      escrowSettlement: true,
      ...(appUrl
        ? {
            appUrl,
            orderUrl: `${appUrl}/#orders?order=${encodeURIComponent(orderId)}`,
          }
        : {}),
      ...(safeItemName ? { itemName: safeItemName } : {}),
      ...(safeQtyKg !== undefined ? { quantityKg: safeQtyKg } : {}),
      ...(safeFarmName ? { farmName: safeFarmName } : {}),
      ...(thumbnailUrl ? { thumbnailUrl } : {}),
    };

    return runSerializedA2u<SettledA2uPayout>(async () => {
      // Re-check idempotency after acquiring queue lock
      const cachedAfterLock = piStore.getA2uPayoutByOrderId(orderId);
      if (cachedAfterLock) {
        if (cachedAfterLock.direction !== direction) {
          const err = new Error(
            `Order ${orderNumber} has already been settled via ${cachedAfterLock.direction}.`
          );
          (err as { statusCode?: number }).statusCode = 409;
          throw err;
        }
        return cachedAfterLock;
      }

      const piClient = new PiNetwork(piApiKey, walletSeed);

      // Clear or resume any incomplete A2U server payment so Pi Network does not block createPayment()
      try {
        const rawIncomplete = (await piClient.getIncompleteServerPayments()) as unknown;
        const incompleteList: Array<{
          identifier?: string;
          user_uid?: string;
          amount?: number;
          metadata?: { orderId?: string; direction?: string };
          transaction?: { txid?: string } | null;
          status?: {
            developer_completed?: boolean;
            cancelled?: boolean;
            user_cancelled?: boolean;
          };
        }> = Array.isArray(rawIncomplete)
          ? rawIncomplete
          : Array.isArray(
              (rawIncomplete as { incomplete_server_payments?: unknown[] })
                ?.incomplete_server_payments
            )
          ? (
              rawIncomplete as {
                incomplete_server_payments: Array<{
                  identifier?: string;
                  user_uid?: string;
                  amount?: number;
                  metadata?: { orderId?: string; direction?: string };
                  transaction?: { txid?: string } | null;
                  status?: {
                    developer_completed?: boolean;
                    cancelled?: boolean;
                    user_cancelled?: boolean;
                  };
                }>;
              }
            ).incomplete_server_payments
          : [];

        for (const inc of incompleteList) {
          const incId = typeof inc?.identifier === 'string' ? inc.identifier.trim() : '';
          if (!incId) continue;
          const incTxid =
            typeof inc?.transaction?.txid === 'string' ? inc.transaction.txid.trim() : '';
          const matchesTarget =
            inc?.metadata?.orderId === orderId && inc?.metadata?.direction === direction;

          if (matchesTarget && !inc?.status?.cancelled && !inc?.status?.user_cancelled) {
            if (incTxid) {
              await piClient.completePayment(incId, incTxid);
              const resumed: SettledA2uPayout = {
                paymentId: incId,
                txid: incTxid,
                direction,
                recipientUid: resolvedRecipientUid,
                amountPi: roundedAmount,
                status: 'completed',
                settledAtMs: Date.now(),
              };
              piStore.recordA2uPayout(orderId, sourcePaymentId, resumed);
              return resumed;
            }
            if (
              inc.user_uid === resolvedRecipientUid &&
              typeof inc.amount === 'number' &&
              Math.abs(inc.amount - roundedAmount) <= 0.01
            ) {
              const submittedTxid = await piClient.submitPayment(incId);
              await piClient.completePayment(incId, submittedTxid);
              const resumed: SettledA2uPayout = {
                paymentId: incId,
                txid: submittedTxid,
                direction,
                recipientUid: resolvedRecipientUid,
                amountPi: roundedAmount,
                status: 'completed',
                settledAtMs: Date.now(),
              };
              piStore.recordA2uPayout(orderId, sourcePaymentId, resumed);
              return resumed;
            }
          }

          if (incTxid && !inc?.status?.developer_completed) {
            await piClient.completePayment(incId, incTxid).catch(() => {});
          } else if (!inc?.status?.cancelled && !inc?.status?.user_cancelled) {
            await piClient.cancelPayment(incId).catch(() => {});
          }
        }
      } catch {
        // Proceed cleanly to createPayment if incomplete check yields non-fatal transport variance
      }

      let a2uPaymentId = '';
      try {
        a2uPaymentId = await piClient.createPayment({
          amount: roundedAmount,
          memo: cleanMemo,
          metadata: a2uMetadata,
          uid: resolvedRecipientUid,
        });

        let a2uTxid = '';
        try {
          a2uTxid = await piClient.submitPayment(a2uPaymentId);
        } catch (submitErr) {
          // Inspect whether Pi already recorded an on-chain txid before deciding to complete or cancel
          const inspected = await piClient.getPayment(a2uPaymentId).catch(() => null);
          const recordedTxid =
            typeof inspected?.transaction?.txid === 'string'
              ? inspected.transaction.txid.trim()
              : '';
          if (recordedTxid) {
            a2uTxid = recordedTxid;
          } else {
            await piClient.cancelPayment(a2uPaymentId).catch(() => {});
            throw submitErr;
          }
        }

        await piClient.completePayment(a2uPaymentId, a2uTxid);

        const settled: SettledA2uPayout = {
          paymentId: a2uPaymentId,
          txid: a2uTxid,
          direction,
          recipientUid: resolvedRecipientUid,
          amountPi: roundedAmount,
          status: 'completed',
          settledAtMs: Date.now(),
        };
        piStore.recordA2uPayout(orderId, sourcePaymentId, settled);
        return settled;
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : 'Unable to execute Pi App-to-User settlement.';
        const lowerMsg = errMsg.toLowerCase();
        const isInsufficientBalance =
          lowerMsg.includes('op_underfunded') ||
          lowerMsg.includes('tx_insufficient_balance') ||
          lowerMsg.includes('insufficient balance') ||
          lowerMsg.includes('insufficient funds') ||
          lowerMsg.includes('underfunded');
        const wrapped = new Error(
          isInsufficientBalance
            ? 'App Wallet Pi balance is insufficient to fund this A2U payout or Stellar reserve. Top up the developer wallet on Pi Network before retrying.'
            : `Pi A2U payout failed: ${errMsg}`
        );
        (wrapped as { statusCode?: number }).statusCode = isInsufficientBalance ? 503 : 502;
        throw wrapped;
      }
    });
  };

  // Server-side App-to-User (A2U) Pi payout / refund settlement endpoint
  app.post('/api/pi/a2u/settle', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({
        error: 'Verified authentication required to execute Pi App-to-User settlement.',
      });
      return;
    }

    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    const orderNumber = sanitizeText(req.body?.orderNumber, 32);
    const sourcePaymentId =
      typeof req.body?.sourcePaymentId === 'string' ? req.body.sourcePaymentId.trim() : '';
    const directionRaw = typeof req.body?.direction === 'string' ? req.body.direction.trim() : '';
    const direction: A2uDirection | null =
      directionRaw === 'producer_release' || directionRaw === 'buyer_refund' ? directionRaw : null;
    const amountPi = Number(req.body?.amountPi);
    const requestedRecipientUid =
      typeof req.body?.recipientUid === 'string' ? req.body.recipientUid.trim() : '';
    const memo = typeof req.body?.memo === 'string' ? req.body.memo : '';

    if (
      !SAFE_ID_REGEX.test(orderId) ||
      orderNumber.length < 4 ||
      !SAFE_ID_REGEX.test(sourcePaymentId) ||
      !direction ||
      !Number.isFinite(amountPi) ||
      amountPi <= 0 ||
      amountPi > 100000000
    ) {
      res.status(400).json({ error: 'Invalid A2U settlement request parameters.' });
      return;
    }

    const serverOrder = piStore.getOrder(orderId);
    const firestoreOrder =
      !serverOrder && caller.authType === 'firebase' && caller.firebaseIdToken
        ? await fetchFirestoreOrderDoc(orderId, caller.firebaseIdToken)
        : null;
    const targetOrder = serverOrder || firestoreOrder;

    if (!targetOrder) {
      res.status(404).json({
        error:
          'Wholesale contract not found or not accessible to your account. Refusing unverified A2U settlement.',
      });
      return;
    }

    if (
      targetOrder.paymentMode !== 'mainnet' ||
      !targetOrder.piPaymentId ||
      targetOrder.piPaymentId.startsWith('PI-PREVIEW-') ||
      targetOrder.piPaymentId !== sourcePaymentId
    ) {
      res.status(409).json({
        error:
          'This contract has not been funded with a matching verified Pi Mainnet escrow payment.',
      });
      return;
    }

    const callerUids = getCallerUids(caller);
    const callerIsBuyer = callerUids.includes(targetOrder.buyerId);
    const callerIsFarmer = callerUids.includes(targetOrder.farmerId);
    const callerIsDirectDist = Boolean(
      targetOrder.distributorOwnerId && callerUids.includes(targetOrder.distributorOwnerId)
    );
    const callerIsOrgDist =
      !callerIsDirectDist &&
      direction === 'producer_release' &&
      (await callerIsOrgMatchedFirestoreDistributor(caller, targetOrder));
    const callerIsDist = callerIsDirectDist || callerIsOrgDist;
    const callerIsAdmin =
      !callerIsBuyer && !callerIsFarmer && !callerIsDist && targetOrder.status === 'disputed'
        ? await isAdminCaller(caller)
        : false;

    if (['delivered', 'refunded', 'cancelled'].includes(targetOrder.status)) {
      const cached = piStore.getA2uPayoutByOrderId(orderId);
      if (cached && cached.direction === direction && (callerIsBuyer || callerIsFarmer || callerIsDist)) {
        res.json({ settled: true, payout: cached, ...(serverOrder ? { order: serverOrder } : {}) });
        return;
      }
      res.status(409).json({ error: 'Order is already closed.' });
      return;
    }

    const targetSla = evaluateServerOrderSla(targetOrder);
    const releaseAuthorized =
      direction === 'producer_release' &&
      ((callerIsBuyer &&
        (targetOrder.status === 'in_transit' ||
          targetOrder.status === 'disputed' ||
          (targetOrder.status === 'escrow_funded' &&
            targetOrder.logisticsMode === 'farm_pickup'))) ||
        (callerIsDist &&
          (targetOrder.status === 'escrow_funded' || targetOrder.status === 'in_transit')) ||
        (callerIsFarmer && targetSla.recommendedAction === 'sla_release_producer') ||
        (callerIsAdmin && targetOrder.status === 'disputed'));

    const refundAuthorized =
      direction === 'buyer_refund' &&
      ((callerIsFarmer &&
        (targetOrder.status === 'escrow_funded' || targetOrder.status === 'disputed')) ||
        (callerIsBuyer && targetSla.recommendedAction === 'sla_refund_buyer') ||
        (callerIsAdmin && targetOrder.status === 'disputed'));

    if (!releaseAuthorized && !refundAuthorized) {
      res.status(403).json({
        error: `Forbidden: your role or contract status ("${targetOrder.status}") is not authorized to execute ${direction} A2U settlement.`,
      });
      return;
    }

    if (Math.abs(targetOrder.totalPi - amountPi) > 0.01) {
      res.status(400).json({
        error: `Requested A2U amount (${amountPi} π) does not match contract total (${targetOrder.totalPi} π).`,
      });
      return;
    }

    const listingForOrder =
      piStore.getListing(targetOrder.listingId) ||
      (await fetchFirestoreListingDoc(targetOrder.listingId, caller.firebaseIdToken));
    const authoritativeProducerPiUid =
      targetOrder.farmerPiUid || listingForOrder?.farmerPiUid || '';

    if (
      direction === 'producer_release' &&
      requestedRecipientUid &&
      authoritativeProducerPiUid &&
      requestedRecipientUid !== authoritativeProducerPiUid
    ) {
      res.status(403).json({
        error: 'Forbidden: A2U producer payout recipientUid does not match the listing producer Pi UID.',
      });
      return;
    }

    const resolvedRecipientUid =
      direction === 'producer_release' ? authoritativeProducerPiUid : undefined;

    try {
      const payout = await executePiA2uTransfer({
        orderId,
        orderNumber: targetOrder.orderNumber,
        sourcePaymentId: targetOrder.piPaymentId,
        direction,
        amountPi: targetOrder.totalPi,
        recipientUid: resolvedRecipientUid,
        memo,
        itemName: targetOrder.cropName,
        quantityKg: targetOrder.quantityKg,
        farmName: targetOrder.farmName,
        thumbnailUrl: listingForOrder?.harvestPhotos?.[0]?.url,
      });

      let updatedOrder: ServerPiOrder | undefined;
      let updatedListing: ServerPiListing | undefined;
      if (serverOrder && !['delivered', 'refunded', 'cancelled'].includes(serverOrder.status)) {
        const settledNowMs = Date.now();
        const isSlaAutoRefund =
          direction === 'buyer_refund' &&
          callerIsBuyer &&
          targetSla.recommendedAction === 'sla_refund_buyer';
        const isSlaAutoRelease =
          direction === 'producer_release' &&
          callerIsFarmer &&
          targetSla.recommendedAction === 'sla_release_producer';
        const nextOrder: ServerPiOrder = {
          ...serverOrder,
          status: direction === 'buyer_refund' ? 'refunded' : 'delivered',
          piPayoutPaymentId: payout.paymentId,
          piPayoutTxId: payout.txid,
          piPayoutDirection: payout.direction,
          piPayoutRecipientUid: payout.recipientUid,
          piPayoutStatus: 'completed',
          piPayoutAmountPi: payout.amountPi,
          escrowClosedAtMs: settledNowMs,
          ...(isSlaAutoRefund
            ? {
                slaOutcome: 'auto_refunded_dispatch_overdue' as const,
                slaEnforcedAtMs: settledNowMs,
                resolutionNotes:
                  serverOrder.resolutionNotes ||
                  'SLA enforced: buyer refunded in Pi after 72h producer dispatch window expired.',
              }
            : {}),
          ...(isSlaAutoRelease
            ? {
                slaOutcome: 'auto_released_inspection_expired' as const,
                slaEnforcedAtMs: settledNowMs,
                resolutionNotes:
                  serverOrder.resolutionNotes ||
                  'SLA enforced: producer released in Pi after buyer inspection window expired.',
              }
            : {}),
          updatedAtMs: settledNowMs,
        };
        const persisted = piStore.updateOrderWithInventoryRestore(
          nextOrder,
          direction === 'buyer_refund'
        );
        updatedOrder = persisted.order;
        updatedListing = persisted.listing;
      }

      const settledOrderRef = updatedOrder || targetOrder;
      const isRefundSettlement = direction === 'buyer_refund';
      void deliverTradeLifecycleNotification({
        recipients: isRefundSettlement
          ? [
              { uid: settledOrderRef.buyerId, linkedUid: settledOrderRef.buyerPiUid },
              { uid: settledOrderRef.farmerId, linkedUid: settledOrderRef.farmerPiUid },
            ]
          : [
              { uid: settledOrderRef.farmerId, linkedUid: settledOrderRef.farmerPiUid },
              { uid: settledOrderRef.buyerId, linkedUid: settledOrderRef.buyerPiUid },
            ],
        excludeUids: callerUids,
        alertId: `order-${settledOrderRef.id}`,
        triggerKey: `order:${isRefundSettlement ? 'refunded' : 'delivered'}:${settledOrderRef.id}`,
        triggerType: 'order_escrow',
        title: isRefundSettlement
          ? `Escrow Refunded · ${settledOrderRef.orderNumber}`
          : `Delivery Confirmed & Pi Released · ${settledOrderRef.orderNumber}`,
        body: isRefundSettlement
          ? `${payout.amountPi.toFixed(2)} π refunded to buyer on ${settledOrderRef.orderNumber} (${settledOrderRef.cropName}).`
          : `${payout.amountPi.toFixed(2)} π released to ${settledOrderRef.farmName} for ${settledOrderRef.orderNumber} (${settledOrderRef.cropName}).`,
        url: '/#orders',
        metadata: {
          orderId: settledOrderRef.id,
          orderNumber: settledOrderRef.orderNumber,
          cropName: settledOrderRef.cropName,
          event: isRefundSettlement ? 'order_refunded' : 'order_delivered',
        },
      });

      res.json({
        settled: true,
        payout,
        ...(updatedOrder ? { order: updatedOrder } : {}),
        ...(updatedListing ? { listing: updatedListing } : {}),
      });
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      res.status(statusCode).json({
        error:
          err instanceof Error ? err.message : 'Unable to execute Pi App-to-User settlement.',
      });
    }
  });

  app.get('/api/orders', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi or Google authentication required.' });
      return;
    }
    const orders = piStore.listOrdersForUsers(getCallerUids(caller));
    res.json({ orders });
  });

  app.post('/api/orders', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi or Google authentication required.' });
      return;
    }
    const callerUids = getCallerUids(caller);

    const incomingOrder = req.body?.order;
    if (!incomingOrder || typeof incomingOrder !== 'object') {
      res.status(400).json({ error: 'Missing order payload.' });
      return;
    }

    const id = typeof incomingOrder.id === 'string' ? incomingOrder.id.trim() : '';
    const orderNumber =
      typeof incomingOrder.orderNumber === 'string'
        ? incomingOrder.orderNumber.trim().slice(0, 32)
        : '';
    if (!SAFE_ID_REGEX.test(id) || orderNumber.length < 4) {
      res.status(400).json({ error: 'Invalid order identifier.' });
      return;
    }

    const existing = piStore.getOrder(id);
    if (existing) {
      const isParticipant =
        callerUids.includes(existing.buyerId) ||
        callerUids.includes(existing.farmerId) ||
        Boolean(existing.distributorOwnerId && callerUids.includes(existing.distributorOwnerId));
      if (!isParticipant) {
        res.status(403).json({ error: 'Forbidden: not a party to this order.' });
        return;
      }
      if (['delivered', 'refunded', 'cancelled'].includes(existing.status)) {
        res.status(409).json({ error: 'Order is already closed.' });
        return;
      }
      const nextStatus =
        typeof incomingOrder.status === 'string' && VALID_ORDER_STATUSES.has(incomingOrder.status)
          ? incomingOrder.status
          : existing.status;

      const isBuyer = callerUids.includes(existing.buyerId);
      const isFarmer = callerUids.includes(existing.farmerId);
      const isAssignedDist = Boolean(
        existing.distributorOwnerId && callerUids.includes(existing.distributorOwnerId)
      );

      const existingSla = evaluateServerOrderSla(existing);
      let verifiedFundingPayment: ServerVerifiedPiPayment | undefined;
      if (nextStatus !== existing.status) {
        const nextPiPaymentId =
          typeof incomingOrder.piPaymentId === 'string'
            ? incomingOrder.piPaymentId.trim()
            : existing.piPaymentId;
        const nextPiTxId =
          typeof incomingOrder.piTxId === 'string' ? incomingOrder.piTxId.trim() : existing.piTxId;
        const nextDisputeReason =
          typeof incomingOrder.disputeReason === 'string'
            ? incomingOrder.disputeReason.trim()
            : existing.disputeReason || '';

        const transitionAllowed =
          (existing.status === 'pending_pi_payment' &&
            nextStatus === 'escrow_funded' &&
            isBuyer &&
            nextPiPaymentId.length > 0 &&
            nextPiTxId.length > 0) ||
          (existing.status === 'escrow_funded' &&
            nextStatus === 'in_transit' &&
            (isFarmer || isAssignedDist)) ||
          (existing.status === 'in_transit' &&
            nextStatus === 'delivered' &&
            (isBuyer ||
              (isFarmer && existingSla.recommendedAction === 'sla_release_producer'))) ||
          (existing.status === 'escrow_funded' &&
            existing.logisticsMode === 'farm_pickup' &&
            nextStatus === 'delivered' &&
            (isBuyer ||
              (isFarmer && existingSla.recommendedAction === 'sla_release_producer'))) ||
          (existing.status === 'disputed' && nextStatus === 'delivered' && isBuyer) ||
          ((existing.status === 'escrow_funded' || existing.status === 'in_transit') &&
            nextStatus === 'disputed' &&
            (isBuyer || isFarmer) &&
            nextDisputeReason.length >= 5) ||
          ((existing.status === 'escrow_funded' || existing.status === 'disputed') &&
            nextStatus === 'refunded' &&
            (isFarmer ||
              (isBuyer &&
                existing.status === 'escrow_funded' &&
                existingSla.recommendedAction === 'sla_refund_buyer'))) ||
          (existing.status === 'pending_pi_payment' &&
            nextStatus === 'cancelled' &&
            (isBuyer || isFarmer));

        if (!transitionAllowed) {
          res.status(403).json({
            error: `Forbidden or invalid order transition from "${existing.status}" to "${nextStatus}".`,
          });
          return;
        }

        // Fail closed on funding: verify completed Pi payment against Pi Store / Pi Network API
        if (existing.status === 'pending_pi_payment' && nextStatus === 'escrow_funded') {
          if (incomingOrder.paymentMode && incomingOrder.paymentMode !== 'mainnet') {
            res.status(400).json({
              error: 'Only verified Pi Mainnet payments are permitted.',
            });
            return;
          }
          const verification = await verifyCompletedEscrowPayment({
            paymentId: nextPiPaymentId,
            txid: nextPiTxId,
            orderId: existing.id,
            expectedAmountPi: existing.totalPi,
            caller,
          });
          if (!verification.ok || !verification.payment) {
            res.status(verification.statusCode || 400).json({
              error: verification.error || 'Escrow funding verification failed.',
            });
            return;
          }
          verifiedFundingPayment = verification.payment;
        }

        // Fail closed: require server-side Pi A2U payout before closing any order
        if (nextStatus === 'delivered' || nextStatus === 'refunded') {
          if (existing.paymentMode !== 'mainnet') {
            res.status(409).json({
              error: `Escrow must be funded via verified Pi Mainnet before transitioning to "${nextStatus}".`,
            });
            return;
          }
          const expectedDir: A2uDirection =
            nextStatus === 'refunded' ? 'buyer_refund' : 'producer_release';
          const settledRecord = piStore.getA2uPayoutByOrderId(id);
          if (!settledRecord || settledRecord.direction !== expectedDir) {
            res.status(409).json({
              error: `Live Pi escrow cannot transition to "${nextStatus}" until server-side Pi A2U settlement (${expectedDir}) completes.`,
            });
            return;
          }
        }
      }

      const incomingBatchRaw =
        typeof incomingOrder.shipmentBatchId === 'string'
          ? sanitizeText(incomingOrder.shipmentBatchId, 32).toUpperCase()
          : undefined;
      const hasValidIncomingBatch =
        incomingBatchRaw !== undefined &&
        incomingBatchRaw.length >= 4 &&
        SAFE_ID_REGEX.test(incomingBatchRaw);
      const shouldClearBatch = incomingOrder.shipmentBatchId === null || incomingOrder.shipmentBatchId === '';

      const incomingFarmerPiUid =
        isFarmer &&
        typeof incomingOrder.farmerPiUid === 'string' &&
        SAFE_ID_REGEX.test(incomingOrder.farmerPiUid.trim())
          ? incomingOrder.farmerPiUid.trim()
          : undefined;
      const incomingFarmerPiWallet =
        isFarmer && typeof incomingOrder.farmerPiWallet === 'string'
          ? sanitizeText(incomingOrder.farmerPiWallet, 128)
          : undefined;
      const settledA2u = piStore.getA2uPayoutByOrderId(id);

      const incomingDisputeEvidence =
        (nextStatus === 'disputed' || existing.status === 'disputed') &&
        (isBuyer || isFarmer) &&
        incomingOrder.disputeEvidence !== undefined
          ? sanitizeMediaAttachments(incomingOrder.disputeEvidence, 4)
          : undefined;
      const canAttachPod =
        nextStatus === 'delivered' &&
        (isBuyer || isAssignedDist);
      const incomingPodPhotos =
        canAttachPod && incomingOrder.proofOfDeliveryPhotos !== undefined
          ? sanitizeMediaAttachments(incomingOrder.proofOfDeliveryPhotos, 3, { imagesOnly: true })
          : undefined;
      const incomingPodSigUrl =
        canAttachPod ? sanitizeSignatureUrl(incomingOrder.proofOfDeliverySignatureUrl) : undefined;
      const incomingPodSignerName =
        canAttachPod && typeof incomingOrder.proofOfDeliverySignerName === 'string'
          ? sanitizeText(incomingOrder.proofOfDeliverySignerName, 100) || undefined
          : undefined;
      const wantsDisputeEscalation =
        existing.status === 'disputed' &&
        (isBuyer || isFarmer) &&
        incomingOrder.disputeEscalated === true;
      const incomingEscalationNotes =
        wantsDisputeEscalation && typeof incomingOrder.disputeEscalationNotes === 'string'
          ? sanitizeText(incomingOrder.disputeEscalationNotes, 300) || undefined
          : undefined;

      const resolvedPaymentMode = verifiedFundingPayment
        ? verifiedFundingPayment.network
        : existing.paymentMode;

      const updateNowMs = Date.now();
      const effectiveInspectionHours =
        typeof existing.escrowInspectionHours === 'number' && existing.escrowInspectionHours > 0
          ? existing.escrowInspectionHours
          : 48;
      const effectiveDispatchHours =
        typeof existing.dispatchSlaHours === 'number' && existing.dispatchSlaHours > 0
          ? existing.dispatchSlaHours
          : DEFAULT_DISPATCH_SLA_HOURS;
      const transitionedToFunded =
        existing.status === 'pending_pi_payment' && nextStatus === 'escrow_funded';
      const transitionedToInTransit =
        existing.status === 'escrow_funded' && nextStatus === 'in_transit';
      const transitionedToClosed =
        nextStatus !== existing.status &&
        ['delivered', 'refunded', 'cancelled'].includes(nextStatus);
      const autoCancelSlaMatched =
        existing.status === 'pending_pi_payment' &&
        nextStatus === 'cancelled' &&
        existingSla.recommendedAction === 'auto_cancel_unpaid';
      const autoRefundSlaMatched =
        existing.status === 'escrow_funded' &&
        nextStatus === 'refunded' &&
        isBuyer &&
        existingSla.recommendedAction === 'sla_refund_buyer';
      const autoReleaseSlaMatched =
        nextStatus === 'delivered' &&
        isFarmer &&
        existingSla.recommendedAction === 'sla_release_producer';

      const updated: ServerPiOrder = {
        ...existing,
        createdAtMs: existing.createdAtMs || existing.updatedAtMs,
        fundingSlaHours: existing.fundingSlaHours || DEFAULT_FUNDING_SLA_HOURS,
        dispatchSlaHours: effectiveDispatchHours,
        ...(hasValidIncomingBatch
          ? { shipmentBatchId: incomingBatchRaw }
          : shouldClearBatch
          ? { shipmentBatchId: undefined }
          : {}),
        status: nextStatus,
        piPaymentId: verifiedFundingPayment
          ? verifiedFundingPayment.paymentId
          : existing.piPaymentId,
        piTxId: verifiedFundingPayment
          ? verifiedFundingPayment.txid
          : existing.piTxId,
        ...(resolvedPaymentMode ? { paymentMode: resolvedPaymentMode } : {}),
        ...(transitionedToFunded
          ? {
              escrowFundedAtMs: updateNowMs,
              ...(existing.logisticsMode === 'local_distributor'
                ? { dispatchDeadlineAtMs: updateNowMs + effectiveDispatchHours * SLA_HOUR_MS }
                : {
                    inspectionDeadlineAtMs:
                      updateNowMs + (effectiveInspectionHours + FARM_PICKUP_GRACE_HOURS) * SLA_HOUR_MS,
                  }),
            }
          : {}),
        ...(transitionedToInTransit
          ? {
              dispatchedAtMs: updateNowMs,
              inspectionDeadlineAtMs: updateNowMs + effectiveInspectionHours * SLA_HOUR_MS,
            }
          : {}),
        ...(transitionedToClosed ? { escrowClosedAtMs: updateNowMs } : {}),
        ...(autoCancelSlaMatched
          ? { slaOutcome: 'auto_cancelled_unpaid' as const, slaEnforcedAtMs: updateNowMs }
          : autoRefundSlaMatched
          ? { slaOutcome: 'auto_refunded_dispatch_overdue' as const, slaEnforcedAtMs: updateNowMs }
          : autoReleaseSlaMatched
          ? { slaOutcome: 'auto_released_inspection_expired' as const, slaEnforcedAtMs: updateNowMs }
          : {}),
        ...(incomingFarmerPiUid ? { farmerPiUid: incomingFarmerPiUid } : {}),
        ...(incomingFarmerPiWallet ? { farmerPiWallet: incomingFarmerPiWallet } : {}),
        ...(verifiedFundingPayment?.userUid
          ? { buyerPiUid: verifiedFundingPayment.userUid }
          : typeof incomingOrder.buyerPiUid === 'string' &&
            SAFE_ID_REGEX.test(incomingOrder.buyerPiUid.trim())
          ? { buyerPiUid: incomingOrder.buyerPiUid.trim() }
          : {}),
        ...(settledA2u
          ? {
              piPayoutPaymentId: settledA2u.paymentId,
              piPayoutTxId: settledA2u.txid,
              piPayoutDirection: settledA2u.direction,
              piPayoutRecipientUid: settledA2u.recipientUid,
              piPayoutStatus: 'completed' as const,
              piPayoutAmountPi: settledA2u.amountPi,
            }
          : {}),
        dispatchNotes:
          typeof incomingOrder.dispatchNotes === 'string'
            ? sanitizeText(incomingOrder.dispatchNotes, 240)
            : existing.dispatchNotes,
        disputeReason:
          typeof incomingOrder.disputeReason === 'string'
            ? sanitizeText(incomingOrder.disputeReason, 300)
            : existing.disputeReason,
        ...(incomingDisputeEvidence !== undefined
          ? { disputeEvidence: incomingDisputeEvidence }
          : {}),
        ...(wantsDisputeEscalation
          ? {
              disputeEscalated: true,
              disputeEscalatedByUid: caller.uid,
              ...(incomingEscalationNotes
                ? { disputeEscalationNotes: incomingEscalationNotes }
                : existing.disputeEscalationNotes
                ? { disputeEscalationNotes: existing.disputeEscalationNotes }
                : {}),
            }
          : {}),
        ...(incomingPodPhotos !== undefined ? { proofOfDeliveryPhotos: incomingPodPhotos } : {}),
        ...(incomingPodSigUrl ? { proofOfDeliverySignatureUrl: incomingPodSigUrl } : {}),
        ...(incomingPodSignerName ? { proofOfDeliverySignerName: incomingPodSignerName } : {}),
        resolutionNotes:
          typeof incomingOrder.resolutionNotes === 'string'
            ? sanitizeText(incomingOrder.resolutionNotes, 300)
            : existing.resolutionNotes,
        ...(nextStatus === 'delivered' && !existing.deliveryConfirmedVia
          ? {
              deliveryConfirmedVia: 'manual' as const,
              deliveryConfirmedByUid: caller.uid,
              deliveryConfirmedByName: caller.piUsername
                ? `@${caller.piUsername}`
                : existing.buyerName,
            }
          : {}),
        updatedAtMs: updateNowMs,
      };
      if (shouldClearBatch) {
        delete updated.shipmentBatchId;
      }
      const shouldRestoreInventory =
        nextStatus !== existing.status &&
        (nextStatus === 'cancelled' || nextStatus === 'refunded');
      const persisted = piStore.updateOrderWithInventoryRestore(updated, shouldRestoreInventory);
      const savedOrder = persisted.order;
      if (transitionedToFunded) {
        void deliverTradeLifecycleNotification({
          recipients: [
            { uid: savedOrder.farmerId, linkedUid: savedOrder.farmerPiUid },
            ...(savedOrder.logisticsMode === 'local_distributor' && savedOrder.distributorOwnerId
              ? [{ uid: savedOrder.distributorOwnerId }]
              : []),
          ],
          excludeUids: callerUids,
          alertId: `order-${savedOrder.id}`,
          triggerKey: `order:funded:${savedOrder.id}`,
          triggerType: 'order_escrow',
          title: `Pi Escrow Funded · ${savedOrder.orderNumber}`,
          body: `${savedOrder.buyerName} funded ${savedOrder.totalPi.toFixed(2)} π for ${savedOrder.quantityKg.toLocaleString()} kg ${savedOrder.cropName}.`,
          url: '/#orders',
          metadata: {
            orderId: savedOrder.id,
            orderNumber: savedOrder.orderNumber,
            cropName: savedOrder.cropName,
            event: 'escrow_funded',
          },
        });
      } else if (transitionedToInTransit) {
        void deliverTradeLifecycleNotification({
          recipients: [{ uid: savedOrder.buyerId, linkedUid: savedOrder.buyerPiUid }],
          excludeUids: callerUids,
          alertId: `order-${savedOrder.id}`,
          triggerKey: `order:dispatched:${savedOrder.id}`,
          triggerType: 'shipment_tracking',
          title: `Shipment Dispatched · ${savedOrder.orderNumber}`,
          body: `${savedOrder.farmName} marked ${savedOrder.quantityKg.toLocaleString()} kg ${savedOrder.cropName} In Transit${
            savedOrder.carrierVehiclePlate ? ` (Vehicle ${savedOrder.carrierVehiclePlate})` : ''
          }.`,
          url: '/#orders',
          metadata: {
            orderId: savedOrder.id,
            orderNumber: savedOrder.orderNumber,
            cropName: savedOrder.cropName,
            event: 'in_transit',
          },
        });
      } else if (nextStatus !== existing.status && nextStatus === 'disputed') {
        void deliverTradeLifecycleNotification({
          recipients: [
            { uid: savedOrder.buyerId, linkedUid: savedOrder.buyerPiUid },
            { uid: savedOrder.farmerId, linkedUid: savedOrder.farmerPiUid },
          ],
          excludeUids: callerUids,
          alertId: `order-${savedOrder.id}`,
          triggerKey: `order:disputed:${savedOrder.id}`,
          triggerType: 'dispute_alert',
          title: `Escrow Dispute Opened · ${savedOrder.orderNumber}`,
          body: `Escrow frozen (${savedOrder.totalPi.toFixed(2)} π) on ${savedOrder.orderNumber}: ${
            savedOrder.disputeReason || 'Dispute review opened.'
          }`,
          url: '/#orders',
          metadata: {
            orderId: savedOrder.id,
            orderNumber: savedOrder.orderNumber,
            cropName: savedOrder.cropName,
            event: 'dispute_opened',
          },
        });
      } else if (nextStatus !== existing.status && nextStatus === 'cancelled') {
        void deliverTradeLifecycleNotification({
          recipients: [
            { uid: savedOrder.buyerId, linkedUid: savedOrder.buyerPiUid },
            { uid: savedOrder.farmerId, linkedUid: savedOrder.farmerPiUid },
          ],
          excludeUids: callerUids,
          alertId: `order-${savedOrder.id}`,
          triggerKey: `order:cancelled:${savedOrder.id}`,
          triggerType: 'order_escrow',
          title: `Contract Cancelled · ${savedOrder.orderNumber}`,
          body: `${savedOrder.orderNumber} (${savedOrder.quantityKg.toLocaleString()} kg ${savedOrder.cropName}) was cancelled prior to funding.`,
          url: '/#orders',
          metadata: {
            orderId: savedOrder.id,
            orderNumber: savedOrder.orderNumber,
            cropName: savedOrder.cropName,
            event: 'order_cancelled',
          },
        });
      }
      if (wantsDisputeEscalation && !existing.disputeEscalated) {
        void deliverTradeLifecycleNotification({
          recipients: [
            { uid: savedOrder.buyerId, linkedUid: savedOrder.buyerPiUid },
            { uid: savedOrder.farmerId, linkedUid: savedOrder.farmerPiUid },
          ],
          excludeUids: callerUids,
          notifyAdmins: true,
          alertId: `order-${savedOrder.id}`,
          triggerKey: `order:escalated:${savedOrder.id}`,
          triggerType: 'dispute_alert',
          title: `Dispute Escalated to Arbitration · ${savedOrder.orderNumber}`,
          body: `${savedOrder.orderNumber} (${savedOrder.totalPi.toFixed(2)} π · ${savedOrder.cropName}) was escalated to Compliance Arbitration.`,
          url: '/#admin',
          metadata: {
            orderId: savedOrder.id,
            orderNumber: savedOrder.orderNumber,
            cropName: savedOrder.cropName,
            event: 'dispute_escalated',
          },
        });
      }

      res.json({
        order: persisted.order,
        ...(persisted.listing ? { listing: persisted.listing } : {}),
      });
      return;
    }

    if (caller.authType !== 'pi' && !caller.piUid) {
      res.status(403).json({
        error: 'Pi-only payment gate: connect your Pi Network account before placing wholesale orders.',
      });
      return;
    }

    const buyerId = typeof incomingOrder.buyerId === 'string' ? incomingOrder.buyerId.trim() : '';
    const farmerId = typeof incomingOrder.farmerId === 'string' ? incomingOrder.farmerId.trim() : '';
    const listingId =
      typeof incomingOrder.listingId === 'string' ? incomingOrder.listingId.trim() : '';
    if (!callerUids.includes(buyerId) || !SAFE_ID_REGEX.test(farmerId) || !SAFE_ID_REGEX.test(listingId)) {
      res.status(403).json({ error: 'Order buyer must match authenticated account.' });
      return;
    }
    const requestedInitialStatus =
      typeof incomingOrder.status === 'string' ? incomingOrder.status.trim() : 'pending_pi_payment';
    if (requestedInitialStatus !== 'pending_pi_payment') {
      res.status(400).json({
        error: 'New wholesale contracts must start in "pending_pi_payment" prior to verified Pi escrow funding.',
      });
      return;
    }

    const quantityKg = Number(incomingOrder.quantityKg);
    const unitPricePi = Number(incomingOrder.unitPricePi);
    const totalPi = Number(incomingOrder.totalPi);
    if (
      !Number.isFinite(quantityKg) ||
      quantityKg <= 0 ||
      !Number.isFinite(unitPricePi) ||
      unitPricePi <= 0 ||
      !Number.isFinite(totalPi) ||
      totalPi <= 0
    ) {
      res.status(400).json({ error: 'Invalid order quantities or Pi amount.' });
      return;
    }

    const cleanCreateBatchId =
      typeof incomingOrder.shipmentBatchId === 'string'
        ? sanitizeText(incomingOrder.shipmentBatchId, 32).toUpperCase()
        : '';

    const sqliteListingMeta = piStore.getListing(listingId);
    const createListingMeta =
      sqliteListingMeta ||
      (await fetchFirestoreListingDoc(listingId, caller.firebaseIdToken));
    if (!createListingMeta) {
      res.status(404).json({
        error: 'Harvest listing not found on marketplace ledger.',
      });
      return;
    }
    if (createListingMeta.farmerId !== farmerId) {
      res.status(403).json({
        error: 'Order farmerId does not match the listing producer.',
      });
      return;
    }
    if (createListingMeta.status !== 'active' || createListingMeta.availableKg <= 0) {
      res.status(409).json({
        error: `"${createListingMeta.cropName}" is currently sold out or unavailable.`,
      });
      return;
    }
    if (quantityKg < createListingMeta.moqKg && quantityKg !== createListingMeta.availableKg) {
      res.status(400).json({
        error: `Minimum order quantity for "${createListingMeta.cropName}" is ${createListingMeta.moqKg.toLocaleString()} kg.`,
      });
      return;
    }
    if (quantityKg > createListingMeta.availableKg) {
      res.status(409).json({
        error: `Requested ${quantityKg.toLocaleString()} kg exceeds remaining ${createListingMeta.availableKg.toLocaleString()} kg.`,
      });
      return;
    }
    if (Math.abs(unitPricePi - createListingMeta.pricePerKgPi) > 0.001) {
      res.status(400).json({
        error: `Unit price (${unitPricePi} π/kg) does not match listing price (${createListingMeta.pricePerKgPi} π/kg).`,
      });
      return;
    }
    const authoritativeUnitPrice = createListingMeta.pricePerKgPi;
    const expectedTotalPi = Number((quantityKg * authoritativeUnitPrice).toFixed(2));
    if (Math.abs(totalPi - expectedTotalPi) > 0.02) {
      res.status(400).json({
        error: `Order total (${totalPi} π) does not match ${quantityKg} kg × ${authoritativeUnitPrice} π/kg (${expectedTotalPi} π).`,
      });
      return;
    }

    const resolvedFarmerPiUid =
      createListingMeta.farmerPiUid ||
      (typeof incomingOrder.farmerPiUid === 'string' &&
      SAFE_ID_REGEX.test(incomingOrder.farmerPiUid.trim())
        ? incomingOrder.farmerPiUid.trim()
        : undefined);

    const createNowMs = Date.now();
    const inspectionHoursCreate =
      typeof incomingOrder.escrowInspectionHours === 'number' &&
      Number.isFinite(incomingOrder.escrowInspectionHours) &&
      incomingOrder.escrowInspectionHours >= 12 &&
      incomingOrder.escrowInspectionHours <= 168
        ? Math.round(incomingOrder.escrowInspectionHours)
        : 48;

    const saved: ServerPiOrder = {
      id,
      orderNumber: sanitizeText(orderNumber, 32),
      ...(cleanCreateBatchId.length >= 4 && SAFE_ID_REGEX.test(cleanCreateBatchId)
        ? { shipmentBatchId: cleanCreateBatchId }
        : {}),
      buyerId,
      buyerName: sanitizeText(incomingOrder.buyerName, 100) || 'Wholesale Buyer',
      farmerId: createListingMeta.farmerId,
      ...(resolvedFarmerPiUid ? { farmerPiUid: resolvedFarmerPiUid } : {}),
      farmName: createListingMeta.farmName,
      listingId,
      cropName: createListingMeta.cropName,
      quantityKg,
      unitPricePi: authoritativeUnitPrice,
      totalPi: expectedTotalPi,
      logisticsMode:
        incomingOrder.logisticsMode === 'farm_pickup' ? 'farm_pickup' : 'local_distributor',
      ...(typeof incomingOrder.distributorId === 'string' &&
      SAFE_ID_REGEX.test(incomingOrder.distributorId)
        ? { distributorId: incomingOrder.distributorId }
        : {}),
      ...(typeof incomingOrder.distributorOwnerId === 'string' &&
      SAFE_ID_REGEX.test(incomingOrder.distributorOwnerId)
        ? { distributorOwnerId: incomingOrder.distributorOwnerId }
        : {}),
      distributorName: sanitizeText(incomingOrder.distributorName, 100) || 'Local Distributor',
      deliveryRegion: sanitizeText(incomingOrder.deliveryRegion, 100) || 'International Corridor',
      ...(sanitizeText(incomingOrder.pickupGhanaPostGps, 20)
        ? { pickupGhanaPostGps: sanitizeText(incomingOrder.pickupGhanaPostGps, 20) }
        : {}),
      ...(sanitizeText(incomingOrder.deliveryGhanaPostGps, 20)
        ? { deliveryGhanaPostGps: sanitizeText(incomingOrder.deliveryGhanaPostGps, 20) }
        : {}),
      ...(sanitizeText(incomingOrder.deliveryPlusCode, 32)
        ? { deliveryPlusCode: sanitizeText(incomingOrder.deliveryPlusCode, 32) }
        : {}),
      ...(sanitizeText(incomingOrder.deliveryLandmark, 120)
        ? { deliveryLandmark: sanitizeText(incomingOrder.deliveryLandmark, 120) }
        : {}),
      status: 'pending_pi_payment',
      piPaymentId: '',
      piTxId: '',
      escrowInspectionHours: inspectionHoursCreate,
      ...(sanitizeText(incomingOrder.escrowReleaseCode, 16)
        ? { escrowReleaseCode: sanitizeText(incomingOrder.escrowReleaseCode, 16) }
        : {}),
      ...(sanitizeText(incomingOrder.buyerPiUsername, 64)
        ? { buyerPiUsername: sanitizeText(incomingOrder.buyerPiUsername, 64) }
        : {}),
      ...(caller.piUid || caller.authType === 'pi' ? { buyerPiUid: caller.piUid || caller.uid } : {}),
      fundingSlaHours: DEFAULT_FUNDING_SLA_HOURS,
      dispatchSlaHours: DEFAULT_DISPATCH_SLA_HOURS,
      createdAtMs: createNowMs,
      fundingDeadlineAtMs: createNowMs + DEFAULT_FUNDING_SLA_HOURS * SLA_HOUR_MS,
      updatedAtMs: createNowMs,
    };
    const createResult = piStore.createOrderWithInventory(saved);
    if (createResult.error) {
      res.status(createResult.statusCode || 409).json({ error: createResult.error });
      return;
    }

    const createdOrder = createResult.order || saved;
    void deliverTradeLifecycleNotification({
      recipients: [{ uid: createdOrder.farmerId, linkedUid: createdOrder.farmerPiUid }],
      excludeUids: callerUids,
      alertId: `order-${createdOrder.id}`,
      triggerKey: `order:created:${createdOrder.id}`,
      triggerType: 'order_escrow',
      title: `New Wholesale Order · ${createdOrder.orderNumber}`,
      body: `${createdOrder.buyerName} staged ${createdOrder.quantityKg.toLocaleString()} kg ${createdOrder.cropName} (${createdOrder.totalPi.toFixed(2)} π) awaiting Pi escrow funding.`,
      url: '/#orders',
      metadata: {
        orderId: createdOrder.id,
        orderNumber: createdOrder.orderNumber,
        cropName: createdOrder.cropName,
        event: 'order_created',
      },
    });

    res.status(201).json({
      order: createdOrder,
      ...(createResult.listing ? { listing: createResult.listing } : {}),
    });
  });

  app.post('/api/orders/:orderId/confirm-delivery', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required to confirm delivery.' });
      return;
    }
    const callerUids = getCallerUids(caller);

    const orderId = typeof req.params?.orderId === 'string' ? req.params.orderId.trim() : '';
    if (!SAFE_ID_REGEX.test(orderId)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }

    const order = piStore.getOrder(orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found on Pi Network ledger.' });
      return;
    }

    if (order.status === 'delivered') {
      res.status(409).json({ error: 'Delivery has already been confirmed for this order.', order });
      return;
    }

    if (order.status !== 'escrow_funded' && order.status !== 'in_transit') {
      res.status(400).json({
        error: `Order status "${order.status}" cannot be confirmed for delivery. Escrow must be funded first.`,
      });
      return;
    }

    const releaseCode =
      typeof req.body?.releaseCode === 'string'
        ? req.body.releaseCode.trim().toUpperCase().slice(0, 16)
        : '';
    if (
      order.escrowReleaseCode &&
      releaseCode !== order.escrowReleaseCode.trim().toUpperCase()
    ) {
      res.status(403).json({ error: 'Order QR release verification code does not match.' });
      return;
    }

    const isBuyer = callerUids.includes(order.buyerId);
    const callerPiProfile = piStore.getPiProfile(caller.uid);
    const isAssignedDist =
      order.logisticsMode === 'local_distributor' &&
      ((Boolean(order.distributorOwnerId) && callerUids.includes(order.distributorOwnerId!)) ||
        (callerPiProfile?.role === 'distributor' &&
          callerPiProfile.organization.trim().toLowerCase() ===
            order.distributorName.trim().toLowerCase()));

    if (!isBuyer && !isAssignedDist) {
      res.status(403).json({
        error: 'Only the assigned distributor or buyer can confirm delivery via Order QR.',
      });
      return;
    }

    const confirmedByName =
      sanitizeText(req.body?.confirmedByName, 100) ||
      (caller.piUsername ? `@${caller.piUsername}` : order.distributorName);
    const resolutionNotes =
      sanitizeText(req.body?.resolutionNotes, 300) ||
      `Delivery confirmed via Order QR scan by ${confirmedByName}.`;

    const isLiveOrder =
      order.paymentMode === 'mainnet' &&
      Boolean(order.piPaymentId) &&
      !order.piPaymentId.startsWith('PI-PREVIEW-');

    if (!isLiveOrder) {
      res.status(409).json({
        error:
          'This contract has not been funded with a verified Pi Mainnet escrow payment yet.',
      });
      return;
    }

    let payoutUpdate: Partial<ServerPiOrder> = {};
    const targetProducerUid =
      order.farmerPiUid ||
      piStore.getListing(order.listingId)?.farmerPiUid ||
      (await fetchFirestoreListingDoc(order.listingId, caller.firebaseIdToken))?.farmerPiUid ||
      '';
    try {
      const payout = await executePiA2uTransfer({
        orderId,
        orderNumber: order.orderNumber,
        sourcePaymentId: order.piPaymentId,
        direction: 'producer_release',
        amountPi: order.totalPi,
        recipientUid: targetProducerUid,
        memo: `Agric on Pi QR Release ${order.orderNumber}`,
      });
      payoutUpdate = {
        piPayoutPaymentId: payout.paymentId,
        piPayoutTxId: payout.txid,
        piPayoutDirection: payout.direction,
        piPayoutRecipientUid: payout.recipientUid,
        piPayoutStatus: 'completed',
        piPayoutAmountPi: payout.amountPi,
      };
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 502;
      res.status(statusCode).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to execute Pi App-to-User payout for QR delivery release.',
      });
      return;
    }

    const podPhotos = sanitizeMediaAttachments(req.body?.proofOfDeliveryPhotos, 3, {
      imagesOnly: true,
    });
    const podSignatureUrl = sanitizeSignatureUrl(req.body?.proofOfDeliverySignatureUrl);
    const podSignerName =
      typeof req.body?.proofOfDeliverySignerName === 'string'
        ? sanitizeText(req.body.proofOfDeliverySignerName, 100) || undefined
        : undefined;

    const updated: ServerPiOrder = {
      ...order,
      status: 'delivered',
      deliveryConfirmedVia: 'qr_scan',
      deliveryConfirmedByUid: caller.uid,
      deliveryConfirmedByName: confirmedByName,
      ...(releaseCode ? { verifiedReleaseCode: releaseCode } : {}),
      ...(podPhotos && podPhotos.length > 0 ? { proofOfDeliveryPhotos: podPhotos } : {}),
      ...(podSignatureUrl ? { proofOfDeliverySignatureUrl: podSignatureUrl } : {}),
      ...(podSignerName ? { proofOfDeliverySignerName: podSignerName } : {}),
      ...payoutUpdate,
      resolutionNotes,
      updatedAtMs: Date.now(),
    };
    piStore.upsertOrder(updated);
    void deliverTradeLifecycleNotification({
      recipients: [
        { uid: updated.farmerId, linkedUid: updated.farmerPiUid },
        { uid: updated.buyerId, linkedUid: updated.buyerPiUid },
      ],
      excludeUids: callerUids,
      alertId: `order-${updated.id}`,
      triggerKey: `order:delivered:${updated.id}`,
      triggerType: 'order_escrow',
      title: `QR Delivery Confirmed & Pi Released · ${updated.orderNumber}`,
      body: `${confirmedByName} confirmed QR delivery for ${updated.orderNumber}. ${updated.totalPi.toFixed(2)} π released via Pi A2U.`,
      url: '/#orders',
      metadata: {
        orderId: updated.id,
        orderNumber: updated.orderNumber,
        cropName: updated.cropName,
        event: 'order_delivered',
      },
    });
    res.json({ order: updated });
  });

  const VALID_TRACKING_EVENT_TYPES = new Set<ShipmentTrackingEventType>([
    'checkpoint',
    'gps_ping',
    'cold_chain_log',
    'eta_update',
  ]);
  const VALID_TRACKING_STAGES = new Set<ShipmentTrackingStage>([
    'staged_at_farm',
    'departed_origin',
    'hub_checkpoint',
    'customs_inspection',
    'out_for_delivery',
    'arrived_dropoff',
  ]);

  const resolveOrderTrackingAuth = async (
    req: express.Request,
    order: ServerPiOrder
  ): Promise<{
    caller: Awaited<ReturnType<typeof requireSettlementCaller>>;
    isParticipant: boolean;
    canWriteTracking: boolean;
    actorRole: TrackingActorRole;
    actorName: string;
  } | null> => {
    const caller = await requireSettlementCaller(req);
    if (!caller) return null;
    const callerUids = getCallerUids(caller);
    const isBuyer = callerUids.includes(order.buyerId);
    const isFarmer = callerUids.includes(order.farmerId);
    const callerPiProfile = piStore.getPiProfile(caller.uid);
    const isAssignedDist =
      order.logisticsMode === 'local_distributor' &&
      ((Boolean(order.distributorOwnerId) && callerUids.includes(order.distributorOwnerId!)) ||
        (callerPiProfile?.role === 'distributor' &&
          callerPiProfile.organization.trim().toLowerCase() ===
            order.distributorName.trim().toLowerCase()));
    const admin = await isAdminCaller(caller);
    const isParticipant = isBuyer || isFarmer || isAssignedDist || admin;
    const canWriteTracking = isFarmer || isAssignedDist || admin;
    const actorRole: TrackingActorRole = admin
      ? 'admin'
      : isAssignedDist
      ? 'distributor'
      : isFarmer
      ? 'farmer'
      : 'buyer';
    const actorName =
      sanitizeText(callerPiProfile?.organization || callerPiProfile?.displayName, 100) ||
      (caller.piUsername ? `@${caller.piUsername}` : '') ||
      (isFarmer ? order.farmName : isAssignedDist ? order.distributorName : order.buyerName);

    return { caller, isParticipant, canWriteTracking, actorRole, actorName };
  };

  app.get('/api/orders/:orderId/tracking', async (req, res) => {
    const orderId = typeof req.params?.orderId === 'string' ? req.params.orderId.trim() : '';
    if (!SAFE_ID_REGEX.test(orderId)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const order = piStore.getOrder(orderId);
    if (!order) {
      res.json({ events: [] });
      return;
    }
    const authCtx = await resolveOrderTrackingAuth(req, order);
    if (!authCtx?.caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    if (!authCtx.isParticipant) {
      res.status(403).json({ error: 'Forbidden: not an authorized party to this shipment.' });
      return;
    }
    const events = piStore.listOrderTrackingEvents(orderId);
    res.json({ events, order });
  });

  app.post('/api/orders/:orderId/tracking', async (req, res) => {
    const orderId = typeof req.params?.orderId === 'string' ? req.params.orderId.trim() : '';
    if (!SAFE_ID_REGEX.test(orderId)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const order = piStore.getOrder(orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found on server ledger.' });
      return;
    }
    const authCtx = await resolveOrderTrackingAuth(req, order);
    if (!authCtx?.caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    if (!authCtx.canWriteTracking) {
      res.status(403).json({
        error: 'Only the producer, assigned distributor, or an admin can log shipment waypoints.',
      });
      return;
    }
    if (!['escrow_funded', 'in_transit', 'disputed'].includes(order.status)) {
      res.status(409).json({
        error: `Tracking updates are closed when order status is "${order.status}".`,
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const eventTypeRaw = typeof body.eventType === 'string' ? body.eventType.trim() : '';
    if (!VALID_TRACKING_EVENT_TYPES.has(eventTypeRaw as ShipmentTrackingEventType)) {
      res.status(400).json({ error: 'Invalid tracking eventType.' });
      return;
    }
    const eventType = eventTypeRaw as ShipmentTrackingEventType;

    const stageRaw = typeof body.stage === 'string' ? body.stage.trim() : '';
    const stage = VALID_TRACKING_STAGES.has(stageRaw as ShipmentTrackingStage)
      ? (stageRaw as ShipmentTrackingStage)
      : undefined;

    const checkpointLabel = sanitizeText(body.checkpointLabel, 140);
    if (checkpointLabel.length < 2) {
      res.status(400).json({ error: 'Checkpoint label must be at least 2 characters.' });
      return;
    }

    const ghanaPostGps = sanitizeText(body.ghanaPostGps, 20).toUpperCase() || undefined;
    const plusCode = sanitizeText(body.plusCode, 32).toUpperCase() || undefined;
    const notes = sanitizeText(body.notes, 300) || undefined;
    const carrierVehiclePlate = sanitizeText(body.carrierVehiclePlate, 32).toUpperCase() || undefined;
    const carrierDriverName = sanitizeText(body.carrierDriverName, 80) || undefined;
    const carrierDriverPhone = sanitizeText(body.carrierDriverPhone, 32) || undefined;

    const latitude =
      typeof body.latitude === 'number' &&
      Number.isFinite(body.latitude) &&
      body.latitude >= -90 &&
      body.latitude <= 90
        ? Number(body.latitude.toFixed(6))
        : undefined;
    const longitude =
      typeof body.longitude === 'number' &&
      Number.isFinite(body.longitude) &&
      body.longitude >= -180 &&
      body.longitude <= 180
        ? Number(body.longitude.toFixed(6))
        : undefined;
    if ((latitude !== undefined) !== (longitude !== undefined)) {
      res.status(400).json({ error: 'Provide both latitude and longitude together.' });
      return;
    }

    const temperatureC =
      typeof body.temperatureC === 'number' &&
      Number.isFinite(body.temperatureC) &&
      body.temperatureC >= -50 &&
      body.temperatureC <= 80
        ? Number(body.temperatureC.toFixed(1))
        : undefined;
    const humidityPct =
      typeof body.humidityPct === 'number' &&
      Number.isFinite(body.humidityPct) &&
      body.humidityPct >= 0 &&
      body.humidityPct <= 100
        ? Number(body.humidityPct.toFixed(1))
        : undefined;

    const estimatedArrivalAtMs =
      typeof body.estimatedArrivalAtMs === 'number' &&
      Number.isFinite(body.estimatedArrivalAtMs) &&
      body.estimatedArrivalAtMs > 0
        ? Math.round(body.estimatedArrivalAtMs)
        : undefined;

    const targetMinC =
      typeof body.coldChainTargetMinC === 'number' &&
      Number.isFinite(body.coldChainTargetMinC) &&
      body.coldChainTargetMinC >= -40 &&
      body.coldChainTargetMinC <= 50
        ? Number(body.coldChainTargetMinC.toFixed(1))
        : typeof order.coldChainTargetMinC === 'number'
        ? order.coldChainTargetMinC
        : 2;
    const targetMaxC =
      typeof body.coldChainTargetMaxC === 'number' &&
      Number.isFinite(body.coldChainTargetMaxC) &&
      body.coldChainTargetMaxC >= targetMinC &&
      body.coldChainTargetMaxC <= 50
        ? Number(body.coldChainTargetMaxC.toFixed(1))
        : typeof order.coldChainTargetMaxC === 'number'
        ? Math.max(targetMinC, order.coldChainTargetMaxC)
        : 10;
    const targetMaxHumidity =
      typeof body.coldChainMaxHumidityPct === 'number' &&
      Number.isFinite(body.coldChainMaxHumidityPct) &&
      body.coldChainMaxHumidityPct >= 0 &&
      body.coldChainMaxHumidityPct <= 100
        ? Number(body.coldChainMaxHumidityPct.toFixed(1))
        : typeof order.coldChainMaxHumidityPct === 'number'
        ? order.coldChainMaxHumidityPct
        : 85;

    const isTempBreach =
      temperatureC !== undefined && (temperatureC < targetMinC || temperatureC > targetMaxC);
    const isHumidityBreach = humidityPct !== undefined && humidityPct > targetMaxHumidity;
    const coldChainAlert = isTempBreach || isHumidityBreach;

    const nowMs = Date.now();
    const eventId = `trk-${nowMs}-${crypto.randomBytes(4).toString('hex')}`;
    const event: ServerShipmentTrackingEvent = {
      id: eventId,
      orderId,
      eventType,
      ...(stage ? { stage } : {}),
      checkpointLabel,
      ...(ghanaPostGps ? { ghanaPostGps } : {}),
      ...(plusCode ? { plusCode } : {}),
      ...(latitude !== undefined ? { latitude } : {}),
      ...(longitude !== undefined ? { longitude } : {}),
      ...(temperatureC !== undefined ? { temperatureC } : {}),
      ...(humidityPct !== undefined ? { humidityPct } : {}),
      ...(temperatureC !== undefined || humidityPct !== undefined ? { coldChainAlert } : {}),
      ...(estimatedArrivalAtMs !== undefined ? { estimatedArrivalAtMs } : {}),
      ...(carrierVehiclePlate ? { carrierVehiclePlate } : {}),
      ...(carrierDriverName ? { carrierDriverName } : {}),
      ...(carrierDriverPhone ? { carrierDriverPhone } : {}),
      ...(notes ? { notes } : {}),
      recordedByUid: authCtx.caller.uid,
      recordedByName: authCtx.actorName,
      recordedByRole: authCtx.actorRole,
      recordedAtMs: nowMs,
    };

    const liveSharingInput =
      typeof body.liveLocationSharing === 'boolean' ? body.liveLocationSharing : undefined;
    const orderPatch: Partial<ServerPiOrder> = {
      ...(carrierVehiclePlate ? { carrierVehiclePlate } : {}),
      ...(carrierDriverName ? { carrierDriverName } : {}),
      ...(carrierDriverPhone ? { carrierDriverPhone } : {}),
      ...(estimatedArrivalAtMs !== undefined ? { estimatedArrivalAtMs } : {}),
      ...(stage ? { trackingStage: stage } : {}),
      lastCheckpointLabel: checkpointLabel,
      lastCheckpointAtMs: nowMs,
      ...(latitude !== undefined && longitude !== undefined
        ? {
            liveLocationLat: latitude,
            liveLocationLng: longitude,
            liveLocationUpdatedAtMs: nowMs,
            liveLocationSharing: liveSharingInput ?? true,
          }
        : liveSharingInput !== undefined
        ? { liveLocationSharing: liveSharingInput }
        : {}),
      coldChainTargetMinC: targetMinC,
      coldChainTargetMaxC: targetMaxC,
      coldChainMaxHumidityPct: targetMaxHumidity,
      ...(temperatureC !== undefined ? { latestTempC: temperatureC } : {}),
      ...(humidityPct !== undefined ? { latestHumidityPct: humidityPct } : {}),
      coldChainBreachCount: (order.coldChainBreachCount || 0) + (coldChainAlert ? 1 : 0),
      trackingEventCount: (order.trackingEventCount || 0) + 1,
    };

    const result = piStore.addOrderTrackingEvent(event, orderPatch);
    const trackingCallerUids = getCallerUids(authCtx.caller);
    if (coldChainAlert) {
      const readings: string[] = [];
      if (temperatureC !== undefined) readings.push(`${temperatureC}°C`);
      if (humidityPct !== undefined) readings.push(`${humidityPct}% RH`);
      void deliverTradeLifecycleNotification({
        recipients: [
          { uid: order.buyerId, linkedUid: order.buyerPiUid },
          { uid: order.farmerId, linkedUid: order.farmerPiUid },
        ],
        excludeUids: trackingCallerUids,
        alertId: `trk-${order.id}`,
        triggerKey: `trk:coldchain:${event.id}`,
        triggerType: 'dispute_alert',
        title: `Cold-Chain Excursion Alert · ${order.orderNumber}`,
        body: `${checkpointLabel}: reading ${readings.join(' / ')} exceeded target (${targetMinC}–${targetMaxC}°C, ≤${targetMaxHumidity}% RH) on ${order.cropName}.`,
        url: '/#orders',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          event: 'cold_chain_excursion',
        },
        cooldownMs: 30_000,
      });
    } else if (stage || eventType === 'eta_update' || eventType === 'checkpoint') {
      void deliverTradeLifecycleNotification({
        recipients: [
          { uid: order.buyerId, linkedUid: order.buyerPiUid },
          { uid: order.farmerId, linkedUid: order.farmerPiUid },
        ],
        excludeUids: trackingCallerUids,
        alertId: `trk-${order.id}`,
        triggerKey: stage
          ? `trk:stage:${order.id}:${stage}`
          : `trk:update:${order.id}:${eventType}`,
        triggerType: 'shipment_tracking',
        title: `Transit Checkpoint · ${order.orderNumber}`,
        body: `${checkpointLabel}${
          estimatedArrivalAtMs
            ? ` · ETA ${new Date(estimatedArrivalAtMs).toLocaleString('en-GB', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}`
            : ''
        }`,
        url: '/#orders',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          ...(stage ? { stage } : {}),
          event: 'shipment_waypoint',
        },
        cooldownMs: 3 * 60 * 1000,
      });
    }
    res.status(201).json(result);
  });

  // Simulated Pi Testnet / Sandbox product catalog (never exposed or seeded on Pi Mainnet)

  const buildTestnetSellerPartner = (nowMs: number): ServerPiProducer => ({
    id: TESTNET_PARTNER_ID,
    ownerId: TESTNET_SELLER_UID,
    businessName: 'Agric on Pi Payment Test Desk',
    partnerType: 'farmer',
    region: 'Kumasi, Ghana',
    specialty: 'Payment Verification Lots (Sandbox & Mainnet)',
    capacityTonsPerMonth: 120,
    deliveryRadiusKm: 450,
    coldChainAvailable: true,
    ghanaPostGps: 'AK-039-5028',
    plusCode: '6CQX+2M Kumasi',
    landmark: 'Kejetia Wholesale Test Hub',
    latitude: 6.6885,
    longitude: -1.6244,
    verificationStatus: 'verified',
    verificationNotes:
      'Simulated test seller account for end-to-end Pi payment verification in both Sandbox and Mainnet.',
    isPublic: true,
    updatedAtMs: nowMs,
  });

  const buildTestnetListings = (
    nowMs: number,
    options?: { minimal?: boolean }
  ): ServerPiListing[] => {
    const harvestDate = new Date(nowMs - 1000 * 60 * 60 * 24 * 5).toISOString().slice(0, 10);
    const networkTag = getPiNetworkStatus().sandbox ? 'SANDBOX' : 'MAINNET';
    const paymentTestLot: ServerPiListing = {
      id: 'testnet-lot-payment-test-00',
      farmerId: TESTNET_SELLER_UID,
      farmName: 'Agric on Pi Payment Test Desk',
      cropName: `[PAYMENT TEST · ${networkTag}] Pi Checkout Sample Pack`,
      category: 'Finished Products',
      qualityGrade: 'Grade A Export',
      pricePerKgPi: 0.01,
      moqKg: 1,
      availableKg: 1000,
      harvestDate,
      region: 'Accra, Ghana',
      ghanaPostGps: 'GA-184-2201',
      plusCode: '6CQX+2M Accra',
      landmark: 'Agric on Pi Payment Verification Hub',
      latitude: 5.6037,
      longitude: -0.187,
      imageKey: 'finished_oils',
      packagingNotes:
        'Simulated 0.01 π test item (1 kg MOQ = 0.01 π) for verifying Pi SDK authentication, /api/payments/approve, wallet signing, /api/payments/complete, and escrow funding in all environments. No physical shipment.',
      status: 'active',
      createdAtMs: nowMs + 1000,
    };

    if (options?.minimal) {
      return [paymentTestLot];
    }

    return [
      paymentTestLot,
      {
        id: 'testnet-lot-cocoa-01',
        farmerId: TESTNET_SELLER_UID,
        farmName: 'Agric on Pi Payment Test Desk',
        cropName: '[TEST] Sun-Dried Cocoa Beans',
        category: 'Cash Crops',
        qualityGrade: 'Grade A Export',
        pricePerKgPi: 0.1,
        moqKg: 10,
        availableKg: 500,
        harvestDate,
        region: 'Kumasi, Ghana',
        ghanaPostGps: 'AK-039-5028',
        plusCode: '6CQX+2M Kumasi',
        landmark: 'Kejetia Wholesale Test Hub',
        latitude: 6.6885,
        longitude: -1.6244,
        imageKey: 'coffee',
        packagingNotes:
          'Simulated payment test lot (10 kg MOQ = 1.00 π). Use in Sandbox or Mainnet to verify checkout, approval, completion, and escrow tracking.',
        status: 'active',
        createdAtMs: nowMs,
      },
      {
        id: 'testnet-lot-tomatoes-02',
        farmerId: TESTNET_SELLER_UID,
        farmName: 'Agric on Pi Payment Test Desk',
        cropName: '[TEST] Roma Plum Tomatoes',
        category: 'Fresh Produce',
        qualityGrade: 'Grade A Export',
        pricePerKgPi: 0.1,
        moqKg: 5,
        availableKg: 300,
        harvestDate,
        region: 'Kano, Nigeria',
        plusCode: '7FW9+4R Kano',
        landmark: 'Kano Cold-Chain Test Depot',
        latitude: 12.0022,
        longitude: 8.592,
        imageKey: 'tomatoes',
        packagingNotes:
          'Low-cost payment test lot (5 kg MOQ = 0.50 π). Ideal for rapid escrow funding and cold-chain waypoint testing.',
        status: 'active',
        createdAtMs: nowMs - 1000,
      },
      {
        id: 'testnet-lot-maize-03',
        farmerId: TESTNET_SELLER_UID,
        farmName: 'Agric on Pi Payment Test Desk',
        cropName: '[TEST] Yellow Feed Maize',
        category: 'Grains & Cereals',
        qualityGrade: 'Standard Bulk',
        pricePerKgPi: 0.05,
        moqKg: 20,
        availableKg: 1000,
        harvestDate,
        region: 'Tamale, Ghana',
        ghanaPostGps: 'NT-0041-2910',
        landmark: 'Northern Grain Test Silo',
        latitude: 9.4034,
        longitude: -0.8424,
        imageKey: 'maize',
        packagingNotes:
          'Bulk payment test grain lot (20 kg MOQ = 1.00 π). Packed in 20 kg breathable woven sacks for QR delivery testing.',
        status: 'active',
        createdAtMs: nowMs - 2000,
      },
      {
        id: 'testnet-lot-coffee-04',
        farmerId: TESTNET_SELLER_UID,
        farmName: 'Agric on Pi Payment Test Desk',
        cropName: '[TEST] Washed Arabica Coffee',
        category: 'Cash Crops',
        qualityGrade: 'Organic Certified',
        pricePerKgPi: 0.25,
        moqKg: 10,
        availableKg: 400,
        harvestDate,
        region: 'Nyeri, Kenya',
        landmark: 'Highland Coffee Test Mill',
        latitude: -0.4197,
        longitude: 36.9553,
        imageKey: 'coffee',
        packagingNotes:
          'Export payment test lot (10 kg MOQ = 2.50 π). Ready for Pi payment approval and receipt verification.',
        status: 'active',
        createdAtMs: nowMs - 3000,
      },
      {
        id: 'testnet-lot-flour-05',
        farmerId: TESTNET_SELLER_UID,
        farmName: 'Agric on Pi Payment Test Desk',
        cropName: '[TEST] Stone-Milled Cassava Flour',
        category: 'Finished Products',
        qualityGrade: 'Grade A Export',
        pricePerKgPi: 0.15,
        moqKg: 10,
        availableKg: 600,
        harvestDate,
        region: 'Accra, Ghana',
        ghanaPostGps: 'GA-184-2201',
        landmark: 'Tema Port Test Warehouse',
        latitude: 5.6037,
        longitude: -0.187,
        imageKey: 'finished_flour',
        packagingNotes:
          'Processed payment test staple lot (10 kg MOQ = 1.50 π). Moisture-sealed wholesale bags for end-to-end order tests.',
        status: 'active',
        createdAtMs: nowMs - 4000,
      },
      {
        id: 'testnet-lot-seeds-06',
        farmerId: TESTNET_SELLER_UID,
        farmName: 'Agric on Pi Payment Test Desk',
        cropName: '[TEST] Certified Hybrid Seed Pack',
        category: 'Farm Inputs',
        qualityGrade: 'Organic Certified',
        pricePerKgPi: 0.2,
        moqKg: 5,
        availableKg: 250,
        harvestDate,
        region: 'Nairobi, Kenya',
        landmark: 'Rift Valley Input Test Hub',
        latitude: -1.2921,
        longitude: 36.8219,
        imageKey: 'farm_seeds',
        packagingNotes:
          'Input supply payment test lot (5 kg MOQ = 1.00 π). Use to verify checkout, invoice generation, and POD.',
        status: 'active',
        createdAtMs: nowMs - 5000,
      },
    ];
  };

  const seedTestnetCatalog = (options?: {
    minimal?: boolean;
  }): { partner: ServerPiProducer; listings: ServerPiListing[] } => {
    const nowMs = Date.now();
    const partner = buildTestnetSellerPartner(nowMs);
    piStore.upsertProducer(partner);
    const listings = buildTestnetListings(nowMs, options);
    for (const listing of listings) {
      piStore.upsertListing(listing);
    }
    return { partner, listings };
  };

  const clearTestnetCatalog = (): number => {
    let removed = 0;
    for (const listing of piStore.listPublicListings()) {
      if (listing.id.startsWith(TESTNET_LISTING_PREFIX)) {
        piStore.deleteListing(listing.id);
        removed += 1;
      }
    }
    piStore.deleteProducer(TESTNET_PARTNER_ID);
    return removed;
  };

  // Purge any simulated Testnet/Sandbox catalog rows on startup (strictly Pi Mainnet).
  clearTestnetCatalog();

  // Disabled in strict Pi Mainnet mode.
  app.post('/api/pi/testnet/seed', async (_req, res) => {
    res.status(403).json({
      error: 'Simulated test products are disabled. Agric on Pi runs strictly on Pi Mainnet.',
    });
  });

  app.delete('/api/pi/testnet/seed', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({
        error: 'Sign in before removing simulated payment test products.',
      });
      return;
    }
    const removed = clearTestnetCatalog();
    res.json({
      cleared: true,
      removed,
    });
  });

  // Standalone Pi Browser Marketplace Listings, Partner Directory & Price Alerts endpoints
  app.get('/api/listings', (_req, res) => {
    const listings = piStore.listPublicListings();
    res.json({ listings });
  });

  app.get('/api/listings/mine', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }
    const uids = getCallerUids(caller);
    const map = new Map<string, ServerPiListing>();
    for (const uid of uids) {
      for (const lot of piStore.listFarmerListings(uid)) {
        map.set(lot.id, lot);
      }
    }
    res.json({ listings: Array.from(map.values()) });
  });

  app.post('/api/listings', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required to publish listings.' });
      return;
    }
    const callerUids = getCallerUids(caller);

    const incoming = req.body?.listing;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Missing listing payload.' });
      return;
    }

    const rawId = typeof incoming.id === 'string' ? incoming.id.trim() : '';
    const id = SAFE_ID_REGEX.test(rawId)
      ? rawId
      : `lot-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const existing = piStore.getListing(id);
    if (existing && !callerUids.includes(existing.farmerId)) {
      res.status(403).json({ error: 'Forbidden: only the owner can modify this listing.' });
      return;
    }

    const farmName = sanitizeText(incoming.farmName, 100);
    const cropName = sanitizeText(incoming.cropName, 100);
    const category = sanitizeText(incoming.category, 60);
    const qualityGrade = sanitizeText(incoming.qualityGrade, 60);
    const imageKey = sanitizeText(incoming.imageKey, 40);
    const region = sanitizeText(incoming.region, 80);
    const harvestDate = sanitizeText(incoming.harvestDate, 32);
    const packagingNotes = sanitizeText(incoming.packagingNotes, 400);
    const pricePerKgPi = Number(incoming.pricePerKgPi);
    const moqKg = Number(incoming.moqKg);
    const availableKg = Number(incoming.availableKg);

    if (
      farmName.length < 2 ||
      cropName.length < 2 ||
      !VALID_LISTING_CATEGORIES.has(category) ||
      !VALID_QUALITY_GRADES.has(qualityGrade) ||
      !VALID_IMAGE_KEYS.has(imageKey) ||
      region.length < 2 ||
      harvestDate.length < 2 ||
      !Number.isFinite(pricePerKgPi) ||
      pricePerKgPi <= 0 ||
      pricePerKgPi > 100000 ||
      !Number.isFinite(moqKg) ||
      moqKg < 1 ||
      moqKg > 1000000 ||
      !Number.isFinite(availableKg) ||
      availableKg < 0 ||
      availableKg > 10000000 ||
      (!existing && availableKg < moqKg)
    ) {
      res.status(400).json({ error: 'Invalid listing parameters or pricing bounds.' });
      return;
    }

    const roundedAvailable = Math.round(availableKg);
    const requestedStatus =
      incoming.status === 'paused' || incoming.status === 'sold_out' || incoming.status === 'active'
        ? incoming.status
        : existing?.status || 'active';
    const nextStatus: 'active' | 'paused' | 'sold_out' =
      requestedStatus === 'paused'
        ? 'paused'
        : roundedAvailable <= 0
        ? 'sold_out'
        : 'active';

    // Partner & Mainnet KYC compliance gate for publishing wholesale lots
    const producer = findProducerForUids(callerUids);
    if (!producer) {
      res.status(403).json({
        error: 'Complete your Partner Directory registration in Account settings before publishing wholesale lots.',
      });
      return;
    }
    if (!getPiNetworkStatus().sandbox && nextStatus === 'active' && producer.verificationStatus !== 'verified') {
      res.status(403).json({
        error: 'Mainnet live listings require Admin KYC verification first. Save as a paused draft or submit your business license in Account settings.',
      });
      return;
    }

    const harvestPhotos = sanitizeMediaAttachments(incoming.harvestPhotos, 4, {
      imagesOnly: true,
    });
    const inspectionDocs = sanitizeMediaAttachments(incoming.inspectionDocs, 3);
    const resolvedPiUid = caller.piUid || (caller.authType === 'pi' ? caller.uid : undefined);

    const listing: ServerPiListing = {
      id,
      farmerId: existing?.farmerId || caller.uid,
      ...(resolvedPiUid ? { farmerPiUid: resolvedPiUid } : {}),
      ...(caller.piUsername ? { farmerPiUsername: caller.piUsername } : {}),
      farmName,
      cropName,
      category,
      qualityGrade,
      pricePerKgPi: Number(pricePerKgPi.toFixed(4)),
      moqKg: Math.round(moqKg),
      availableKg: roundedAvailable,
      harvestDate,
      region,
      ...(sanitizeText(incoming.ghanaPostGps, 20)
        ? { ghanaPostGps: sanitizeText(incoming.ghanaPostGps, 20) }
        : {}),
      ...(sanitizeText(incoming.plusCode, 32)
        ? { plusCode: sanitizeText(incoming.plusCode, 32) }
        : {}),
      ...(sanitizeText(incoming.landmark, 120)
        ? { landmark: sanitizeText(incoming.landmark, 120) }
        : {}),
      ...(typeof incoming.latitude === 'number' &&
      Number.isFinite(incoming.latitude) &&
      incoming.latitude >= -90 &&
      incoming.latitude <= 90
        ? { latitude: incoming.latitude }
        : {}),
      ...(typeof incoming.longitude === 'number' &&
      Number.isFinite(incoming.longitude) &&
      incoming.longitude >= -180 &&
      incoming.longitude <= 180
        ? { longitude: incoming.longitude }
        : {}),
      imageKey,
      ...(harvestPhotos && harvestPhotos.length > 0 ? { harvestPhotos } : {}),
      ...(inspectionDocs && inspectionDocs.length > 0 ? { inspectionDocs } : {}),
      packagingNotes,
      status: nextStatus,
      ...(existing?.lastOrderId ? { lastOrderId: existing.lastOrderId } : {}),
      createdAtMs: existing?.createdAtMs ?? Date.now(),
    };

    piStore.upsertListing(listing);
    res.status(existing ? 200 : 201).json({ listing });
  });

  app.patch('/api/listings/:listingId', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }
    const callerUids = getCallerUids(caller);
    const listingId = typeof req.params?.listingId === 'string' ? req.params.listingId.trim() : '';
    if (!SAFE_ID_REGEX.test(listingId)) {
      res.status(400).json({ error: 'Invalid listing identifier.' });
      return;
    }
    const existing = piStore.getListing(listingId);
    if (!existing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    if (!callerUids.includes(existing.farmerId)) {
      res.status(403).json({ error: 'Forbidden: only the owner can edit this listing.' });
      return;
    }

    const patch = req.body?.updates || req.body || {};
    const nextPrice =
      patch.pricePerKgPi !== undefined ? Number(patch.pricePerKgPi) : existing.pricePerKgPi;
    const nextMoq = patch.moqKg !== undefined ? Number(patch.moqKg) : existing.moqKg;
    const nextAvailable =
      patch.availableKg !== undefined ? Number(patch.availableKg) : existing.availableKg;

    if (
      !Number.isFinite(nextPrice) ||
      nextPrice <= 0 ||
      nextPrice > 100000 ||
      !Number.isFinite(nextMoq) ||
      nextMoq < 1 ||
      nextMoq > 1000000 ||
      !Number.isFinite(nextAvailable) ||
      nextAvailable < 0 ||
      nextAvailable > 10000000
    ) {
      res.status(400).json({ error: 'Invalid price, MOQ, or tonnage values.' });
      return;
    }

    const roundedAvailable = Math.round(nextAvailable);
    const requestedStatus =
      patch.status === 'active' || patch.status === 'paused' || patch.status === 'sold_out'
        ? patch.status
        : existing.status;

    if (requestedStatus === 'active' && roundedAvailable <= 0) {
      res.status(400).json({ error: 'Add available tonnage above 0 kg before reactivating a sold-out lot.' });
      return;
    }

    const nextStatus: 'active' | 'paused' | 'sold_out' =
      requestedStatus === 'paused'
        ? 'paused'
        : roundedAvailable <= 0
        ? 'sold_out'
        : 'active';

    if (!getPiNetworkStatus().sandbox && nextStatus === 'active') {
      const producer = findProducerForUids(callerUids);
      if (!producer || producer.verificationStatus !== 'verified') {
        res.status(403).json({
          error: 'Mainnet live listings require Admin KYC verification before activation. Keep the lot paused until approved.',
        });
        return;
      }
    }

    const patchedHarvestPhotos =
      patch.harvestPhotos !== undefined
        ? sanitizeMediaAttachments(patch.harvestPhotos, 4, { imagesOnly: true })
        : existing.harvestPhotos;
    const patchedInspectionDocs =
      patch.inspectionDocs !== undefined
        ? sanitizeMediaAttachments(patch.inspectionDocs, 3)
        : existing.inspectionDocs;

    const updated: ServerPiListing = {
      ...existing,
      pricePerKgPi: Number(nextPrice.toFixed(4)),
      moqKg: Math.round(nextMoq),
      availableKg: roundedAvailable,
      ...(patchedHarvestPhotos && patchedHarvestPhotos.length > 0
        ? { harvestPhotos: patchedHarvestPhotos }
        : {}),
      ...(patchedInspectionDocs && patchedInspectionDocs.length > 0
        ? { inspectionDocs: patchedInspectionDocs }
        : {}),
      status: nextStatus,
    };
    if (patch.harvestPhotos !== undefined && (!patchedHarvestPhotos || patchedHarvestPhotos.length === 0)) {
      delete updated.harvestPhotos;
    }
    if (patch.inspectionDocs !== undefined && (!patchedInspectionDocs || patchedInspectionDocs.length === 0)) {
      delete updated.inspectionDocs;
    }
    piStore.upsertListing(updated);
    res.json({ listing: updated });
  });

  app.delete('/api/listings/:listingId', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }
    const callerUids = getCallerUids(caller);
    const listingId = typeof req.params?.listingId === 'string' ? req.params.listingId.trim() : '';
    if (!SAFE_ID_REGEX.test(listingId)) {
      res.status(400).json({ error: 'Invalid listing identifier.' });
      return;
    }
    const existing = piStore.getListing(listingId);
    if (!existing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    if (!callerUids.includes(existing.farmerId)) {
      res.status(403).json({ error: 'Forbidden: only the owner can delete this listing.' });
      return;
    }
    piStore.deleteListing(listingId);
    res.json({ deletedId: listingId });
  });

  const sanitizeProducerForCaller = (
    producer: ServerPiProducer,
    caller: SettlementCaller | null,
    callerIsAdmin: boolean
  ): ServerPiProducer => {
    const canViewPrivateKyc =
      callerIsAdmin || (caller !== null && caller.uid === producer.ownerId);
    if (canViewPrivateKyc) {
      return producer;
    }
    const {
      kycDocs: _hiddenDocs,
      businessRegNumber: _hiddenReg,
      verificationNotes: _hiddenNotes,
      reviewedByName: _hiddenReviewer,
      reviewedAtMs: _hiddenReviewedAt,
      ...publicProducer
    } = producer;
    return publicProducer;
  };

  app.get('/api/producers', async (req, res) => {
    const caller = await requireSettlementCaller(req).catch(() => null);
    const callerIsAdmin = caller ? await isAdminCaller(caller).catch(() => false) : false;
    const producers = piStore
      .listPublicProducers()
      .map((p) => sanitizeProducerForCaller(p, caller, callerIsAdmin));
    res.json({ producers });
  });

  app.post('/api/producers', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required to register in directory.' });
      return;
    }

    const incoming = req.body?.producer;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Missing producer directory payload.' });
      return;
    }

    const id = `partner-pi-${caller.uid.slice(0, 16)}`;
    const businessName = sanitizeText(incoming.businessName, 100);
    const partnerType = sanitizeText(incoming.partnerType, 40);
    const region = sanitizeText(incoming.region, 80);
    const specialty = sanitizeText(incoming.specialty, 120);
    const capacityTonsPerMonth = Number(incoming.capacityTonsPerMonth);
    const deliveryRadiusKm = Number(incoming.deliveryRadiusKm);

    if (
      businessName.length < 2 ||
      !VALID_PARTNER_TYPES.has(partnerType) ||
      region.length < 2 ||
      specialty.length < 2 ||
      !Number.isFinite(capacityTonsPerMonth) ||
      capacityTonsPerMonth <= 0 ||
      capacityTonsPerMonth > 100000 ||
      !Number.isFinite(deliveryRadiusKm) ||
      deliveryRadiusKm <= 0 ||
      deliveryRadiusKm > 5000
    ) {
      res.status(400).json({ error: 'Invalid partner directory fields.' });
      return;
    }

    const existing = piStore.getProducer(id);
    const incomingRegNumber =
      incoming.businessRegNumber !== undefined
        ? sanitizeText(incoming.businessRegNumber, 64)
        : existing?.businessRegNumber;
    const incomingKycDocs =
      incoming.kycDocs !== undefined
        ? sanitizeMediaAttachments(incoming.kycDocs, 3)
        : existing?.kycDocs;
    const nextVerificationStatus: ServerPiProducer['verificationStatus'] =
      existing?.verificationStatus === 'verified' ? 'verified' : 'pending';

    const producer: ServerPiProducer = {
      id,
      ownerId: caller.uid,
      businessName,
      partnerType: partnerType as ServerPiProducer['partnerType'],
      region,
      specialty,
      capacityTonsPerMonth,
      deliveryRadiusKm,
      coldChainAvailable: Boolean(incoming.coldChainAvailable),
      ...(sanitizeText(incoming.ghanaPostGps, 20)
        ? { ghanaPostGps: sanitizeText(incoming.ghanaPostGps, 20) }
        : {}),
      ...(sanitizeText(incoming.plusCode, 32)
        ? { plusCode: sanitizeText(incoming.plusCode, 32) }
        : {}),
      ...(sanitizeText(incoming.what3words, 80)
        ? { what3words: sanitizeText(incoming.what3words, 80) }
        : {}),
      ...(sanitizeText(incoming.landmark, 120)
        ? { landmark: sanitizeText(incoming.landmark, 120) }
        : {}),
      ...(typeof incoming.latitude === 'number' &&
      Number.isFinite(incoming.latitude) &&
      incoming.latitude >= -90 &&
      incoming.latitude <= 90
        ? { latitude: incoming.latitude }
        : {}),
      ...(typeof incoming.longitude === 'number' &&
      Number.isFinite(incoming.longitude) &&
      incoming.longitude >= -180 &&
      incoming.longitude <= 180
        ? { longitude: incoming.longitude }
        : {}),
      ...(incomingRegNumber ? { businessRegNumber: incomingRegNumber } : {}),
      ...(incomingKycDocs && incomingKycDocs.length > 0 ? { kycDocs: incomingKycDocs } : {}),
      verificationStatus: nextVerificationStatus,
      ...(nextVerificationStatus === 'verified' && existing?.verificationNotes
        ? { verificationNotes: existing.verificationNotes }
        : {}),
      ...(nextVerificationStatus === 'verified' && existing?.reviewedByName
        ? { reviewedByName: existing.reviewedByName }
        : {}),
      ...(nextVerificationStatus === 'verified' && existing?.reviewedAtMs
        ? { reviewedAtMs: existing.reviewedAtMs }
        : {}),
      isPublic: true,
      updatedAtMs: Date.now(),
    };

    piStore.upsertProducer(producer);
    res.status(201).json({ producer });
  });

  app.get('/api/alerts', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }
    const alerts = piStore.listAlertsForUser(caller.uid);
    res.json({ alerts });
  });

  app.post('/api/alerts', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }

    const incoming = req.body?.alert;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Missing alert rule payload.' });
      return;
    }

    const rawId = typeof incoming.id === 'string' ? incoming.id.trim() : '';
    const id = SAFE_ID_REGEX.test(rawId)
      ? rawId
      : `alert-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const cropQuery = sanitizeText(incoming.cropQuery, 80);
    const category = sanitizeText(incoming.category, 60);
    const condition = incoming.condition === 'above' ? 'above' : incoming.condition === 'below' ? 'below' : '';
    const targetPricePi = Number(incoming.targetPricePi);
    const region = sanitizeText(incoming.region, 80);

    if (
      cropQuery.length < 1 ||
      (category !== 'All' && !VALID_LISTING_CATEGORIES.has(category)) ||
      !condition ||
      !Number.isFinite(targetPricePi) ||
      targetPricePi <= 0 ||
      targetPricePi > 10000 ||
      region.length < 1
    ) {
      res.status(400).json({ error: 'Invalid price alert rule fields.' });
      return;
    }

    const alert: ServerPiAlert = {
      id,
      ownerId: caller.uid,
      cropQuery,
      category,
      condition,
      targetPricePi: Number(targetPricePi.toFixed(4)),
      region,
      rainAlertEnabled: Boolean(incoming.rainAlertEnabled),
      active: incoming.active !== false,
      createdAtMs: Date.now(),
    };

    piStore.upsertAlert(alert);
    res.status(201).json({ alert });
  });

  app.patch('/api/alerts/:alertId', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }

    const alertId = typeof req.params?.alertId === 'string' ? req.params.alertId.trim() : '';
    if (!SAFE_ID_REGEX.test(alertId)) {
      res.status(400).json({ error: 'Invalid alert ID.' });
      return;
    }

    const existing = piStore.getAlert(alertId);
    if (!existing) {
      res.status(404).json({ error: 'Alert rule not found.' });
      return;
    }
    if (existing.ownerId !== caller.uid) {
      res.status(403).json({ error: 'Forbidden: only the owner can update this alert.' });
      return;
    }

    const updated: ServerPiAlert = {
      ...existing,
      active: typeof req.body?.active === 'boolean' ? req.body.active : !existing.active,
    };
    piStore.upsertAlert(updated);
    res.json({ alert: updated });
  });

  app.delete('/api/alerts/:alertId', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }

    const alertId = typeof req.params?.alertId === 'string' ? req.params.alertId.trim() : '';
    if (!SAFE_ID_REGEX.test(alertId)) {
      res.status(400).json({ error: 'Invalid alert ID.' });
      return;
    }

    const existing = piStore.getAlert(alertId);
    if (!existing) {
      res.status(404).json({ error: 'Alert rule not found.' });
      return;
    }
    if (existing.ownerId !== caller.uid) {
      res.status(403).json({ error: 'Forbidden: only the owner can delete this alert.' });
      return;
    }

    piStore.deleteAlert(alertId);
    res.json({ deleted: true, id: alertId });
  });

  // Web Push (VAPID), Email/SMS Channels, Rule Sync & Background Price/Weather Alert Engine
  const envVapidPublic = sanitizeText(process.env.VAPID_PUBLIC_KEY || '', 256);
  const envVapidPrivate = sanitizeText(process.env.VAPID_PRIVATE_KEY || '', 256);
  const envVapidSubject =
    sanitizeText(process.env.VAPID_SUBJECT || '', 200) || 'mailto:alerts@agripi.exchange';

  let vapidPublicKey = '';
  let vapidPrivateKey = '';
  if (envVapidPublic && envVapidPrivate) {
    vapidPublicKey = envVapidPublic;
    vapidPrivateKey = envVapidPrivate;
  } else {
    const persistedVapid = piStore.getKv<{ publicKey?: string; privateKey?: string }>('vapid_keys');
    if (persistedVapid?.publicKey && persistedVapid?.privateKey) {
      vapidPublicKey = persistedVapid.publicKey;
      vapidPrivateKey = persistedVapid.privateKey;
    } else {
      const generated = webpush.generateVAPIDKeys();
      vapidPublicKey = generated.publicKey;
      vapidPrivateKey = generated.privateKey;
      piStore.setKv('vapid_keys', {
        publicKey: vapidPublicKey,
        privateKey: vapidPrivateKey,
        createdAtMs: Date.now(),
      });
    }
  }

  let webPushReady = false;
  try {
    webpush.setVapidDetails(envVapidSubject, vapidPublicKey, vapidPrivateKey);
    webPushReady = true;
  } catch {
    webPushReady = false;
  }

  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const alertFromEmail =
    sanitizeText(process.env.ALERT_FROM_EMAIL || '', 160) ||
    'Agric on Pi Alerts <alerts@agripi.exchange>';
  const emailProviderConfigured = Boolean(
    resendApiKey && resendApiKey !== 'MY_RESEND_API_KEY' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(
      alertFromEmail.includes('<')
        ? alertFromEmail.slice(alertFromEmail.indexOf('<') + 1, alertFromEmail.indexOf('>'))
        : alertFromEmail
    )
  );

  const twilioAccountSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioAuthToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFromNumber = (process.env.TWILIO_FROM_NUMBER || '').trim();
  const smsProviderConfigured = Boolean(
    twilioAccountSid &&
      twilioAuthToken &&
      twilioFromNumber &&
      /^\+[1-9]\d{6,14}$/.test(twilioFromNumber)
  );

  const BACKGROUND_EVAL_INTERVAL_MS = 5 * 60 * 1000;
  const DEFAULT_ALERT_COOLDOWN_MS = 6 * 60 * 60 * 1000;
  const MANUAL_ALERT_COOLDOWN_MS = 30 * 1000;

  const isValidPushEndpoint = (rawEndpoint: string): boolean => {
    if (!rawEndpoint || rawEndpoint.length > 2048) return false;
    try {
      const parsed = new URL(rawEndpoint);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      if (
        !host ||
        host === 'localhost' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
        host.includes(':')
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  const isValidEmailAddress = (email: string): boolean =>
    email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

  const isValidE164Phone = (phone: string): boolean =>
    /^\+[1-9]\d{6,14}$/.test(phone);

  const SERVER_WEATHER_HUBS = [
    { id: 'des-moines', label: 'Iowa Corn Belt (Des Moines, USA)', region: 'Iowa, USA', latitude: 41.5868, longitude: -93.625 },
    { id: 'rotterdam', label: 'Rotterdam Agri-Port (Netherlands)', region: 'South Holland, Netherlands', latitude: 51.9244, longitude: 4.4777 },
    { id: 'nakuru', label: 'Rift Valley Hub (Nakuru, Kenya)', region: 'Nakuru, Kenya', latitude: -0.3031, longitude: 36.08 },
    { id: 'tamale', label: 'Northern Savanna (Tamale, Ghana)', region: 'Northern Region, Ghana', latitude: 9.4034, longitude: -0.8424 },
    { id: 'ludhiana', label: 'Punjab Grain Belt (Ludhiana, India)', region: 'Punjab, India', latitude: 30.901, longitude: 75.8573 },
    { id: 'ribeirao-preto', label: 'São Paulo Interior (Brazil)', region: 'São Paulo, Brazil', latitude: -21.1775, longitude: -47.8103 },
    { id: 'almeria', label: 'Andalusia Greenhouses (Almería, Spain)', region: 'Andalusia, Spain', latitude: 36.834, longitude: -2.4637 },
    { id: 'korat', label: 'Central Plains (Nakhon Ratchasima, Thailand)', region: 'Nakhon Ratchasima, Thailand', latitude: 14.9799, longitude: 102.0978 },
  ];

  const resolveHubForAlert = (
    ruleRegion: string,
    prefs?: ServerNotificationPreferences,
    profile?: ServerPiProfile | null
  ): { id: string; label: string; latitude: number; longitude: number } => {
    const cleanRegion = ruleRegion.trim().toLowerCase();
    if (
      profile &&
      typeof profile.latitude === 'number' &&
      typeof profile.longitude === 'number' &&
      Number.isFinite(profile.latitude) &&
      Number.isFinite(profile.longitude) &&
      (cleanRegion === 'all regions' ||
        profile.region.toLowerCase().includes(cleanRegion) ||
        cleanRegion.includes(profile.region.toLowerCase()))
    ) {
      return {
        id: 'profile-location',
        label: profile.region || 'Registered Location',
        latitude: profile.latitude,
        longitude: profile.longitude,
      };
    }

    if (cleanRegion && cleanRegion !== 'all regions') {
      const matched = SERVER_WEATHER_HUBS.find(
        (h) =>
          h.region.toLowerCase().includes(cleanRegion) ||
          cleanRegion.includes(h.region.toLowerCase()) ||
          h.label.toLowerCase().includes(cleanRegion)
      );
      if (matched) return matched;
      if (cleanRegion.includes('ghana') || cleanRegion.includes('tamale') || cleanRegion.includes('kumasi') || cleanRegion.includes('accra')) {
        return SERVER_WEATHER_HUBS[3];
      }
      if (cleanRegion.includes('kenya')) return SERVER_WEATHER_HUBS[2];
      if (cleanRegion.includes('india')) return SERVER_WEATHER_HUBS[4];
      if (cleanRegion.includes('brazil')) return SERVER_WEATHER_HUBS[5];
      if (cleanRegion.includes('spain')) return SERVER_WEATHER_HUBS[6];
      if (cleanRegion.includes('thailand')) return SERVER_WEATHER_HUBS[7];
      if (cleanRegion.includes('netherlands') || cleanRegion.includes('holland')) return SERVER_WEATHER_HUBS[1];
    }

    if (prefs?.corridorHubId) {
      const preferred = SERVER_WEATHER_HUBS.find((h) => h.id === prefs.corridorHubId);
      if (preferred) return preferred;
    }

    return SERVER_WEATHER_HUBS[0];
  };

  const evaluateRuleMatchesServerLot = (
    rule: ServerPiAlert,
    lot: ServerAlertMarketLot
  ): boolean => {
    if (!rule.active || lot.status !== 'active' || lot.availableKg <= 0) return false;
    if (rule.category !== 'All' && lot.category !== rule.category) return false;
    if (
      rule.region &&
      rule.region !== 'All Regions' &&
      !lot.region.toLowerCase().includes(rule.region.toLowerCase()) &&
      !rule.region.toLowerCase().includes(lot.region.toLowerCase())
    ) {
      return false;
    }
    const q = rule.cropQuery.trim().toLowerCase();
    if (
      q &&
      !lot.cropName.toLowerCase().includes(q) &&
      !lot.category.toLowerCase().includes(q) &&
      !lot.farmName.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (rule.condition === 'below') {
      return lot.pricePerKgPi <= rule.targetPricePi;
    }
    return lot.pricePerKgPi >= rule.targetPricePi;
  };

  const sendAlertEmailIfConfigured = async (params: {
    to: string;
    title: string;
    body: string;
    url?: string;
  }): Promise<{ ok: boolean; detail?: string }> => {
    if (!emailProviderConfigured) {
      return {
        ok: false,
        detail: 'Server RESEND_API_KEY / ALERT_FROM_EMAIL not configured.',
      };
    }
    const safePath =
      typeof params.url === 'string' && params.url.startsWith('/') ? params.url : '/#news';
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: alertFromEmail,
          to: [params.to],
          subject: params.title,
          text: `${params.body}\n\nOpen Agric on Pi: ${
            process.env.APP_URL || ''
          }${safePath}`,
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}));
        return {
          ok: false,
          detail: sanitizeText(errPayload?.message || `Resend HTTP ${res.status}`, 180),
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        detail: err instanceof Error ? err.message : 'Email provider network failure.',
      };
    }
  };

  const sendAlertSmsIfConfigured = async (params: {
    to: string;
    title: string;
    body: string;
  }): Promise<{ ok: boolean; detail?: string }> => {
    if (!smsProviderConfigured) {
      return {
        ok: false,
        detail: 'Server TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER not configured.',
      };
    }
    try {
      const form = new URLSearchParams();
      form.set('To', params.to);
      form.set('From', twilioFromNumber);
      form.set('Body', `${params.title}: ${params.body}`.slice(0, 320));
      const basicAuth = Buffer.from(`${twilioAccountSid}:${twilioAuthToken}`).toString('base64');
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
          twilioAccountSid
        )}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(7000),
        }
      );
      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}));
        return {
          ok: false,
          detail: sanitizeText(errPayload?.message || `Twilio HTTP ${res.status}`, 180),
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        detail: err instanceof Error ? err.message : 'SMS provider network failure.',
      };
    }
  };

  const isAlertCategoryEnabled = (
    prefs: ServerNotificationPreferences,
    triggerType: AlertTriggerType
  ): boolean => {
    if (triggerType === 'chat_message' || triggerType === 'rfq_update') {
      return prefs.rfqChatEnabled !== false;
    }
    if (triggerType === 'order_escrow') {
      return prefs.orderLifecycleEnabled !== false;
    }
    if (triggerType === 'shipment_tracking' || triggerType === 'dispute_alert') {
      return prefs.coldChainDisputeEnabled !== false;
    }
    return true;
  };

  const deliverAlertToOwner = async (params: {
    ownerId: string;
    alertId: string;
    triggerKey: string;
    triggerType: AlertTriggerType;
    title: string;
    body: string;
    url?: string;
    metadata?: Record<string, unknown>;
  }): Promise<ServerAlertDispatch[]> => {
    const prefs = piStore.getNotificationPreferences(params.ownerId) || {
      ownerId: params.ownerId,
      pushEnabled: true,
      emailEnabled: false,
      smsEnabled: false,
      orderLifecycleEnabled: true,
      rfqChatEnabled: true,
      coldChainDisputeEnabled: true,
      updatedAtMs: Date.now(),
    };
    if (!isAlertCategoryEnabled(prefs, params.triggerType)) {
      return [];
    }

    const subs = piStore.listPushSubscriptionsForUser(params.ownerId);
    const createdDispatches: ServerAlertDispatch[] = [];
    const nowMs = Date.now();
    const safeUrl =
      typeof params.url === 'string' && params.url.startsWith('/') ? params.url : '/#news';
    const enrichedMetadata: Record<string, unknown> = {
      ...(params.metadata || {}),
      url: safeUrl,
    };

    let primaryChannel: AlertDispatchChannel = 'in_app_log';
    let primaryStatus: AlertDispatchStatus = 'logged';
    let primaryDetail: string | undefined;

    if (prefs.pushEnabled !== false && webPushReady && subs.length > 0) {
      const payloadJson = JSON.stringify({
        title: params.title,
        body: params.body,
        url: safeUrl,
        tag: params.triggerKey,
        data: enrichedMetadata,
      });
      const results = await Promise.allSettled(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              payloadJson,
              { TTL: 3600 }
            );
            return { ok: true };
          } catch (err: any) {
            const statusCode = Number(err?.statusCode || 0);
            if (statusCode === 404 || statusCode === 410) {
              piStore.deletePushSubscriptionEverywhere(sub.endpoint);
            }
            return {
              ok: false,
              reason: sanitizeText(err?.body || err?.message || `Push HTTP ${statusCode || 'err'}`, 140),
            };
          }
        })
      );

      const deliveredCount = results.filter(
        (r) => r.status === 'fulfilled' && r.value.ok
      ).length;
      primaryChannel = 'web_push';
      if (deliveredCount > 0) {
        primaryStatus = 'sent';
        primaryDetail = `Delivered to ${deliveredCount} subscribed browser device${
          deliveredCount === 1 ? '' : 's'
        }.`;
      } else {
        const firstErr = results.find((r) => r.status === 'fulfilled' && !r.value.ok);
        primaryStatus = 'failed';
        primaryDetail =
          firstErr && firstErr.status === 'fulfilled'
            ? firstErr.value.reason
            : 'All push endpoints failed or expired.';
      }
    } else if (prefs.pushEnabled !== false && subs.length === 0) {
      primaryDetail = 'Logged offline alert (enable browser push to receive OS notifications).';
    }

    createdDispatches.push(
      piStore.recordAlertDispatch({
        id: `disp-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        ownerId: params.ownerId,
        alertId: params.alertId,
        triggerKey: params.triggerKey,
        triggerType: params.triggerType,
        channel: primaryChannel,
        status: primaryStatus,
        title: params.title,
        body: params.body,
        ...(primaryDetail ? { detail: primaryDetail } : {}),
        metadata: enrichedMetadata,
        dispatchedAtMs: nowMs,
      })
    );

    if (prefs.emailEnabled && prefs.email && isValidEmailAddress(prefs.email)) {
      const emailRes = await sendAlertEmailIfConfigured({
        to: prefs.email,
        title: params.title,
        body: params.body,
        url: safeUrl,
      });
      createdDispatches.push(
        piStore.recordAlertDispatch({
          id: `disp-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
          ownerId: params.ownerId,
          alertId: params.alertId,
          triggerKey: `${params.triggerKey}:email`,
          triggerType: params.triggerType,
          channel: 'email',
          status: emailRes.ok
            ? 'sent'
            : emailProviderConfigured
            ? 'failed'
            : 'unconfigured',
          title: params.title,
          body: params.body,
          detail: emailRes.ok ? `Sent to ${prefs.email}` : emailRes.detail,
          metadata: enrichedMetadata,
          dispatchedAtMs: Date.now(),
        })
      );
    }

    if (prefs.smsEnabled && prefs.phone && isValidE164Phone(prefs.phone)) {
      const smsRes = await sendAlertSmsIfConfigured({
        to: prefs.phone,
        title: params.title,
        body: params.body,
      });
      createdDispatches.push(
        piStore.recordAlertDispatch({
          id: `disp-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
          ownerId: params.ownerId,
          alertId: params.alertId,
          triggerKey: `${params.triggerKey}:sms`,
          triggerType: params.triggerType,
          channel: 'sms',
          status: smsRes.ok
            ? 'sent'
            : smsProviderConfigured
            ? 'failed'
            : 'unconfigured',
          title: params.title,
          body: params.body,
          detail: smsRes.ok ? `Sent to ${prefs.phone}` : smsRes.detail,
          metadata: enrichedMetadata,
          dispatchedAtMs: Date.now(),
        })
      );
    }

    return createdDispatches;
  };

  const resolveAdminAlertOwnerIds = (): string[] => {
    const adminUids = new Set<string>(ENV_ADMIN_PI_UIDS);
    for (const rawUid of (process.env.ADMIN_UIDS || '').split(',')) {
      const trimmed = rawUid.trim();
      if (SAFE_ID_REGEX.test(trimmed)) {
        adminUids.add(trimmed);
      }
    }
    for (const pref of piStore.listAllNotificationPreferences()) {
      if (pref.email && ENV_ADMIN_EMAILS.has(pref.email.trim().toLowerCase())) {
        adminUids.add(pref.ownerId);
      }
    }
    return Array.from(adminUids);
  };

  const deliverTradeLifecycleNotification = async (params: {
    recipients: Array<string | { uid?: string; linkedUid?: string }>;
    excludeUids?: string[];
    notifyAdmins?: boolean;
    alertId: string;
    triggerKey: string;
    triggerType: Exclude<AlertTriggerType, 'price_match' | 'rain_warning' | 'sla_enforcement' | 'test'>;
    title: string;
    body: string;
    url: '/#trade' | '/#network' | '/#orders' | '/#news' | '/#admin';
    metadata?: Record<string, unknown>;
    cooldownMs?: number;
  }): Promise<ServerAlertDispatch[]> => {
    const excluded = new Set((params.excludeUids || []).filter(Boolean));
    const targetOwnerIds = new Set<string>();

    for (const item of params.recipients) {
      const primary = typeof item === 'string' ? item.trim() : (item.uid || '').trim();
      const linked = typeof item === 'string' ? '' : (item.linkedUid || '').trim();
      const hasPrimaryTarget = Boolean(primary && SAFE_ID_REGEX.test(primary) && !excluded.has(primary));
      if (hasPrimaryTarget) {
        targetOwnerIds.add(primary);
      }
      if (
        linked &&
        linked !== primary &&
        SAFE_ID_REGEX.test(linked) &&
        !excluded.has(linked)
      ) {
        const primaryHasChannel =
          hasPrimaryTarget &&
          (piStore.listPushSubscriptionsForUser(primary).length > 0 ||
            Boolean(piStore.getNotificationPreferences(primary)));
        const linkedHasChannel =
          piStore.listPushSubscriptionsForUser(linked).length > 0 ||
          Boolean(piStore.getNotificationPreferences(linked));
        if (!hasPrimaryTarget || (!primaryHasChannel && linkedHasChannel)) {
          targetOwnerIds.add(linked);
        }
      }
    }

    if (params.notifyAdmins) {
      for (const adminUid of resolveAdminAlertOwnerIds()) {
        if (!excluded.has(adminUid)) {
          targetOwnerIds.add(adminUid);
        }
      }
    }

    const dispatches: ServerAlertDispatch[] = [];
    const dedupeWindowMs = params.cooldownMs ?? 5 * 60 * 1000;
    for (const ownerId of targetOwnerIds) {
      if (piStore.hasRecentAlertDispatch(ownerId, params.triggerKey, dedupeWindowMs)) {
        continue;
      }
      const logs = await deliverAlertToOwner({
        ownerId,
        alertId: params.alertId,
        triggerKey: params.triggerKey,
        triggerType: params.triggerType,
        title: params.title,
        body: params.body,
        url: params.url,
        metadata: params.metadata,
      }).catch(() => []);
      dispatches.push(...logs);
    }
    return dispatches;
  };

  let isEvaluatingBackgroundAlerts = false;
  const runAlertEvaluation = async (options?: {
    ownerId?: string;
    cooldownMs?: number;
  }): Promise<{
    evaluatedRules: number;
    triggeredCount: number;
    dispatches: ServerAlertDispatch[];
  }> => {
    const cooldownMs = options?.cooldownMs ?? DEFAULT_ALERT_COOLDOWN_MS;
    const allRules = options?.ownerId
      ? piStore.listAlertsForUser(options.ownerId).filter((r) => r.active)
      : piStore.listAllActiveAlerts();
    if (allRules.length === 0) {
      return { evaluatedRules: 0, triggeredCount: 0, dispatches: [] };
    }

    // Merge SQLite Pi listings with synced active lot snapshots (skip Testnet lots on Mainnet)
    const isSandbox = getPiNetworkStatus().sandbox;
    const lotMap = new Map<string, ServerAlertMarketLot>();
    for (const lot of piStore.listAlertMarketSnapshot()) {
      if (!isSandbox && lot.id.startsWith(TESTNET_LISTING_PREFIX)) continue;
      lotMap.set(lot.id, lot);
    }
    for (const lot of piStore.listPublicListings()) {
      if (!isSandbox && lot.id.startsWith(TESTNET_LISTING_PREFIX)) continue;
      lotMap.set(lot.id, {
        id: lot.id,
        cropName: lot.cropName,
        category: lot.category,
        farmName: lot.farmName,
        region: lot.region,
        pricePerKgPi: lot.pricePerKgPi,
        availableKg: lot.availableKg,
        status: lot.status,
        updatedAtMs: lot.createdAtMs,
      });
    }
    const activeLots = Array.from(lotMap.values()).filter(
      (l) => l.status === 'active' && l.availableKg > 0
    );

    const dispatched: ServerAlertDispatch[] = [];
    let triggeredCount = 0;

    for (const rule of allRules) {
      const prefs = piStore.getNotificationPreferences(rule.ownerId);
      const profile = piStore.getPiProfile(rule.ownerId);

      // 1. Price Threshold Check
      const matchingLots = activeLots.filter((lot) => evaluateRuleMatchesServerLot(rule, lot));
      if (matchingLots.length > 0) {
        const sortedLots = [...matchingLots].sort((a, b) =>
          rule.condition === 'below'
            ? a.pricePerKgPi - b.pricePerKgPi
            : b.pricePerKgPi - a.pricePerKgPi
        );
        const bestLot = sortedLots[0];
        const triggerKey = `price:${rule.id}:${bestLot.id}:${bestLot.pricePerKgPi.toFixed(2)}`;
        if (!piStore.hasRecentAlertDispatch(rule.ownerId, triggerKey, cooldownMs)) {
          const directionLabel = rule.condition === 'below' ? '≤' : '≥';
          const title = `Agric on Pi Price Alert: ${bestLot.cropName}`;
          const body = `${bestLot.farmName} (${bestLot.region}) is ${bestLot.pricePerKgPi.toFixed(
            2
          )} π/kg — matched your target ${directionLabel} ${rule.targetPricePi.toFixed(
            2
          )} π/kg (${matchingLots.length} matching lot${matchingLots.length === 1 ? '' : 's'}).`;
          const logs = await deliverAlertToOwner({
            ownerId: rule.ownerId,
            alertId: rule.id,
            triggerKey,
            triggerType: 'price_match',
            title,
            body,
            url: '/#news',
            metadata: {
              ruleId: rule.id,
              listingId: bestLot.id,
              pricePerKgPi: bestLot.pricePerKgPi,
              matchCount: matchingLots.length,
            },
          });
          dispatched.push(...logs);
          triggeredCount += 1;
        }
      }

      // 2. Rain & Storm Disruption Check
      if (rule.rainAlertEnabled) {
        try {
          const hub = resolveHubForAlert(rule.region, prefs, profile);
          const weather = await fetchServerWeatherSnapshot(hub.latitude, hub.longitude);
          const next48h = weather.daily.slice(0, 2);
          const rainMm48h = next48h.reduce((sum, d) => sum + (Number(d.precipMm) || 0), 0);
          const maxProb = next48h.reduce(
            (m, d) => Math.max(m, Number(d.precipProbPct) || 0),
            Number(weather.current.precipProbPct) || 0
          );
          const hasRainThreat =
            rainMm48h >= 10 || maxProb >= 60 || weather.publicAlerts.length > 0;
          if (hasRainThreat) {
            const dayIso = new Date().toISOString().slice(0, 10);
            const triggerKey = `rain:${rule.id}:${hub.id}:${dayIso}`;
            if (!piStore.hasRecentAlertDispatch(rule.ownerId, triggerKey, cooldownMs)) {
              const title = `Rain & Moisture Warning · ${hub.label}`;
              const body =
                weather.publicAlerts.length > 0
                  ? `${weather.publicAlerts[0].title}: Protect ${rule.cropQuery} drying decks (${rainMm48h.toFixed(
                      1
                    )} mm / ${maxProb}% precip probability over 48h).`
                  : `${rainMm48h.toFixed(
                      1
                    )} mm forecast (${maxProb}% probability over 48h) along ${
                      hub.label
                    } for watched ${rule.cropQuery} lots.`;
              const logs = await deliverAlertToOwner({
                ownerId: rule.ownerId,
                alertId: rule.id,
                triggerKey,
                triggerType: 'rain_warning',
                title,
                body,
                url: '/#news',
                metadata: {
                  ruleId: rule.id,
                  hubId: hub.id,
                  rainMm48h: Number(rainMm48h.toFixed(1)),
                  maxProbPct: maxProb,
                },
              });
              dispatched.push(...logs);
              triggeredCount += 1;
            }
          }
        } catch {
          // Skip temporary upstream weather error without failing other rules
        }
      }
    }

    return {
      evaluatedRules: allRules.length,
      triggeredCount,
      dispatches: dispatched,
    };
  };

  let isRunningEscrowSlaSweep = false;
  const ESCROW_SLA_SWEEP_INTERVAL_MS = 60 * 1000;

  const notifySlaParticipants = async (params: {
    order: ServerPiOrder;
    triggerKey: string;
    title: string;
    body: string;
    outcome: string;
  }) => {
    const recipients = Array.from(new Set([params.order.buyerId, params.order.farmerId].filter(Boolean)));
    for (const recipientId of recipients) {
      if (piStore.hasRecentAlertDispatch(recipientId, params.triggerKey, 24 * SLA_HOUR_MS)) {
        continue;
      }
      await deliverAlertToOwner({
        ownerId: recipientId,
        alertId: `sla-${params.order.id}`,
        triggerKey: params.triggerKey,
        triggerType: 'sla_enforcement',
        title: params.title,
        body: params.body,
        url: '/#orders',
        metadata: {
          orderId: params.order.id,
          orderNumber: params.order.orderNumber,
          slaOutcome: params.outcome,
        },
      }).catch(() => {});
    }
  };

  const enforceSlaForOrder = async (
    order: ServerPiOrder,
    nowMs = Date.now()
  ): Promise<{
    enforced: boolean;
    reason?: string;
    statusCode?: number;
    action?: string;
    order?: ServerPiOrder;
    listing?: ServerPiListing;
    payout?: SettledA2uPayout;
  }> => {
    const sla = evaluateServerOrderSla(order, nowMs);
    if (!sla.breached || sla.recommendedAction === 'none') {
      return {
        enforced: false,
        reason:
          sla.stage === 'dispute_hold'
            ? 'Escrow timers are paused while this contract is under dispute arbitration.'
            : 'SLA deadline has not expired yet for this contract.',
      };
    }

    if (sla.recommendedAction === 'auto_cancel_unpaid') {
      const updatedOrder: ServerPiOrder = {
        ...order,
        status: 'cancelled',
        slaOutcome: 'auto_cancelled_unpaid',
        slaEnforcedAtMs: nowMs,
        escrowClosedAtMs: nowMs,
        resolutionNotes:
          order.resolutionNotes ||
          'Auto-cancelled after 24h Pi funding SLA expired. Reserved harvest inventory restored.',
        updatedAtMs: nowMs,
      };
      const persisted = piStore.updateOrderWithInventoryRestore(updatedOrder, true);
      await notifySlaParticipants({
        order: persisted.order,
        triggerKey: `sla:cancel:${order.id}`,
        title: `24h Funding SLA Expired · ${order.orderNumber}`,
        body: `Unpaid contract ${order.orderNumber} (${order.quantityKg.toLocaleString()} kg ${order.cropName}) was auto-cancelled and reserved stock was restored.`,
        outcome: 'auto_cancelled_unpaid',
      });
      return {
        enforced: true,
        action: 'auto_cancelled_unpaid',
        order: persisted.order,
        ...(persisted.listing ? { listing: persisted.listing } : {}),
      };
    }

    const isLiveOrder =
      order.paymentMode === 'mainnet' &&
      Boolean(order.piPaymentId) &&
      !order.piPaymentId.startsWith('PI-PREVIEW-');
    if (!isLiveOrder) {
      return {
        enforced: false,
        statusCode: 409,
        reason: 'Contract does not have a verified Pi Mainnet escrow payment.',
      };
    }

    const piApiKey = resolvePiApiKey();
    const walletSeed = resolvePiWalletSeed();
    if (!piApiKey || !walletSeed || !isValidStellarSecretChecksum(walletSeed)) {
      return {
        enforced: false,
        statusCode: 503,
        reason:
          'Server PI_API_KEY and PI_WALLET_PRIVATE_SEED are required to execute automated Pi A2U SLA settlements.',
      };
    }

    if (sla.recommendedAction === 'sla_refund_buyer') {
      const payout = await executePiA2uTransfer({
        orderId: order.id,
        orderNumber: order.orderNumber,
        sourcePaymentId: order.piPaymentId,
        direction: 'buyer_refund',
        amountPi: order.totalPi,
        memo: `SLA Refund ${order.orderNumber}`,
      });
      const updatedOrder: ServerPiOrder = {
        ...order,
        status: 'refunded',
        slaOutcome: 'auto_refunded_dispatch_overdue',
        slaEnforcedAtMs: nowMs,
        escrowClosedAtMs: nowMs,
        piPayoutPaymentId: payout.paymentId,
        piPayoutTxId: payout.txid,
        piPayoutDirection: payout.direction,
        piPayoutRecipientUid: payout.recipientUid,
        piPayoutStatus: 'completed',
        piPayoutAmountPi: payout.amountPi,
        resolutionNotes:
          order.resolutionNotes ||
          'Automatic buyer Pi A2U refund enforced after 72h producer dispatch SLA expired.',
        updatedAtMs: nowMs,
      };
      const persisted = piStore.updateOrderWithInventoryRestore(updatedOrder, true);
      await notifySlaParticipants({
        order: persisted.order,
        triggerKey: `sla:refund:${order.id}`,
        title: `72h Dispatch SLA Refunded · ${order.orderNumber}`,
        body: `Producer dispatch window expired on ${order.orderNumber}. ${order.totalPi.toFixed(
          2
        )} π was automatically refunded to the buyer and stock was restored.`,
        outcome: 'auto_refunded_dispatch_overdue',
      });
      return {
        enforced: true,
        action: 'auto_refunded_dispatch_overdue',
        order: persisted.order,
        ...(persisted.listing ? { listing: persisted.listing } : {}),
        payout,
      };
    }

    // sla_release_producer
    const listingForOrder = piStore.getListing(order.listingId);
    const targetProducerUid = order.farmerPiUid || listingForOrder?.farmerPiUid || '';
    if (!targetProducerUid) {
      const dayIso = new Date(nowMs).toISOString().slice(0, 10);
      const key = `sla:missing_uid:${order.id}:${dayIso}`;
      if (!piStore.hasRecentAlertDispatch(order.farmerId, key, 24 * SLA_HOUR_MS)) {
        await deliverAlertToOwner({
          ownerId: order.farmerId,
          alertId: `sla-${order.id}`,
          triggerKey: key,
          triggerType: 'sla_enforcement',
          title: `Inspection SLA Ready · Link Pi UID for ${order.orderNumber}`,
          body: `The buyer inspection window for ${order.orderNumber} (${order.totalPi.toFixed(
            2
          )} π) has expired. Connect your Pi account in Profile or claim payout from Orders to auto-release funds.`,
          url: '/#orders',
          metadata: { orderId: order.id, orderNumber: order.orderNumber },
        }).catch(() => {});
      }
      return {
        enforced: false,
        statusCode: 400,
        reason: 'Producer Pi UID is required before automated Pi A2U release can be executed.',
      };
    }

    const payout = await executePiA2uTransfer({
      orderId: order.id,
      orderNumber: order.orderNumber,
      sourcePaymentId: order.piPaymentId,
      direction: 'producer_release',
      amountPi: order.totalPi,
      recipientUid: targetProducerUid,
      memo: `SLA Release ${order.orderNumber}`,
    });
    const updatedOrder: ServerPiOrder = {
      ...order,
      status: 'delivered',
      slaOutcome: 'auto_released_inspection_expired',
      slaEnforcedAtMs: nowMs,
      escrowClosedAtMs: nowMs,
      deliveryConfirmedVia: order.deliveryConfirmedVia || 'manual',
      piPayoutPaymentId: payout.paymentId,
      piPayoutTxId: payout.txid,
      piPayoutDirection: payout.direction,
      piPayoutRecipientUid: payout.recipientUid,
      piPayoutStatus: 'completed',
      piPayoutAmountPi: payout.amountPi,
      resolutionNotes:
        order.resolutionNotes ||
        'Automatic producer Pi A2U release enforced after buyer inspection SLA window expired.',
      updatedAtMs: nowMs,
    };
    const persisted = piStore.updateOrderWithInventoryRestore(updatedOrder, false);
    await notifySlaParticipants({
      order: persisted.order,
      triggerKey: `sla:release:${order.id}`,
      title: `Inspection SLA Auto-Released · ${order.orderNumber}`,
      body: `Inspection window expired without dispute on ${order.orderNumber}. ${order.totalPi.toFixed(
        2
      )} π has been released to the producer.`,
      outcome: 'auto_released_inspection_expired',
    });
    return {
      enforced: true,
      action: 'auto_released_inspection_expired',
      order: persisted.order,
      payout,
    };
  };

  const runEscrowSlaSweep = async (): Promise<{ checked: number; enforcedCount: number }> => {
    if (isRunningEscrowSlaSweep) {
      return { checked: 0, enforcedCount: 0 };
    }
    isRunningEscrowSlaSweep = true;
    try {
      const nowMs = Date.now();
      const activeOrders = piStore.listActiveSlaOrders();
      let enforcedCount = 0;
      for (const order of activeOrders) {
        const sla = evaluateServerOrderSla(order, nowMs);
        if (!sla.breached || sla.recommendedAction === 'none') continue;
        try {
          const outcome = await enforceSlaForOrder(order, nowMs);
          if (outcome.enforced) {
            enforcedCount += 1;
          }
        } catch (err) {
          console.error(`Automated SLA sweep failed for order ${order.orderNumber}:`, err);
        }
      }
      return { checked: activeOrders.length, enforcedCount };
    } finally {
      isRunningEscrowSlaSweep = false;
    }
  };

  app.post('/api/orders/:orderId/enforce-sla', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi or Google authentication required.' });
      return;
    }
    const orderId = typeof req.params?.orderId === 'string' ? req.params.orderId.trim() : '';
    if (!SAFE_ID_REGEX.test(orderId)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const order = piStore.getOrder(orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found on server Pi ledger.' });
      return;
    }
    const callerUids = getCallerUids(caller);
    const isParticipant =
      callerUids.includes(order.buyerId) ||
      callerUids.includes(order.farmerId) ||
      Boolean(order.distributorOwnerId && callerUids.includes(order.distributorOwnerId)) ||
      (await isAdminCaller(caller));
    if (!isParticipant) {
      res.status(403).json({ error: 'Forbidden: you are not a party to this order.' });
      return;
    }
    if (['delivered', 'refunded', 'cancelled'].includes(order.status)) {
      res.json({ enforced: false, reason: 'Order is already closed.', order });
      return;
    }

    try {
      const result = await enforceSlaForOrder(order, Date.now());
      if (!result.enforced && result.statusCode && result.statusCode >= 400) {
        res.status(result.statusCode).json({
          enforced: false,
          error: result.reason || 'Unable to enforce escrow SLA.',
        });
        return;
      }
      res.json({
        enforced: result.enforced,
        ...(result.action ? { action: result.action } : {}),
        ...(result.reason ? { reason: result.reason } : {}),
        ...(result.order ? { order: result.order } : {}),
        ...(result.listing ? { listing: result.listing } : {}),
        ...(result.payout ? { payout: result.payout } : {}),
      });
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      res.status(statusCode).json({
        enforced: false,
        error: err instanceof Error ? err.message : 'Unable to execute automated SLA enforcement.',
      });
    }
  });

  app.get('/api/push/config', (_req, res) => {
    res.json({
      publicKey: vapidPublicKey,
      webPushReady,
      emailConfigured: emailProviderConfigured,
      smsConfigured: smsProviderConfigured,
      evaluatorIntervalMs: BACKGROUND_EVAL_INTERVAL_MS,
    });
  });

  app.get('/api/push/preferences', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }
    const existing = piStore.getNotificationPreferences(caller.uid);
    const defaultEmail =
      caller.authType === 'firebase' && caller.email ? caller.email.toLowerCase() : undefined;
    const preferences: ServerNotificationPreferences = existing
      ? {
          orderLifecycleEnabled: true,
          rfqChatEnabled: true,
          coldChainDisputeEnabled: true,
          ...existing,
        }
      : {
          ownerId: caller.uid,
          pushEnabled: true,
          emailEnabled: false,
          ...(defaultEmail ? { email: defaultEmail } : {}),
          smsEnabled: false,
          orderLifecycleEnabled: true,
          rfqChatEnabled: true,
          coldChainDisputeEnabled: true,
          updatedAtMs: Date.now(),
        };
    if (
      !existing &&
      caller.authType === 'firebase' &&
      defaultEmail &&
      ENV_ADMIN_EMAILS.has(defaultEmail)
    ) {
      piStore.upsertNotificationPreferences(preferences);
    }
    const subscriptionCount = piStore.listPushSubscriptionsForUser(caller.uid).length;
    res.json({
      preferences,
      subscriptionCount,
      webPushReady,
      emailConfigured: emailProviderConfigured,
      smsConfigured: smsProviderConfigured,
    });
  });

  app.put('/api/push/preferences', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }
    const raw = req.body?.preferences;
    if (!raw || typeof raw !== 'object') {
      res.status(400).json({ error: 'Missing notification preferences payload.' });
      return;
    }

    const pushEnabled = raw.pushEnabled !== false;
    const emailEnabled = Boolean(raw.emailEnabled);
    const smsEnabled = Boolean(raw.smsEnabled);
    const orderLifecycleEnabled = raw.orderLifecycleEnabled !== false;
    const rfqChatEnabled = raw.rfqChatEnabled !== false;
    const coldChainDisputeEnabled = raw.coldChainDisputeEnabled !== false;
    const emailRaw = sanitizeText(raw.email || '', 160).toLowerCase();
    const phoneRaw = sanitizeText(raw.phone || '', 32).replace(/[\s()-]+/g, '');
    const corridorHubId = sanitizeText(raw.corridorHubId || '', 64) || undefined;

    if (emailEnabled && (!emailRaw || !isValidEmailAddress(emailRaw))) {
      res.status(400).json({ error: 'Enter a valid email address to enable email triggers.' });
      return;
    }
    if (emailRaw && !isValidEmailAddress(emailRaw)) {
      res.status(400).json({ error: 'Invalid email address format.' });
      return;
    }
    if (smsEnabled && (!phoneRaw || !isValidE164Phone(phoneRaw))) {
      res.status(400).json({
        error: 'Enter an international E.164 phone number (e.g. +233241234567) for SMS alerts.',
      });
      return;
    }
    if (phoneRaw && !isValidE164Phone(phoneRaw)) {
      res.status(400).json({
        error: 'Phone number must be in E.164 format starting with + and country code.',
      });
      return;
    }

    const preferences: ServerNotificationPreferences = {
      ownerId: caller.uid,
      pushEnabled,
      emailEnabled,
      ...(emailRaw ? { email: emailRaw } : {}),
      smsEnabled,
      ...(phoneRaw ? { phone: phoneRaw } : {}),
      ...(corridorHubId ? { corridorHubId } : {}),
      orderLifecycleEnabled,
      rfqChatEnabled,
      coldChainDisputeEnabled,
      updatedAtMs: Date.now(),
    };
    piStore.upsertNotificationPreferences(preferences);
    const subscriptionCount = piStore.listPushSubscriptionsForUser(caller.uid).length;
    res.json({
      preferences,
      subscriptionCount,
      emailConfigured: emailProviderConfigured,
      smsConfigured: smsProviderConfigured,
    });
  });

  app.post('/api/push/subscribe', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }
    const sub = req.body?.subscription;
    const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint.trim() : '';
    const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
    const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth.trim() : '';

    if (
      !isValidPushEndpoint(endpoint) ||
      p256dh.length < 16 ||
      p256dh.length > 256 ||
      auth.length < 8 ||
      auth.length > 128
    ) {
      res.status(400).json({ error: 'Invalid Web Push subscription payload.' });
      return;
    }

    const nowMs = Date.now();
    const record: ServerPushSubscription = {
      id: `sub-${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      ownerId: caller.uid,
      endpoint,
      p256dh,
      auth,
      userAgent: sanitizeText(req.headers['user-agent'] || 'browser', 180) || 'browser',
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    piStore.upsertPushSubscription(record);

    const existingPrefs = piStore.getNotificationPreferences(caller.uid);
    piStore.upsertNotificationPreferences({
      ...(existingPrefs || {
        ownerId: caller.uid,
        emailEnabled: false,
        smsEnabled: false,
      }),
      ownerId: caller.uid,
      pushEnabled: true,
      updatedAtMs: nowMs,
    });

    const subscriptionCount = piStore.listPushSubscriptionsForUser(caller.uid).length;
    res.status(201).json({ subscribed: true, subscriptionCount });
  });

  app.delete('/api/push/subscribe', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (endpoint && isValidPushEndpoint(endpoint)) {
      piStore.deletePushSubscriptionByEndpoint(caller.uid, endpoint);
    } else {
      for (const sub of piStore.listPushSubscriptionsForUser(caller.uid)) {
        piStore.deletePushSubscriptionByEndpoint(caller.uid, sub.endpoint);
      }
    }
    const subscriptionCount = piStore.listPushSubscriptionsForUser(caller.uid).length;
    res.json({ subscribed: subscriptionCount > 0, subscriptionCount });
  });

  app.post('/api/push/test', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }
    const dispatches = await deliverAlertToOwner({
      ownerId: caller.uid,
      alertId: 'test-alert',
      triggerKey: `test:${caller.uid}:${Date.now()}`,
      triggerType: 'test',
      title: 'Agric on Pi Alert Test',
      body: 'Background price & weather notifications are connected to your Agric on Pi watchlist.',
      url: '/#news',
      metadata: { test: true },
    });
    const subscriptionCount = piStore.listPushSubscriptionsForUser(caller.uid).length;
    res.json({ dispatches, subscriptionCount });
  });

  app.post('/api/alerts/sync', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }

    const hasAlertsPayload = Array.isArray(req.body?.alerts);
    const rawAlerts = hasAlertsPayload ? req.body.alerts : [];
    const cleanedAlerts: ServerPiAlert[] = [];
    for (const item of rawAlerts.slice(0, 60)) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const cropQuery = sanitizeText(item.cropQuery, 80);
      const category = sanitizeText(item.category, 60);
      const condition =
        item.condition === 'above' ? 'above' : item.condition === 'below' ? 'below' : '';
      const targetPricePi = Number(item.targetPricePi);
      const region = sanitizeText(item.region, 80);
      if (
        !SAFE_ID_REGEX.test(id) ||
        cropQuery.length < 1 ||
        (category !== 'All' && !VALID_LISTING_CATEGORIES.has(category)) ||
        !condition ||
        !Number.isFinite(targetPricePi) ||
        targetPricePi <= 0 ||
        targetPricePi > 100000 ||
        region.length < 1
      ) {
        continue;
      }
      cleanedAlerts.push({
        id,
        ownerId: caller.uid,
        cropQuery,
        category,
        condition,
        targetPricePi: Number(targetPricePi.toFixed(4)),
        region,
        rainAlertEnabled: Boolean(item.rainAlertEnabled),
        active: item.active !== false,
        createdAtMs: Number.isFinite(Number(item.createdAtMs))
          ? Number(item.createdAtMs)
          : Date.now(),
      });
    }

    if (hasAlertsPayload) {
      piStore.syncAlertsForUser(caller.uid, cleanedAlerts);
    }

    if (Array.isArray(req.body?.lots)) {
      const cleanedLots: ServerAlertMarketLot[] = [];
      for (const lot of req.body.lots.slice(0, 120)) {
        if (!lot || typeof lot !== 'object') continue;
        const id = typeof lot.id === 'string' ? lot.id.trim() : '';
        const cropName = sanitizeText(lot.cropName, 80);
        const category = sanitizeText(lot.category, 60);
        const farmName = sanitizeText(lot.farmName, 100);
        const region = sanitizeText(lot.region, 80);
        const pricePerKgPi = Number(lot.pricePerKgPi);
        const availableKg = Number(lot.availableKg);
        const status = lot.status === 'active' ? 'active' : 'paused';
        if (
          !SAFE_ID_REGEX.test(id) ||
          cropName.length < 1 ||
          !VALID_LISTING_CATEGORIES.has(category) ||
          !Number.isFinite(pricePerKgPi) ||
          pricePerKgPi <= 0 ||
          !Number.isFinite(availableKg) ||
          availableKg < 0 ||
          (!getPiNetworkStatus().sandbox && id.startsWith(TESTNET_LISTING_PREFIX))
        ) {
          continue;
        }
        cleanedLots.push({
          id,
          cropName,
          category,
          farmName: farmName || 'Agric on Pi Farm',
          region: region || 'Global Corridor',
          pricePerKgPi,
          availableKg,
          status,
          updatedAtMs: Date.now(),
        });
      }
      if (cleanedLots.length > 0) {
        piStore.upsertAlertMarketSnapshot(cleanedLots);
      }
    }

    res.json({ synced: cleanedAlerts.length });
  });

  app.post('/api/alerts/evaluate', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }
    const result = await runAlertEvaluation({
      ownerId: caller.uid,
      cooldownMs: MANUAL_ALERT_COOLDOWN_MS,
    });
    res.json(result);
  });

  app.get('/api/notifications', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }
    const notifications = piStore.listAlertDispatchesForUsers(getCallerUids(caller), 60);
    res.json({ notifications });
  });

  app.delete('/api/notifications', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }
    for (const uid of getCallerUids(caller)) {
      piStore.clearAlertDispatchesForUser(uid);
    }
    res.json({ cleared: true });
  });

  const TRADE_LIFECYCLE_TRIGGER_TYPES = new Set<
    Exclude<AlertTriggerType, 'price_match' | 'rain_warning' | 'sla_enforcement' | 'test'>
  >(['chat_message', 'rfq_update', 'order_escrow', 'shipment_tracking', 'dispute_alert']);
  const ALLOWED_NOTIFICATION_ROUTES = new Set<
    '/#trade' | '/#network' | '/#orders' | '/#news' | '/#admin'
  >(['/#trade', '/#network', '/#orders', '/#news', '/#admin']);
  const tradeNotificationRateBuckets = new Map<string, number[]>();

  app.post('/api/notifications/trade-event', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authenticated session required.' });
      return;
    }

    const nowMs = Date.now();
    const recentHits = (tradeNotificationRateBuckets.get(caller.uid) || []).filter(
      (ts) => nowMs - ts < 60_000
    );
    if (recentHits.length >= 35) {
      res.status(429).json({ error: 'Notification rate limit exceeded. Try again shortly.' });
      return;
    }
    recentHits.push(nowMs);
    tradeNotificationRateBuckets.set(caller.uid, recentHits);

    const bodyObj = req.body && typeof req.body === 'object' ? req.body : {};
    const triggerTypeRaw = typeof bodyObj.triggerType === 'string' ? bodyObj.triggerType.trim() : '';
    if (!TRADE_LIFECYCLE_TRIGGER_TYPES.has(triggerTypeRaw as any)) {
      res.status(400).json({ error: 'Invalid trade notification triggerType.' });
      return;
    }
    const triggerType = triggerTypeRaw as Exclude<
      AlertTriggerType,
      'price_match' | 'rain_warning' | 'sla_enforcement' | 'test'
    >;

    const triggerKey =
      typeof bodyObj.triggerKey === 'string' ? bodyObj.triggerKey.trim() : '';
    if (!/^[a-zA-Z0-9:_-]{4,140}$/.test(triggerKey)) {
      res.status(400).json({ error: 'Invalid trade notification triggerKey.' });
      return;
    }

    const urlRaw = typeof bodyObj.url === 'string' ? bodyObj.url.trim() : '/#orders';
    const url = ALLOWED_NOTIFICATION_ROUTES.has(urlRaw as any)
      ? (urlRaw as '/#trade' | '/#network' | '/#orders' | '/#news' | '/#admin')
      : '/#orders';

    const title = sanitizeText(bodyObj.title, 120);
    const body = sanitizeText(bodyObj.body, 320);
    if (title.length < 3 || body.length < 5) {
      res.status(400).json({ error: 'Notification title and body are required.' });
      return;
    }

    const alertIdRaw = typeof bodyObj.alertId === 'string' ? bodyObj.alertId.trim() : '';
    const alertId = SAFE_ID_REGEX.test(alertIdRaw) ? alertIdRaw : 'trade-lifecycle';

    const callerUids = getCallerUids(caller);
    const callerUidSet = new Set(callerUids);
    const rawRecipients: unknown[] = Array.isArray(bodyObj.recipientIds) ? bodyObj.recipientIds : [];
    const recipientIds: string[] = Array.from(
      new Set<string>(
        rawRecipients
          .slice(0, 6)
          .map((r: unknown) => (typeof r === 'string' ? r.trim() : ''))
          .filter((id: string) => SAFE_ID_REGEX.test(id) && !callerUidSet.has(id))
      )
    );

    const rawMeta =
      bodyObj.metadata && typeof bodyObj.metadata === 'object'
        ? (bodyObj.metadata as Record<string, unknown>)
        : {};
    const cleanMeta: Record<string, string | number | boolean> = {};
    for (const key of ['orderId', 'orderNumber', 'chatId', 'cropName', 'stage', 'event']) {
      const val = rawMeta[key];
      if (typeof val === 'string') {
        const trimmed = sanitizeText(val, 120);
        if (trimmed) cleanMeta[key] = trimmed;
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        cleanMeta[key] = val;
      } else if (typeof val === 'boolean') {
        cleanMeta[key] = val;
      }
    }

    const orderIdMeta = typeof cleanMeta.orderId === 'string' ? cleanMeta.orderId : '';
    const chatIdMeta = typeof cleanMeta.chatId === 'string' ? cleanMeta.chatId : '';
    if (!orderIdMeta && !chatIdMeta) {
      res.status(400).json({
        error: 'Trade lifecycle notifications must reference a valid orderId or chatId.',
      });
      return;
    }

    let verifiedRecipients = recipientIds;
    if (orderIdMeta) {
      const serverOrder = piStore.getOrder(orderIdMeta);
      const fsOrder =
        !serverOrder && caller.authType === 'firebase' && caller.firebaseIdToken
          ? await fetchFirestoreOrderDoc(orderIdMeta, caller.firebaseIdToken)
          : null;
      const targetOrder = serverOrder || fsOrder;
      if (targetOrder) {
        const isParty =
          callerUids.includes(targetOrder.buyerId) ||
          callerUids.includes(targetOrder.farmerId) ||
          Boolean(targetOrder.distributorOwnerId && callerUids.includes(targetOrder.distributorOwnerId)) ||
          (await isAdminCaller(caller));
        if (!isParty) {
          res.status(403).json({ error: 'Forbidden: caller is not a party to this order.' });
          return;
        }
        const allowedOrderTargets = new Set(
          [
            targetOrder.buyerId,
            targetOrder.buyerPiUid,
            targetOrder.farmerId,
            targetOrder.farmerPiUid,
            targetOrder.distributorOwnerId,
          ].filter((v): v is string => Boolean(v && SAFE_ID_REGEX.test(v)))
        );
        verifiedRecipients = recipientIds.filter((id) => allowedOrderTargets.has(id));
      }
    } else if (chatIdMeta) {
      const serverThread = piStore.getChatThread(chatIdMeta);
      const fsThread =
        !serverThread && caller.authType === 'firebase' && caller.firebaseIdToken
          ? await fetchFirestoreDocFields('chats', chatIdMeta, caller.firebaseIdToken)
          : null;
      if (serverThread) {
        if (
          !callerUids.includes(serverThread.participantAId) &&
          !callerUids.includes(serverThread.participantBId)
        ) {
          res.status(403).json({ error: 'Forbidden: caller is not a participant in this chat.' });
          return;
        }
        const allowedChatTargets = new Set([
          serverThread.participantAId,
          serverThread.participantBId,
        ]);
        verifiedRecipients = recipientIds.filter((id) => allowedChatTargets.has(id));
      } else if (fsThread) {
        const partA = readFsStr(fsThread, 'participantAId');
        const partB = readFsStr(fsThread, 'participantBId');
        if (!callerUids.includes(partA) && !callerUids.includes(partB)) {
          res.status(403).json({ error: 'Forbidden: caller is not a participant in this chat.' });
          return;
        }
        const allowedChatTargets = new Set([partA, partB].filter(Boolean));
        verifiedRecipients = recipientIds.filter((id) => allowedChatTargets.has(id));
      }
    }

    const notifyAdmins =
      Boolean(bodyObj.notifyAdmins) &&
      triggerType === 'dispute_alert' &&
      cleanMeta.event === 'dispute_escalated';

    if (verifiedRecipients.length === 0 && !notifyAdmins) {
      res.json({ dispatched: 0 });
      return;
    }

    const dispatches = await deliverTradeLifecycleNotification({
      recipients: verifiedRecipients,
      excludeUids: callerUids,
      notifyAdmins,
      alertId,
      triggerKey,
      triggerType,
      title,
      body,
      url,
      metadata: cleanMeta,
    });
    res.json({ dispatched: dispatches.length });
  });

  // Standalone Pi Network Profile Persistence (Pi Browser / Pi Sandbox & Mainnet without Google Auth)
  app.get('/api/pi/profile', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }
    res.json({ profile: piStore.getPiProfile(caller.uid) });
  });

  app.put('/api/pi/profile', async (req, res) => {
    const caller = await requirePiChatAuth(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi authentication required.' });
      return;
    }
    const incoming = req.body?.profile;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Missing profile payload.' });
      return;
    }

    const displayName = sanitizeText(incoming.displayName, 100);
    const organization = sanitizeText(incoming.organization, 120);
    const region = sanitizeText(incoming.region, 80);
    const role =
      typeof incoming.role === 'string' && VALID_ROLES.has(incoming.role)
        ? incoming.role
        : 'trader';

    if (displayName.length < 1 || organization.length < 1 || region.length < 1) {
      res.status(400).json({ error: 'Display name, organization, and region are required.' });
      return;
    }

    const piUsername = sanitizeText(incoming.piUsername, 64) || caller.username;
    const piWalletAddress = sanitizeText(incoming.piWalletAddress, 128);
    const phone = sanitizeText(incoming.phone, 32);
    const ghanaPostGps = sanitizeText(incoming.ghanaPostGps, 20);
    const plusCode = sanitizeText(incoming.plusCode, 32);
    const what3words = sanitizeText(incoming.what3words, 80);
    const landmark = sanitizeText(incoming.landmark, 120);
    const lat = Number(incoming.latitude);
    const lng = Number(incoming.longitude);

    const saved: ServerPiProfile = {
      uid: caller.uid,
      piUid: caller.uid,
      displayName,
      role,
      organization,
      region,
      ...(piUsername ? { piUsername } : {}),
      ...(piWalletAddress ? { piWalletAddress } : {}),
      ...(phone ? { phone } : {}),
      ...(ghanaPostGps ? { ghanaPostGps } : {}),
      ...(plusCode ? { plusCode } : {}),
      ...(what3words ? { what3words } : {}),
      ...(landmark ? { landmark } : {}),
      ...(typeof incoming.latitude === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90
        ? { latitude: lat }
        : {}),
      ...(typeof incoming.longitude === 'number' && Number.isFinite(lng) && lng >= -180 && lng <= 180
        ? { longitude: lng }
        : {}),
      updatedAtMs: Date.now(),
    };

    piStore.upsertPiProfile(saved);
    res.json({ profile: saved });
  });

  // Self-Service Account & Personal Data Deletion (GDPR & Pi Ecosystem Privacy Compliance)
  app.delete('/api/account', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified Pi or Google authentication required to delete your account.' });
      return;
    }
    const uids = getCallerUids(caller);
    const activeCount = piStore.countActiveEscrowOrdersForUsers(uids);
    if (activeCount > 0) {
      res.status(409).json({
        error: `You currently have ${activeCount} active escrow contract(s) in progress (funded, in transit, or disputed). Settle or refund active escrows before deleting your account.`,
      });
      return;
    }
    const summary = piStore.deleteAccountData(uids);
    res.json({ deleted: true, summary });
  });

  // Partner KYC Verification & Escalated Dispute Arbitration Admin Endpoints
  app.get('/api/admin/status', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    const isAdmin = await isAdminCaller(caller);
    res.json({
      isAdmin,
      uid: caller.uid,
      email: caller.email || null,
    });
  });

  const VALID_MODERATION_TARGET_TYPES = new Set<ServerModerationTargetType>(['listing', 'partner']);
  const VALID_MODERATION_REASONS = new Set<ServerModerationReason>([
    'counterfeit_docs',
    'off_platform_payment',
    'misleading_grade',
    'non_delivery',
    'spam_or_abuse',
  ]);
  const VALID_MODERATION_STATUSES = new Set<ServerModerationStatus>([
    'open',
    'resolved',
    'dismissed',
  ]);
  const VALID_MODERATION_ACTIONS = new Set<ServerModerationAction>([
    'none',
    'pause_listing',
    'reject_partner',
  ]);

  app.post('/api/reports', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Sign in with Pi or Google before submitting a safety report.' });
      return;
    }

    const targetTypeRaw = typeof req.body?.targetType === 'string' ? req.body.targetType.trim() : '';
    const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId.trim() : '';
    const targetLabel = sanitizeText(req.body?.targetLabel, 120);
    const reasonRaw = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const details = sanitizeText(req.body?.details, 400);

    if (
      !VALID_MODERATION_TARGET_TYPES.has(targetTypeRaw as ServerModerationTargetType) ||
      !SAFE_ID_REGEX.test(targetId) ||
      targetLabel.length < 2 ||
      !VALID_MODERATION_REASONS.has(reasonRaw as ServerModerationReason) ||
      details.length < 10
    ) {
      res.status(400).json({
        error: 'Provide a valid target, reason, and at least 10 characters describing the safety issue.',
      });
      return;
    }

    const nowMs = Date.now();
    const reporterName =
      sanitizeText(req.body?.reporterName, 100) ||
      (caller.piUsername ? `@${caller.piUsername}` : caller.email || 'Marketplace Member');

    const report: ServerModerationReport = {
      id: `rep_${crypto.randomBytes(10).toString('hex')}`,
      reporterId: caller.uid,
      reporterName,
      targetType: targetTypeRaw as ServerModerationTargetType,
      targetId,
      targetLabel,
      reason: reasonRaw as ServerModerationReason,
      details,
      status: 'open',
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    piStore.createModerationReport(report);
    res.status(201).json({ report });
  });

  const VALID_SUPPORT_CATEGORIES = new Set<ServerSupportTicketCategory>([
    'escrow_dispute',
    'kyc_review',
    'account_deletion',
    'safety_appeal',
    'general',
  ]);
  const VALID_SUPPORT_STATUSES = new Set<ServerSupportTicketStatus>(['open', 'resolved']);
  const supportRateMap = new Map<string, number[]>();

  app.post('/api/support-tickets', async (req, res) => {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : '') ||
      req.ip ||
      'unknown';
    const nowMs = Date.now();
    const recentHits = (supportRateMap.get(clientIp) || []).filter((ts) => nowMs - ts < 900_000);
    if (recentHits.length >= 8) {
      res.status(429).json({
        error: 'Too many support requests from this network. Please wait 15 minutes or email our desk directly.',
      });
      return;
    }

    const requesterName = sanitizeText(req.body?.requesterName, 80);
    const requesterEmail =
      typeof req.body?.requesterEmail === 'string'
        ? req.body.requesterEmail.trim().toLowerCase().slice(0, 120)
        : '';
    const categoryRaw = typeof req.body?.category === 'string' ? req.body.category.trim() : 'general';
    const referenceCode = sanitizeText(req.body?.referenceCode, 80);
    const message = sanitizeText(req.body?.message, 1500);

    if (
      requesterName.length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requesterEmail) ||
      !VALID_SUPPORT_CATEGORIES.has(categoryRaw as ServerSupportTicketCategory) ||
      message.length < 10
    ) {
      res.status(400).json({
        error: 'Provide your name, a valid reply email address, category, and at least 10 characters describing your request.',
      });
      return;
    }

    recentHits.push(nowMs);
    supportRateMap.set(clientIp, recentHits);

    const caller = await requireSettlementCaller(req);
    const ticketNumber = `SUP-${crypto.randomInt(100000, 999999)}`;
    const ticket: ServerSupportTicket = {
      id: `sup_${crypto.randomBytes(10).toString('hex')}`,
      ticketNumber,
      requesterName,
      requesterEmail,
      ...(caller?.uid ? { requesterUid: caller.uid } : {}),
      category: categoryRaw as ServerSupportTicketCategory,
      ...(referenceCode ? { referenceCode } : {}),
      message,
      status: 'open',
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    piStore.createSupportTicket(ticket);
    res.status(201).json({
      ticketNumber: ticket.ticketNumber,
      status: ticket.status,
      createdAtMs: ticket.createdAtMs,
    });
  });

  app.get('/api/admin/queue', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    if (!(await isAdminCaller(caller))) {
      res.status(403).json({ error: 'Forbidden: verified administrator privileges required.' });
      return;
    }
    const producers = piStore.listAllProducers();
    const disputedOrders = piStore.listDisputedOrders();
    const reports = piStore.listModerationReports();
    const supportTickets = piStore.listSupportTickets();
    res.json({
      producers,
      disputedOrders,
      reports,
      supportTickets,
      piReadiness: buildAdminPiReadiness(),
    });
  });

  app.get('/api/admin/pi-readiness', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    if (!(await isAdminCaller(caller))) {
      res.status(403).json({ error: 'Forbidden: verified administrator privileges required.' });
      return;
    }
    res.json(buildAdminPiReadiness());
  });

  app.post('/api/admin/pi-readiness/test', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    if (!(await isAdminCaller(caller))) {
      res.status(403).json({ error: 'Forbidden: verified administrator privileges required.' });
      return;
    }

    const readiness = buildAdminPiReadiness();
    const piApiKey = resolvePiApiKey();
    const walletSeed = resolvePiWalletSeed();
    const validationInfo = resolvePiValidationKeyInfo();

    let apiKeyCheck: {
      ok: boolean;
      status: string;
      message: string;
      httpStatus?: number;
    };
    if (!piApiKey) {
      apiKeyCheck = {
        ok: false,
        status: 'missing',
        message: 'PI_API_KEY is not configured in server Secrets.',
      };
    } else {
      try {
        const probeRes = await fetch(`${PI_API_BASE}/payments/agripi-readiness-probe-000`, {
          method: 'GET',
          headers: { Authorization: `Key ${piApiKey}` },
          signal: AbortSignal.timeout(6000),
        });
        if (probeRes.status === 401 || probeRes.status === 403) {
          apiKeyCheck = {
            ok: false,
            status: 'rejected',
            httpStatus: probeRes.status,
            message:
              'Pi Network API rejected PI_API_KEY. Verify your Pi Mainnet Server API Key from develop.pi.',
          };
        } else if (probeRes.status === 404 || probeRes.status === 400 || probeRes.ok) {
          apiKeyCheck = {
            ok: true,
            status: 'verified',
            httpStatus: probeRes.status,
            message: 'Pi Network API accepted PI_API_KEY authentication.',
          };
        } else {
          apiKeyCheck = {
            ok: false,
            status: 'upstream_error',
            httpStatus: probeRes.status,
            message: `Pi Network API responded with HTTP ${probeRes.status}.`,
          };
        }
      } catch {
        apiKeyCheck = {
          ok: false,
          status: 'unreachable',
          message: 'Unable to reach https://api.minepi.com/v2 within timeout.',
        };
      }
    }

    let walletSeedCheck: {
      ok: boolean;
      status: string;
      message: string;
    };
    if (!walletSeed) {
      walletSeedCheck = {
        ok: false,
        status: 'missing',
        message: 'PI_WALLET_PRIVATE_SEED is not configured in server Secrets.',
      };
    } else if (!isValidPiWalletSeedFormat(walletSeed)) {
      walletSeedCheck = {
        ok: false,
        status: 'invalid_format',
        message:
          'PI_WALLET_PRIVATE_SEED must be a 56-character Stellar secret seed starting with S.',
      };
    } else if (!isValidStellarSecretChecksum(walletSeed)) {
      walletSeedCheck = {
        ok: false,
        status: 'invalid_checksum',
        message:
          'PI_WALLET_PRIVATE_SEED failed Stellar StrKey CRC16 checksum validation (check for typos).',
      };
    } else {
      walletSeedCheck = {
        ok: true,
        status: 'verified',
        message:
          'PI_WALLET_PRIVATE_SEED passes Stellar StrKey format & checksum checks for A2U escrow payouts.',
      };
    }

    const validationKeyCheck = !validationInfo.key
      ? {
          ok: false,
          status: 'missing',
          source: 'missing' as const,
          message:
            'PI_VALIDATION_KEY is missing and no public/validation-key.txt file was found (/validation-key.txt returns 404).',
        }
      : {
          ok: true,
          status: 'verified',
          source: validationInfo.source,
          byteLength: Buffer.byteLength(validationInfo.key, 'utf8'),
          message: `Domain verification active at /validation-key.txt (${
            validationInfo.source === 'env' ? 'PI_VALIDATION_KEY Secret' : 'static validation-key.txt'
          }, ${Buffer.byteLength(validationInfo.key, 'utf8')} bytes).`,
        };

    const sandboxCheck = {
      ok: true,
      status: 'mainnet_locked',
      message: 'Strictly locked to Pi Mainnet (Sandbox/Testnet disabled).',
    };

    const appStudioValidationInfo = resolvePiAppValidationInfo();
    const appStudioValidationCheck = !appStudioValidationInfo.configured
      ? {
          ok: false,
          status: 'missing',
          source: 'missing' as const,
          message:
            'public/pi-app-validation.txt is missing. Add the exact token line with no whitespace or HTML.',
        }
      : !appStudioValidationInfo.formatValid
      ? {
          ok: false,
          status: 'invalid_format',
          source: 'file' as const,
          byteLength: appStudioValidationInfo.byteLength,
          message:
            'public/pi-app-validation.txt must contain only the single-line token with no quotes, JSON, HTML, or trailing newline.',
        }
      : {
          ok: true,
          status: 'verified',
          source: 'file' as const,
          byteLength: appStudioValidationInfo.byteLength,
          message: `Static App Studio token ready at /pi-app-validation.txt (${appStudioValidationInfo.byteLength} bytes, exact plain text). Pi auth uses server-side App Studio token exchange.`,
        };

    const storageCheck = readiness.dataDirExplicit
      ? {
          ok: true,
          status: 'explicit_volume',
          message:
            'PI_DATA_DIR is explicitly configured for persistent SQLite WAL (synchronous=FULL) and upload blob storage.',
        }
      : {
          ok: false,
          status: 'local_default',
          message:
            'PI_DATA_DIR is unset; using container-local ./data (SQLite WAL synchronous=FULL). Mount a persistent volume or upgrade to cloud storage for multi-instance Mainnet durability.',
        };

    res.json({
      checkedAtMs: Date.now(),
      readiness,
      checks: {
        apiKeyCheck,
        walletSeedCheck,
        validationKeyCheck,
        sandboxCheck,
        appStudioValidationCheck,
        storageCheck,
      },
    });
  });

  app.patch('/api/admin/support-tickets/:ticketId', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    if (!(await isAdminCaller(caller))) {
      res.status(403).json({ error: 'Forbidden: verified administrator privileges required.' });
      return;
    }

    const ticketId = typeof req.params?.ticketId === 'string' ? req.params.ticketId.trim() : '';
    if (!SAFE_ID_REGEX.test(ticketId)) {
      res.status(400).json({ error: 'Invalid support ticket identifier.' });
      return;
    }

    const existingTicket = piStore.getSupportTicket(ticketId);
    if (!existingTicket) {
      res.status(404).json({ error: 'Support ticket not found.' });
      return;
    }

    const statusRaw = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    const adminNotes = sanitizeText(req.body?.adminNotes, 300);
    if (!VALID_SUPPORT_STATUSES.has(statusRaw as ServerSupportTicketStatus)) {
      res.status(400).json({ error: 'status must be "open" or "resolved".' });
      return;
    }
    if (statusRaw === 'resolved' && adminNotes.length < 3) {
      res.status(400).json({ error: 'Provide resolution notes (at least 3 characters).' });
      return;
    }

    const reviewedByName =
      sanitizeText(req.body?.reviewedByName, 100) ||
      caller.email ||
      (caller.piUsername ? `@${caller.piUsername}` : 'Agric on Pi Support Admin');

    const updatedTicket: ServerSupportTicket = {
      ...existingTicket,
      status: statusRaw as ServerSupportTicketStatus,
      reviewedByName,
      ...(adminNotes ? { adminNotes } : {}),
      updatedAtMs: Date.now(),
    };
    if (!adminNotes) {
      delete updatedTicket.adminNotes;
    }

    piStore.updateSupportTicket(updatedTicket);
    res.json({ ticket: updatedTicket });
  });

  app.patch('/api/admin/reports/:reportId', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    if (!(await isAdminCaller(caller))) {
      res.status(403).json({ error: 'Forbidden: verified administrator privileges required.' });
      return;
    }

    const reportId = typeof req.params?.reportId === 'string' ? req.params.reportId.trim() : '';
    if (!SAFE_ID_REGEX.test(reportId)) {
      res.status(400).json({ error: 'Invalid report identifier.' });
      return;
    }

    const existingReport = piStore.getModerationReport(reportId);
    if (!existingReport) {
      res.status(404).json({ error: 'Safety report not found.' });
      return;
    }

    const nextStatusRaw = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    const actionRaw = typeof req.body?.actionTaken === 'string' ? req.body.actionTaken.trim() : 'none';
    const reviewNotes = sanitizeText(req.body?.reviewNotes, 300);

    if (!VALID_MODERATION_STATUSES.has(nextStatusRaw as ServerModerationStatus)) {
      res.status(400).json({ error: 'status must be "open", "resolved", or "dismissed".' });
      return;
    }
    if (!VALID_MODERATION_ACTIONS.has(actionRaw as ServerModerationAction)) {
      res.status(400).json({ error: 'Invalid moderation action requested.' });
      return;
    }
    if (nextStatusRaw !== 'open' && reviewNotes.length < 3) {
      res.status(400).json({
        error: 'Provide review notes (at least 3 characters) when resolving or dismissing a safety report.',
      });
      return;
    }

    const reviewedByName =
      sanitizeText(req.body?.reviewedByName, 100) ||
      caller.email ||
      (caller.piUsername ? `@${caller.piUsername}` : 'Agric on Pi Compliance Admin');
    const nowMs = Date.now();
    const actionTaken = actionRaw as ServerModerationAction;

    let updatedListing: ServerPiListing | undefined;
    let updatedProducer: ServerPiProducer | undefined;

    if (actionTaken === 'pause_listing' && existingReport.targetType === 'listing') {
      const targetListing = piStore.getListing(existingReport.targetId);
      if (targetListing && targetListing.status !== 'paused') {
        updatedListing = piStore.upsertListing({
          ...targetListing,
          status: 'paused',
        });
      }
    } else if (actionTaken === 'reject_partner' && existingReport.targetType === 'partner') {
      const targetPartner = piStore.getProducer(existingReport.targetId);
      if (targetPartner) {
        updatedProducer = piStore.upsertProducer({
          ...targetPartner,
          verificationStatus: 'rejected',
          verificationNotes: reviewNotes || 'Rejected following safety compliance review.',
          reviewedByName,
          reviewedAtMs: nowMs,
          updatedAtMs: nowMs,
        });
      }
    }

    const updatedReport: ServerModerationReport = {
      ...existingReport,
      status: nextStatusRaw as ServerModerationStatus,
      actionTaken,
      reviewedByName,
      ...(reviewNotes ? { reviewNotes } : {}),
      updatedAtMs: nowMs,
    };
    if (!reviewNotes) {
      delete updatedReport.reviewNotes;
    }

    piStore.updateModerationReport(updatedReport);
    res.json({
      report: updatedReport,
      ...(updatedListing ? { listing: updatedListing } : {}),
      ...(updatedProducer ? { producer: updatedProducer } : {}),
    });
  });

  app.patch('/api/admin/producers/:producerId/verify', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    if (!(await isAdminCaller(caller))) {
      res.status(403).json({ error: 'Forbidden: verified administrator privileges required.' });
      return;
    }

    const producerId =
      typeof req.params?.producerId === 'string' ? req.params.producerId.trim() : '';
    if (!SAFE_ID_REGEX.test(producerId)) {
      res.status(400).json({ error: 'Invalid partner producer ID.' });
      return;
    }

    const nextStatus =
      req.body?.verificationStatus === 'verified' ||
      req.body?.verificationStatus === 'rejected' ||
      req.body?.verificationStatus === 'pending'
        ? (req.body.verificationStatus as ServerPiProducer['verificationStatus'])
        : null;
    if (!nextStatus) {
      res.status(400).json({
        error: 'verificationStatus must be "pending", "verified", or "rejected".',
      });
      return;
    }

    const existing = piStore.getProducer(producerId);
    if (!existing) {
      res.status(404).json({ error: 'Partner KYC record not found.' });
      return;
    }

    const verificationNotes = sanitizeText(req.body?.verificationNotes, 300);
    if (nextStatus === 'rejected' && verificationNotes.length < 3) {
      res.status(400).json({
        error: 'Provide review notes (at least 3 characters) when rejecting a partner KYC submission.',
      });
      return;
    }

    const reviewedByName =
      sanitizeText(req.body?.reviewedByName, 100) ||
      caller.email ||
      (caller.piUsername ? `@${caller.piUsername}` : 'Agric on Pi Compliance Admin');

    const updated: ServerPiProducer = {
      ...existing,
      verificationStatus: nextStatus,
      ...(verificationNotes ? { verificationNotes } : {}),
      reviewedByName,
      reviewedAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    if (!verificationNotes) {
      delete updated.verificationNotes;
    }

    piStore.upsertProducer(updated);
    res.json({ producer: updated });
  });

  app.post('/api/admin/orders/:orderId/arbitrate', async (req, res) => {
    const caller = await requireSettlementCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Verified authentication required.' });
      return;
    }
    if (!(await isAdminCaller(caller))) {
      res.status(403).json({ error: 'Forbidden: verified administrator privileges required.' });
      return;
    }

    const orderId = typeof req.params?.orderId === 'string' ? req.params.orderId.trim() : '';
    if (!SAFE_ID_REGEX.test(orderId)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }

    const decisionRaw = typeof req.body?.decision === 'string' ? req.body.decision.trim() : '';
    const decision: A2uDirection | null =
      decisionRaw === 'producer_release' || decisionRaw === 'buyer_refund'
        ? decisionRaw
        : null;
    if (!decision) {
      res.status(400).json({
        error: 'decision must be "producer_release" or "buyer_refund".',
      });
      return;
    }

    const notes = sanitizeText(req.body?.notes, 300);
    if (notes.length < 3) {
      res.status(400).json({
        error: 'Provide arbitration notes (at least 3 characters) before closing a disputed contract.',
      });
      return;
    }

    const order = piStore.getOrder(orderId);
    if (!order) {
      res.status(404).json({ error: 'Disputed order not found on Pi ledger.' });
      return;
    }
    if (order.status !== 'disputed') {
      res.status(409).json({
        error: `Only "disputed" orders can be arbitrated (current status: "${order.status}").`,
      });
      return;
    }

    const arbitratedBy =
      sanitizeText(req.body?.arbitratedBy, 100) ||
      caller.email ||
      (caller.piUsername ? `@${caller.piUsername}` : 'Agric on Pi Compliance Admin');

    const isLiveOrder =
      order.paymentMode === 'mainnet' &&
      Boolean(order.piPaymentId) &&
      !order.piPaymentId.startsWith('PI-PREVIEW-');

    if (!isLiveOrder) {
      res.status(409).json({
        error:
          'Arbitration settlement requires a verified Pi Mainnet escrow payment.',
      });
      return;
    }

    let payoutUpdate: Partial<ServerPiOrder> = {};
    let settledPayout: SettledA2uPayout | undefined;
    const targetProducerUid =
      order.farmerPiUid ||
      piStore.getListing(order.listingId)?.farmerPiUid ||
      (await fetchFirestoreListingDoc(order.listingId, caller.firebaseIdToken))?.farmerPiUid ||
      '';
    try {
      const payout = await executePiA2uTransfer({
        orderId,
        orderNumber: order.orderNumber,
        sourcePaymentId: order.piPaymentId,
        direction: decision,
        amountPi: order.totalPi,
        ...(decision === 'producer_release' ? { recipientUid: targetProducerUid } : {}),
        memo: `Agric on Pi Admin Arbitration ${order.orderNumber}`,
      });
      settledPayout = payout;
      payoutUpdate = {
        piPayoutPaymentId: payout.paymentId,
        piPayoutTxId: payout.txid,
        piPayoutDirection: payout.direction,
        piPayoutRecipientUid: payout.recipientUid,
        piPayoutStatus: 'completed',
        piPayoutAmountPi: payout.amountPi,
      };
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 502;
      res.status(statusCode).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to execute Pi App-to-User payout for admin arbitration.',
      });
      return;
    }

    const nextOrder: ServerPiOrder = {
      ...order,
      status: decision === 'buyer_refund' ? 'refunded' : 'delivered',
      disputeArbitratedBy: arbitratedBy,
      disputeArbitrationNotes: notes,
      resolutionNotes: notes,
      ...payoutUpdate,
      updatedAtMs: Date.now(),
    };

    const persisted = piStore.updateOrderWithInventoryRestore(
      nextOrder,
      decision === 'buyer_refund'
    );
    void deliverTradeLifecycleNotification({
      recipients: [
        { uid: order.buyerId, linkedUid: order.buyerPiUid },
        { uid: order.farmerId, linkedUid: order.farmerPiUid },
      ],
      excludeUids: getCallerUids(caller),
      alertId: `order-${order.id}`,
      triggerKey: `order:arbitrated:${order.id}`,
      triggerType: 'dispute_alert',
      title: `Arbitration Ruling · ${order.orderNumber}`,
      body:
        decision === 'buyer_refund'
          ? `Compliance arbitration refunded ${order.totalPi.toFixed(2)} π to the buyer (${notes}).`
          : `Compliance arbitration released ${order.totalPi.toFixed(2)} π to ${order.farmName} (${notes}).`,
      url: '/#orders',
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        cropName: order.cropName,
        event: 'dispute_arbitrated',
      },
    });
    res.json({
      order: persisted.order,
      ...(persisted.listing ? { listing: persisted.listing } : {}),
      ...(settledPayout ? { payout: settledPayout } : {}),
    });
  });

  // Public Pi Ecosystem Compliance & Support Routes (served as direct HTML before SPA fallback)
  const renderTermsPage = (_req: express.Request, res: express.Response) => {
    const supportEmail = getSupportEmail();
    res.status(200).type('text/html; charset=utf-8').send(
      renderComplianceHtmlPage({
        title: 'Terms of Service',
        subtitle:
          'Terms governing wholesale agricultural listings, verified partner directories, and Pi Network escrow trade on Agric on Pi Wholesale Exchange.',
        effectiveDate: '2026-12-05',
        activePath: '/terms',
        sections: [
          {
            heading: '1. Marketplace Scope, Eligibility & Operator Notice',
            paragraphs: [
              'Agric on Pi ("Agric on Pi") is a B2B agricultural commodity and cold-chain logistics marketplace enabling farmers, cooperatives, wholesale traders, distributors, and buyers to discover regional harvest supply and settle physical trade via Pi (π).',
              'You must be at least 18 years old and possess legal authority to contract on behalf of yourself or your registered agricultural business. You are solely responsible for complying with local food safety, phytosanitary, and export regulations.',
            ],
          },
          {
            heading: '2. Pi Network Ecosystem & Escrow Conduct',
            paragraphs: [
              'Agric on Pi integrates official Pi Network SDK v2.0 authentication and payment verification for commercial goods and logistics services. Agric on Pi is not a bank, securities broker, or fiat money transmitter; Pi funds remain tied strictly to verified commercial supply contracts.',
              'All commercial orders initiated on Agric on Pi must settle through server-verified Pi Escrow. Soliciting off-platform payments or pressuring counterparties to bypass inspection windows violates these Terms and triggers immediate account suspension.',
            ],
          },
          {
            heading: '3. Merchant Accuracy, Prohibited Items & Moderation',
            paragraphs: [
              'Sellers must accurately represent crop grades, moisture inspection certificates, minimum order quantities, tonnage, and commercial pickup locators. Non-agricultural contraband, counterfeit inputs, and falsified KYC or lab documents are strictly prohibited.',
              'Agric on Pi compliance administrators review safety reports and may pause listings, revoke partner verification badges, or freeze disputed escrows pending arbitration.',
            ],
          },
          {
            heading: '4. Disclaimers, Limitation of Liability & Notices',
            paragraphs: [
              'Wholesale trade involves physical agricultural goods and third-party haulage. To the maximum extent permitted by applicable law, Agric on Pi provides the marketplace platform "as is" and limits platform liability for transit delays or force-majeure crop loss to the disputed transaction administration fee, if any.',
              `Formal terms inquiries, legal notices, or merchant suspension appeals may be sent to ${supportEmail} or filed at /support.`,
            ],
          },
        ],
      })
    );
  };

  const renderPrivacyPage = (_req: express.Request, res: express.Response) => {
    const supportEmail = getSupportEmail();
    res.status(200).type('text/html; charset=utf-8').send(
      renderComplianceHtmlPage({
        title: 'Privacy Policy',
        subtitle:
          'How Agric on Pi collects, protects, uses, and deletes Pi Network identifiers, business KYC records, pickup locators, and alert subscriptions.',
        effectiveDate: '2026-12-05',
        activePath: '/privacy',
        sections: [
          {
            heading: '1. Information We Collect',
            paragraphs: [
              'Account & Identity Data: When authenticating with Pi Network SDK or Google Auth, Agric on Pi stores your verified Pi UID, Pi @username, display name, role, organization name, region, and optional email/phone supplied for contract coordination or requested alerts.',
              'Trade & Compliance Data: Harvest listings, RFQs, escrow contracts, order chat messages, Proof-of-Delivery records, and optional business KYC registration numbers or export license files submitted by partners.',
              'Technical Data: Optional browser Web Push subscription endpoints (when explicitly enabled by you) and commercial pickup coordinates/digital codes.',
            ],
          },
          {
            heading: '2. Strict KYC Privacy & No Sale of Personal Data',
            paragraphs: [
              'Agric on Pi never sells, rents, or shares your personal information with third-party advertising networks or data brokers.',
              'Business registration numbers and uploaded KYC license documents are stripped from all public marketplace and partner directory endpoints. Only the submitting partner owner and authorized Agric on Pi compliance administrators can view KYC documents via authenticated private endpoints.',
            ],
          },
          {
            heading: '3. Third-Party Processors & Anonymized Market History',
            paragraphs: [
              'Authentication and settlement verification rely on Pi Network APIs (api.minepi.com) and optional Firebase Authentication/Firestore cloud sync. Public commodity price history records settled unit prices without exposing buyer or farmer private identities. Weather and FX conversion feeds request regional hub coordinates or ticker rates without transmitting personal identifiers.',
            ],
          },
          {
            heading: '4. Retention, Notification Controls & Data Deletion Rights',
            paragraphs: [
              'You may disable Web Push alerts, clear notification dispatch logs, or pause active listings anytime inside the Alerts and Listings tabs.',
              `To request full account or personal/KYC data deletion (completed within 7 business days, subject to active escrow dispute retention), submit an "Account / Data Deletion Request" at /support or email ${supportEmail} from your registered account email or include your Pi @username.`,
            ],
          },
        ],
      })
    );
  };

  const renderEscrowPolicyPage = (_req: express.Request, res: express.Response) => {
    const supportEmail = getSupportEmail();
    res.status(200).type('text/html; charset=utf-8').send(
      renderComplianceHtmlPage({
        title: 'Escrow & Dispute Policy',
        subtitle:
          'Milestone protection rules, cargo inspection windows, QR delivery confirmation, and App-to-User (A2U) arbitration.',
        effectiveDate: '2026-12-05',
        activePath: '/escrow-policy',
        sections: [
          {
            heading: '1. Funding & Inventory Reservation',
            paragraphs: [
              'Staging a wholesale contract reserves the contracted tonnage from the harvest listing immediately. Buyers sign payment in the Pi Wallet SDK; Agric on Pi performs server-side approval and blockchain verification before marking the order escrow_funded.',
            ],
          },
          {
            heading: '2. Inspection Windows & QR Delivery Release',
            paragraphs: [
              'Contracts specify an agreed inspection window (1 to 336 hours). Upon arrival, the buyer or assigned local distributor inspects weight and quality grade, captures Proof of Delivery photos or signature, and scans the Order QR release pass to confirm delivery and release settlement.',
            ],
          },
          {
            heading: '3. Cargo Disputes & Neutral Arbitration',
            paragraphs: [
              'If damaged cargo, weight shortage, or grade mismatch occurs prior to release, either party may open a dispute with photographic or lab evidence. Disputed escrows freeze settlement until resolved mutually or escalated to Agric on Pi Compliance Arbitration.',
              `Verified compliance administrators review waybills, moisture certificates, and POD records before executing an App-to-User producer release or full buyer refund. Escalation desk: ${supportEmail}.`,
            ],
          },
        ],
      })
    );
  };

  const renderSupportPage = (_req: express.Request, res: express.Response) => {
    const supportEmail = getSupportEmail();
    const scriptNonce = crypto.randomBytes(16).toString('base64');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          `script-src 'nonce-${scriptNonce}'`,
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data:",
          "connect-src 'self'",
          "frame-ancestors 'self' https://*.pinet.com https://*.minepi.com",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
      );
    }
    const supportFormHtml = `
      <section class="card" id="support-form-card">
        <h2>Submit a Support, KYC, or Data Deletion Request</h2>
        <p>Submit an inquiry below for a tracked ticket reference, or email <a class="email" href="mailto:${escapeHtml(supportEmail)}">${escapeHtml(supportEmail)}</a>. Our operations desk responds within 24–48 business hours.</p>
        <form id="public-support-form" class="form-grid">
          <div class="form-row">
            <div>
              <label class="field-label" for="sup-name">Your Name or Business</label>
              <input class="field" id="sup-name" name="requesterName" type="text" required maxlength="80" placeholder="e.g. Kwame Mensah / GreenLine Cold-Chain" />
            </div>
            <div>
              <label class="field-label" for="sup-email">Reply Email Address</label>
              <input class="field" id="sup-email" name="requesterEmail" type="email" required maxlength="120" placeholder="you@company.com" />
            </div>
          </div>
          <div class="form-row">
            <div>
              <label class="field-label" for="sup-category">Request Category</label>
              <select class="field" id="sup-category" name="category">
                <option value="escrow_dispute">Escrow / Delivery Dispute Assistance</option>
                <option value="kyc_review">Partner KYC &amp; Export License Review</option>
                <option value="account_deletion">Account / Data Deletion Request</option>
                <option value="safety_appeal">Listing Suspension or Moderation Appeal</option>
                <option value="general">General Support &amp; Pi Ecosystem Inquiry</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="sup-ref">Order #, Batch ID, or Pi @username (Optional)</label>
              <input class="field" id="sup-ref" name="referenceCode" type="text" maxlength="80" placeholder="e.g. AG-12345 or @pioneer" />
            </div>
          </div>
          <div>
            <label class="field-label" for="sup-msg">How can we help?</label>
            <textarea class="field" id="sup-msg" name="message" rows="4" required minlength="10" maxlength="1500" placeholder="Describe your escrow issue, KYC review question, or account deletion request..."></textarea>
          </div>
          <div>
            <button class="submit-btn" id="sup-submit" type="submit">Submit Support Request</button>
          </div>
          <div id="sup-status" class="status-box" role="status" aria-live="polite"></div>
        </form>
        <script nonce="${scriptNonce}">
          (function () {
            var form = document.getElementById('public-support-form');
            var btn = document.getElementById('sup-submit');
            var statusEl = document.getElementById('sup-status');
            if (!form || !btn || !statusEl) return;
            form.addEventListener('submit', function (e) {
              e.preventDefault();
              statusEl.className = 'status-box';
              statusEl.textContent = '';
              btn.disabled = true;
              btn.textContent = 'Submitting...';
              var payload = {
                requesterName: document.getElementById('sup-name').value,
                requesterEmail: document.getElementById('sup-email').value,
                category: document.getElementById('sup-category').value,
                referenceCode: document.getElementById('sup-ref').value,
                message: document.getElementById('sup-msg').value
              };
              fetch('/api/support-tickets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
              })
                .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
                .then(function (res) {
                  if (res.ok && res.d && res.d.ticketNumber) {
                    statusEl.className = 'status-box ok';
                    statusEl.textContent = 'Request received. Reference #' + res.d.ticketNumber + ' — our desk will reply to your email within 24-48 business hours.';
                    form.reset();
                  } else {
                    statusEl.className = 'status-box err';
                    statusEl.textContent = (res.d && res.d.error) ? res.d.error : 'Unable to submit support request.';
                  }
                })
                .catch(function () {
                  statusEl.className = 'status-box err';
                  statusEl.textContent = 'Network error while submitting request. Please email our desk directly.';
                })
                .finally(function () {
                  btn.disabled = false;
                  btn.textContent = 'Submit Support Request';
                });
            });
          })();
        </script>
      </section>
    `;
    res.status(200).type('text/html; charset=utf-8').send(
      renderComplianceHtmlPage({
        title: 'Merchant & Buyer Support',
        subtitle:
          'How to contact operations, escalate an escrow dispute, request account/data deletion, or check Pi Network readiness.',
        effectiveDate: '2026-12-05',
        activePath: '/support',
        sections: [
          {
            heading: '1. Direct Operations & Compliance Desk',
            paragraphs: [
              `Email our operations and compliance desk at ${supportEmail} (24–48 business hour response target) with your Order Number (e.g. AG-12345), Batch ID, or Partner Business Name for expedited assistance.`,
            ],
          },
          {
            heading: '2. In-App Reporting, Dispute Escalation & Account Deletion',
            paragraphs: [
              'Use "Report" inside any harvest lot drawer or partner directory card to flag counterfeit certificates, off-platform payment demands, or misleading grades.',
              'For active shipments in escrow_funded, in_transit, or disputed status, open the contract in Orders to attach cargo photos and escalate directly to Arbitration. To delete your account or KYC data, choose "Account / Data Deletion Request" in the form below.',
            ],
          },
          {
            heading: '3. Pi Network Mainnet Diagnostics',
            paragraphs: [
              'Agric on Pi runs exclusively inside Pi Browser SDK v2.0 on Pi Mainnet. Domain verification is exposed at /validation-key.txt and service health is published at /api/health.',
            ],
          },
        ],
        extraBodyHtml: supportFormHtml,
      })
    );
  };

  app.get('/terms', renderTermsPage);
  app.get('/terms-of-service', (_req, res) => res.redirect(301, '/terms'));
  app.get('/legal', (_req, res) => res.redirect(301, '/terms'));
  app.get('/privacy', renderPrivacyPage);
  app.get('/privacy-policy', (_req, res) => res.redirect(301, '/privacy'));
  app.get('/escrow-policy', renderEscrowPolicyPage);
  app.get('/escrow', (_req, res) => res.redirect(301, '/escrow-policy'));
  app.get('/support', renderSupportPage);
  app.get('/help', (_req, res) => res.redirect(301, '/support'));
  app.get('/support-desk', (_req, res) => res.redirect(301, '/support'));

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Agric on Pi server listening on http://0.0.0.0:${PORT}`);
  });

  // Periodic background price & weather alert evaluator (runs even when users close the app)
  const triggerBackgroundTick = () => {
    if (isEvaluatingBackgroundAlerts) return;
    isEvaluatingBackgroundAlerts = true;
    void runAlertEvaluation({ cooldownMs: DEFAULT_ALERT_COOLDOWN_MS })
      .catch((err) => {
        console.error('Background alert evaluation tick failed:', err);
      })
      .finally(() => {
        isEvaluatingBackgroundAlerts = false;
      });
  };
  setTimeout(triggerBackgroundTick, 15_000).unref();
  setInterval(triggerBackgroundTick, BACKGROUND_EVAL_INTERVAL_MS).unref();

  const triggerEscrowSlaTick = () => {
    void runEscrowSlaSweep().catch((err) => {
      console.error('Background escrow SLA sweep failed:', err);
    });
  };
  setTimeout(triggerEscrowSlaTick, 20_000).unref();
  setInterval(triggerEscrowSlaTick, ESCROW_SLA_SWEEP_INTERVAL_MS).unref();
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
