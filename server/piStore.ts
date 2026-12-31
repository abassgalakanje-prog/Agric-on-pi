import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface VerifiedPiCaller {
  uid: string;
  username: string;
}

export type MediaMimeType = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

export interface MediaAttachment {
  id: string;
  url: string;
  name: string;
  mimeType: MediaMimeType;
  sizeBytes: number;
  uploadedAtMs: number;
}

export type UploadPurpose =
  | 'harvest_photo'
  | 'inspection_cert'
  | 'kyc_license'
  | 'dispute_proof'
  | 'pod_photo'
  | 'pod_signature';

export interface UploadedMediaRecord extends MediaAttachment {
  ownerId: string;
  sha256: string;
  purpose: UploadPurpose;
  fileNameOnDisk: string;
}

export interface ServerChatThread {
  id: string;
  participantAId: string;
  participantAName: string;
  participantARole: string;
  participantBId: string;
  participantBName: string;
  participantBRole: string;
  contextType: 'direct' | 'listing' | 'order' | 'partner';
  contextId?: string;
  contextLabel?: string;
  lastMessageText: string;
  lastSenderId: string;
  lastMessageAtMs: number;
}

export type RfqQuoteStatus = 'open' | 'accepted' | 'declined' | 'countered' | 'converted';

export interface ServerRfqQuote {
  listingId: string;
  cropName: string;
  farmName: string;
  farmerId: string;
  buyerId: string;
  quantityKg: number;
  unitPricePi: number;
  listedUnitPricePi: number;
  totalPi: number;
  logisticsMode: 'local_distributor' | 'farm_pickup';
  escrowInspectionHours: number;
  notes?: string;
  status: RfqQuoteStatus;
  respondedByUid?: string;
  respondedAtMs?: number;
  orderId?: string;
  orderNumber?: string;
}

export interface ServerChatMessage {
  id: string;
  chatId: string;
  participantAId: string;
  participantBId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  body: string;
  messageType?: 'text' | 'rfq_quote';
  quote?: ServerRfqQuote;
  createdAtMs: number;
  updatedAtMs?: number;
}

export interface ServerDistributorReview {
  id: string;
  orderId: string;
  orderNumber: string;
  distributorId: string;
  distributorName: string;
  farmerId: string;
  farmerName: string;
  rating: number;
  comment: string;
  deliveryRegion: string;
  createdAtMs: number;
}

export type A2uDirection = 'producer_release' | 'buyer_refund';

export interface SettledA2uPayout {
  paymentId: string;
  txid: string;
  direction: A2uDirection;
  recipientUid: string;
  amountPi: number;
  status: 'completed';
  settledAtMs: number;
}

export interface ServerVerifiedPiPayment {
  paymentId: string;
  txid: string;
  orderId?: string;
  userUid?: string;
  amountPi?: number;
  network: 'sandbox' | 'mainnet';
  verified: boolean;
  completedAtMs: number;
}

export interface ServerPiOrder {
  id: string;
  orderNumber: string;
  shipmentBatchId?: string;
  buyerId: string;
  buyerName: string;
  farmerId: string;
  farmName: string;
  listingId: string;
  cropName: string;
  quantityKg: number;
  unitPricePi: number;
  totalPi: number;
  logisticsMode: 'local_distributor' | 'farm_pickup';
  distributorId?: string;
  distributorOwnerId?: string;
  distributorName: string;
  deliveryRegion: string;
  pickupGhanaPostGps?: string;
  deliveryGhanaPostGps?: string;
  deliveryPlusCode?: string;
  deliveryLandmark?: string;
  status: string;
  piPaymentId: string;
  piTxId: string;
  paymentMode?: string;
  escrowInspectionHours?: number;
  escrowReleaseCode?: string;
  verifiedReleaseCode?: string;
  deliveryConfirmedVia?: 'manual' | 'qr_scan';
  deliveryConfirmedByUid?: string;
  deliveryConfirmedByName?: string;
  buyerPiUsername?: string;
  buyerPiUid?: string;
  farmerPiUid?: string;
  farmerPiWallet?: string;
  piPayoutPaymentId?: string;
  piPayoutTxId?: string;
  piPayoutDirection?: A2uDirection;
  piPayoutRecipientUid?: string;
  piPayoutStatus?: 'completed' | 'preview_simulated';
  piPayoutAmountPi?: number;
  dispatchNotes?: string;
  disputeReason?: string;
  disputeEvidence?: MediaAttachment[];
  disputeEscalated?: boolean;
  disputeEscalatedByUid?: string;
  disputeEscalationNotes?: string;
  disputeArbitratedBy?: string;
  disputeArbitrationNotes?: string;
  proofOfDeliveryPhotos?: MediaAttachment[];
  proofOfDeliverySignatureUrl?: string;
  proofOfDeliverySignerName?: string;
  resolutionNotes?: string;
  rfqChatId?: string;
  rfqMessageId?: string;
  fundingSlaHours?: number;
  dispatchSlaHours?: number;
  createdAtMs?: number;
  escrowFundedAtMs?: number;
  dispatchedAtMs?: number;
  escrowClosedAtMs?: number;
  fundingDeadlineAtMs?: number;
  dispatchDeadlineAtMs?: number;
  inspectionDeadlineAtMs?: number;
  slaOutcome?:
    | 'auto_cancelled_unpaid'
    | 'auto_refunded_dispatch_overdue'
    | 'auto_released_inspection_expired';
  slaEnforcedAtMs?: number;
  carrierVehiclePlate?: string;
  carrierDriverName?: string;
  carrierDriverPhone?: string;
  estimatedArrivalAtMs?: number;
  trackingStage?: ShipmentTrackingStage;
  lastCheckpointLabel?: string;
  lastCheckpointAtMs?: number;
  liveLocationLat?: number;
  liveLocationLng?: number;
  liveLocationUpdatedAtMs?: number;
  liveLocationSharing?: boolean;
  coldChainTargetMinC?: number;
  coldChainTargetMaxC?: number;
  coldChainMaxHumidityPct?: number;
  latestTempC?: number;
  latestHumidityPct?: number;
  coldChainBreachCount?: number;
  trackingEventCount?: number;
  updatedAtMs: number;
}

export type ShipmentTrackingEventType =
  | 'checkpoint'
  | 'gps_ping'
  | 'cold_chain_log'
  | 'eta_update';

export type ShipmentTrackingStage =
  | 'staged_at_farm'
  | 'departed_origin'
  | 'hub_checkpoint'
  | 'customs_inspection'
  | 'out_for_delivery'
  | 'arrived_dropoff';

export type TrackingActorRole = 'farmer' | 'distributor' | 'buyer' | 'admin';

export interface ServerShipmentTrackingEvent {
  id: string;
  orderId: string;
  eventType: ShipmentTrackingEventType;
  stage?: ShipmentTrackingStage;
  checkpointLabel: string;
  ghanaPostGps?: string;
  plusCode?: string;
  latitude?: number;
  longitude?: number;
  temperatureC?: number;
  humidityPct?: number;
  coldChainAlert?: boolean;
  estimatedArrivalAtMs?: number;
  carrierVehiclePlate?: string;
  carrierDriverName?: string;
  carrierDriverPhone?: string;
  notes?: string;
  recordedByUid: string;
  recordedByName: string;
  recordedByRole: TrackingActorRole;
  recordedAtMs: number;
}

export interface ServerPiListing {
  id: string;
  farmerId: string;
  farmerPiUid?: string;
  farmerPiUsername?: string;
  farmName: string;
  cropName: string;
  category: string;
  qualityGrade: string;
  pricePerKgPi: number;
  moqKg: number;
  availableKg: number;
  harvestDate: string;
  region: string;
  ghanaPostGps?: string;
  plusCode?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  imageKey: string;
  harvestPhotos?: MediaAttachment[];
  inspectionDocs?: MediaAttachment[];
  packagingNotes: string;
  status: 'active' | 'paused' | 'sold_out';
  lastOrderId?: string;
  createdAtMs: number;
}

export interface ServerPiProducer {
  id: string;
  ownerId: string;
  businessName: string;
  partnerType: 'farmer' | 'distributor' | 'buyer';
  region: string;
  specialty: string;
  capacityTonsPerMonth: number;
  deliveryRadiusKm: number;
  coldChainAvailable: boolean;
  ghanaPostGps?: string;
  plusCode?: string;
  what3words?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  businessRegNumber?: string;
  kycDocs?: MediaAttachment[];
  verificationStatus: 'pending' | 'verified' | 'rejected';
  verificationNotes?: string;
  reviewedByName?: string;
  reviewedAtMs?: number;
  isPublic: boolean;
  updatedAtMs: number;
}

export interface ServerPiAlert {
  id: string;
  ownerId: string;
  cropQuery: string;
  category: string;
  condition: 'below' | 'above';
  targetPricePi: number;
  region: string;
  rainAlertEnabled: boolean;
  active: boolean;
  createdAtMs: number;
}

export interface ServerPiProfile {
  uid: string;
  displayName: string;
  role: string;
  organization: string;
  region: string;
  piUid: string;
  piUsername?: string;
  piWalletAddress?: string;
  phone?: string;
  ghanaPostGps?: string;
  plusCode?: string;
  what3words?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  updatedAtMs: number;
}

export type ServerCropCategory =
  | 'Grains & Cereals'
  | 'Fresh Produce'
  | 'Root & Tubers'
  | 'Cash Crops'
  | 'Finished Products'
  | 'Farm Inputs';

export interface ServerTradePriceRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  listingId: string;
  cropName: string;
  cropKey: string;
  category: ServerCropCategory;
  region: string;
  unitPricePi: number;
  quantityKg: number;
  totalPi: number;
  dateIso: string;
  settledAtMs: number;
}

export interface ServerMarketRatesCache {
  usdPerPi: number;
  eurPerPi: number;
  change24hUsdPct: number | null;
  source: 'coingecko' | 'okx_frankfurter' | 'cached' | 'reference_fallback';
  sourceLabel: string;
  fetchedAtMs: number;
  fetchedAt: string;
}

export interface ServerPushSubscription {
  id: string;
  ownerId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ServerNotificationPreferences {
  ownerId: string;
  pushEnabled: boolean;
  emailEnabled: boolean;
  email?: string;
  smsEnabled: boolean;
  phone?: string;
  corridorHubId?: string;
  orderLifecycleEnabled?: boolean;
  rfqChatEnabled?: boolean;
  coldChainDisputeEnabled?: boolean;
  updatedAtMs: number;
}

export type AlertTriggerType =
  | 'price_match'
  | 'rain_warning'
  | 'sla_enforcement'
  | 'chat_message'
  | 'rfq_update'
  | 'order_escrow'
  | 'shipment_tracking'
  | 'dispute_alert'
  | 'test';
export type AlertDispatchChannel = 'web_push' | 'email' | 'sms' | 'in_app_log';
export type AlertDispatchStatus = 'sent' | 'logged' | 'unconfigured' | 'failed';

export interface ServerAlertDispatch {
  id: string;
  ownerId: string;
  alertId: string;
  triggerKey: string;
  triggerType: AlertTriggerType;
  channel: AlertDispatchChannel;
  status: AlertDispatchStatus;
  title: string;
  body: string;
  detail?: string;
  metadata?: Record<string, unknown>;
  dispatchedAtMs: number;
}

export interface ServerAlertMarketLot {
  id: string;
  cropName: string;
  category: string;
  farmName: string;
  region: string;
  pricePerKgPi: number;
  availableKg: number;
  status: string;
  updatedAtMs: number;
}

export type ServerModerationTargetType = 'listing' | 'partner';
export type ServerModerationReason =
  | 'counterfeit_docs'
  | 'off_platform_payment'
  | 'misleading_grade'
  | 'non_delivery'
  | 'spam_or_abuse';
export type ServerModerationStatus = 'open' | 'resolved' | 'dismissed';
export type ServerModerationAction = 'none' | 'pause_listing' | 'reject_partner';

export interface ServerModerationReport {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: ServerModerationTargetType;
  targetId: string;
  targetLabel: string;
  reason: ServerModerationReason;
  details: string;
  status: ServerModerationStatus;
  actionTaken?: ServerModerationAction;
  reviewedByName?: string;
  reviewNotes?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ServerSupportTicketCategory =
  | 'escrow_dispute'
  | 'kyc_review'
  | 'account_deletion'
  | 'safety_appeal'
  | 'general';
export type ServerSupportTicketStatus = 'open' | 'resolved';

export interface ServerSupportTicket {
  id: string;
  ticketNumber: string;
  requesterName: string;
  requesterEmail: string;
  requesterUid?: string;
  category: ServerSupportTicketCategory;
  referenceCode?: string;
  message: string;
  status: ServerSupportTicketStatus;
  adminNotes?: string;
  reviewedByName?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

const VALID_SERVER_CATEGORIES = new Set<ServerCropCategory>([
  'Grains & Cereals',
  'Fresh Produce',
  'Root & Tubers',
  'Cash Crops',
  'Finished Products',
  'Farm Inputs',
]);

function normalizeCropKey(cropName: string): string {
  const cleaned = cropName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return cleaned.length >= 2 ? cleaned : 'commodity_lot';
}

function resolveTradeCategory(
  listingCategory: string | undefined,
  cropName: string
): ServerCropCategory {
  if (listingCategory && VALID_SERVER_CATEGORIES.has(listingCategory as ServerCropCategory)) {
    return listingCategory as ServerCropCategory;
  }
  const lower = cropName.toLowerCase();
  if (/flour|gari|farinha|shea|oil|butter|roasted|milled|paste/.test(lower)) {
    return 'Finished Products';
  }
  if (/seed|fertilizer|compost|npk|drip|irrigation|sprayer|tool|input/.test(lower)) {
    return 'Farm Inputs';
  }
  if (/tomato|onion|pepper|mango|pineapple|okra|cabbage|lettuce|plantain|banana/.test(lower)) {
    return 'Fresh Produce';
  }
  if (/cassava|yam|ginger|potato|cocoyam|taro/.test(lower)) {
    return 'Root & Tubers';
  }
  if (/cocoa|coffee|cashew|sesame|cotton|tea|tobacco/.test(lower)) {
    return 'Cash Crops';
  }
  return 'Grains & Cereals';
}

function toUtcDateIso(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : Date.now();
  return new Date(safeMs).toISOString().slice(0, 10);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseJsonPayload<T>(raw: unknown): T | null {
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function createPiStore(customDbPath?: string) {
  const projectRoot = path.resolve(__dirname, '..');
  const configuredDataDir = (process.env.PI_DATA_DIR || '').trim();
  const dataDir = configuredDataDir
    ? path.resolve(projectRoot, configuredDataDir)
    : path.join(projectRoot, 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  const dbPath = customDbPath ? path.resolve(customDbPath) : path.join(dataDir, 'agripi.db');
  const dbDir = path.dirname(dbPath);
  fs.mkdirSync(dbDir, { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = FULL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS pi_session_tokens (
      token_hash TEXT PRIMARY KEY,
      uid TEXT NOT NULL,
      username TEXT NOT NULL,
      expires_at_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_session_tokens_exp ON pi_session_tokens(expires_at_ms);

    CREATE TABLE IF NOT EXISTS pi_profiles (
      uid TEXT PRIMARY KEY,
      updated_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pi_producers (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      is_public INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_producers_public ON pi_producers(is_public, updated_at_ms DESC);

    CREATE TABLE IF NOT EXISTS pi_listings (
      id TEXT PRIMARY KEY,
      farmer_id TEXT NOT NULL,
      status TEXT NOT NULL,
      available_kg REAL NOT NULL,
      created_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_listings_farmer ON pi_listings(farmer_id, created_at_ms DESC);
    CREATE INDEX IF NOT EXISTS idx_pi_listings_status ON pi_listings(status, created_at_ms DESC);

    CREATE TABLE IF NOT EXISTS pi_orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL,
      buyer_id TEXT NOT NULL,
      farmer_id TEXT NOT NULL,
      distributor_owner_id TEXT,
      listing_id TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_orders_buyer ON pi_orders(buyer_id);
    CREATE INDEX IF NOT EXISTS idx_pi_orders_farmer ON pi_orders(farmer_id);
    CREATE INDEX IF NOT EXISTS idx_pi_orders_dist ON pi_orders(distributor_owner_id);

    CREATE TABLE IF NOT EXISTS pi_a2u_payouts (
      order_id TEXT PRIMARY KEY,
      source_payment_id TEXT NOT NULL UNIQUE,
      direction TEXT NOT NULL,
      payment_id TEXT NOT NULL,
      txid TEXT NOT NULL,
      recipient_uid TEXT NOT NULL,
      amount_pi REAL NOT NULL,
      settled_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pi_chat_threads (
      id TEXT PRIMARY KEY,
      participant_a_id TEXT NOT NULL,
      participant_b_id TEXT NOT NULL,
      last_message_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_chats_a ON pi_chat_threads(participant_a_id, last_message_at_ms DESC);
    CREATE INDEX IF NOT EXISTS idx_pi_chats_b ON pi_chat_threads(participant_b_id, last_message_at_ms DESC);

    CREATE TABLE IF NOT EXISTS pi_chat_messages (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      chat_id TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      FOREIGN KEY (chat_id) REFERENCES pi_chat_threads(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_pi_chat_messages_chat_seq ON pi_chat_messages(chat_id, seq ASC);

    CREATE TABLE IF NOT EXISTS pi_reviews (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE,
      created_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_reviews_created ON pi_reviews(created_at_ms DESC);

    CREATE TABLE IF NOT EXISTS pi_alerts (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_alerts_owner ON pi_alerts(owner_id, created_at_ms DESC);

    CREATE TABLE IF NOT EXISTS pi_uploads (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      name TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      purpose TEXT NOT NULL,
      file_name_on_disk TEXT NOT NULL,
      url TEXT NOT NULL,
      uploaded_at_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_uploads_owner ON pi_uploads(owner_id, uploaded_at_ms DESC);

    CREATE TABLE IF NOT EXISTS market_price_history (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE,
      crop_key TEXT NOT NULL,
      date_iso TEXT NOT NULL,
      settled_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_market_price_history_settled ON market_price_history(settled_at_ms DESC);
    CREATE INDEX IF NOT EXISTS idx_market_price_history_crop ON market_price_history(crop_key, settled_at_ms DESC);

    CREATE TABLE IF NOT EXISTS market_rates_cache (
      cache_key TEXT PRIMARY KEY,
      fetched_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS server_kv (
      kv_key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_push_subs_owner ON push_subscriptions(owner_id, updated_at_ms DESC);

    CREATE TABLE IF NOT EXISTS notification_preferences (
      owner_id TEXT PRIMARY KEY,
      updated_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alert_dispatches (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      alert_id TEXT NOT NULL,
      trigger_key TEXT NOT NULL,
      dispatched_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_alert_dispatches_owner ON alert_dispatches(owner_id, dispatched_at_ms DESC);
    CREATE INDEX IF NOT EXISTS idx_alert_dispatches_dedupe ON alert_dispatches(owner_id, trigger_key, dispatched_at_ms DESC);

    CREATE TABLE IF NOT EXISTS alert_market_snapshot (
      id TEXT PRIMARY KEY,
      updated_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pi_upload_blobs (
      id TEXT PRIMARY KEY,
      blob BLOB NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pi_moderation_reports (
      id TEXT PRIMARY KEY,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reporter_id TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_mod_reports_status ON pi_moderation_reports(status, updated_at_ms DESC);

    CREATE TABLE IF NOT EXISTS pi_support_tickets (
      id TEXT PRIMARY KEY,
      ticket_number TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_support_tickets_status ON pi_support_tickets(status, updated_at_ms DESC);

    CREATE TABLE IF NOT EXISTS pi_verified_payments (
      payment_id TEXT PRIMARY KEY,
      txid TEXT NOT NULL,
      order_id TEXT,
      user_uid TEXT,
      amount_pi REAL,
      network TEXT NOT NULL,
      verified INTEGER NOT NULL,
      completed_at_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pi_verified_payments_order ON pi_verified_payments(order_id);

    CREATE TABLE IF NOT EXISTS order_tracking_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      recorded_at_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_order_tracking_events_order ON order_tracking_events(order_id, recorded_at_ms DESC);
  `);

  const runInTransaction = <T>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure when transaction is no longer active
      }
      throw err;
    }
  };

  // Prepared statements
  const stmtUpsertToken = db.prepare(`
    INSERT INTO pi_session_tokens (token_hash, uid, username, expires_at_ms)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_hash) DO UPDATE SET
      uid = excluded.uid,
      username = excluded.username,
      expires_at_ms = excluded.expires_at_ms
  `);
  const stmtGetToken = db.prepare(`
    SELECT uid, username, expires_at_ms FROM pi_session_tokens WHERE token_hash = ?
  `);
  const stmtDeleteToken = db.prepare(`
    DELETE FROM pi_session_tokens WHERE token_hash = ?
  `);
  const stmtDeleteTokensByUid = db.prepare(`
    DELETE FROM pi_session_tokens WHERE uid = ?
  `);
  const stmtPruneExpiredTokens = db.prepare(`
    DELETE FROM pi_session_tokens WHERE expires_at_ms <= ?
  `);
  const stmtCountTokens = db.prepare(`
    SELECT COUNT(*) AS cnt FROM pi_session_tokens
  `);

  const stmtGetProfile = db.prepare(`SELECT payload_json FROM pi_profiles WHERE uid = ?`);
  const stmtUpsertProfile = db.prepare(`
    INSERT INTO pi_profiles (uid, updated_at_ms, payload_json)
    VALUES (?, ?, ?)
    ON CONFLICT(uid) DO UPDATE SET
      updated_at_ms = excluded.updated_at_ms,
      payload_json = excluded.payload_json
  `);
  const stmtDeleteProfile = db.prepare(`DELETE FROM pi_profiles WHERE uid = ?`);

  const stmtListPublicProducers = db.prepare(`
    SELECT payload_json FROM pi_producers WHERE is_public = 1 ORDER BY updated_at_ms DESC
  `);
  const stmtListAllProducers = db.prepare(`
    SELECT payload_json FROM pi_producers ORDER BY updated_at_ms DESC
  `);
  const stmtListProducersByOwner = db.prepare(`
    SELECT payload_json FROM pi_producers WHERE owner_id = ? ORDER BY updated_at_ms DESC
  `);
  const stmtDeleteProducer = db.prepare(`DELETE FROM pi_producers WHERE id = ?`);
  const stmtDeleteProducersByOwner = db.prepare(`DELETE FROM pi_producers WHERE owner_id = ?`);
  const stmtGetProducer = db.prepare(`SELECT payload_json FROM pi_producers WHERE id = ?`);
  const stmtUpsertProducer = db.prepare(`
    INSERT INTO pi_producers (id, owner_id, is_public, updated_at_ms, payload_json)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      owner_id = excluded.owner_id,
      is_public = excluded.is_public,
      updated_at_ms = excluded.updated_at_ms,
      payload_json = excluded.payload_json
  `);

  const stmtListPublicListings = db.prepare(`
    SELECT payload_json FROM pi_listings
    WHERE status IN ('active', 'sold_out')
    ORDER BY created_at_ms DESC
  `);
  const stmtListFarmerListings = db.prepare(`
    SELECT payload_json FROM pi_listings
    WHERE farmer_id = ?
    ORDER BY created_at_ms DESC
  `);
  const stmtGetListing = db.prepare(`SELECT payload_json FROM pi_listings WHERE id = ?`);
  const stmtUpsertListing = db.prepare(`
    INSERT INTO pi_listings (id, farmer_id, status, available_kg, created_at_ms, payload_json)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      farmer_id = excluded.farmer_id,
      status = excluded.status,
      available_kg = excluded.available_kg,
      created_at_ms = excluded.created_at_ms,
      payload_json = excluded.payload_json
  `);
  const stmtDeleteListing = db.prepare(`DELETE FROM pi_listings WHERE id = ?`);

  const stmtListOrdersForUser = db.prepare(`
    SELECT payload_json FROM pi_orders
    WHERE buyer_id = ? OR farmer_id = ? OR distributor_owner_id = ?
  `);
  const stmtCountActiveOrdersForUser = db.prepare(`
    SELECT COUNT(*) AS cnt FROM pi_orders
    WHERE (buyer_id = ? OR farmer_id = ? OR distributor_owner_id = ?)
      AND status IN ('escrow_funded', 'in_transit', 'disputed')
  `);
  const stmtHasOrdersForListing = db.prepare(`
    SELECT 1 AS found FROM pi_orders WHERE listing_id = ? LIMIT 1
  `);
  const stmtListDisputedOrders = db.prepare(`
    SELECT payload_json FROM pi_orders WHERE status = 'disputed' ORDER BY updated_at_ms DESC
  `);
  const stmtListActiveSlaOrders = db.prepare(`
    SELECT payload_json FROM pi_orders
    WHERE status IN ('pending_pi_payment', 'escrow_funded', 'in_transit')
    ORDER BY updated_at_ms ASC
  `);
  const stmtGetOrder = db.prepare(`SELECT payload_json FROM pi_orders WHERE id = ?`);
  const stmtInsertOrder = db.prepare(`
    INSERT INTO pi_orders (
      id, order_number, buyer_id, farmer_id, distributor_owner_id, listing_id, status, updated_at_ms, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtUpsertOrder = db.prepare(`
    INSERT INTO pi_orders (
      id, order_number, buyer_id, farmer_id, distributor_owner_id, listing_id, status, updated_at_ms, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      order_number = excluded.order_number,
      buyer_id = excluded.buyer_id,
      farmer_id = excluded.farmer_id,
      distributor_owner_id = excluded.distributor_owner_id,
      listing_id = excluded.listing_id,
      status = excluded.status,
      updated_at_ms = excluded.updated_at_ms,
      payload_json = excluded.payload_json
  `);

  const stmtListOrderTrackingEvents = db.prepare(`
    SELECT payload_json FROM order_tracking_events
    WHERE order_id = ?
    ORDER BY recorded_at_ms DESC
    LIMIT 120
  `);
  const stmtInsertOrderTrackingEvent = db.prepare(`
    INSERT INTO order_tracking_events (id, order_id, recorded_at_ms, payload_json)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      recorded_at_ms = excluded.recorded_at_ms,
      payload_json = excluded.payload_json
  `);

  const stmtGetA2uByOrder = db.prepare(`
    SELECT payment_id, txid, direction, recipient_uid, amount_pi, settled_at_ms
    FROM pi_a2u_payouts WHERE order_id = ?
  `);
  const stmtGetA2uBySource = db.prepare(`
    SELECT payment_id, txid, direction, recipient_uid, amount_pi, settled_at_ms
    FROM pi_a2u_payouts WHERE source_payment_id = ?
  `);
  const stmtInsertA2u = db.prepare(`
    INSERT INTO pi_a2u_payouts (
      order_id, source_payment_id, direction, payment_id, txid, recipient_uid, amount_pi, settled_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(order_id) DO NOTHING
  `);

  const stmtUpsertVerifiedPayment = db.prepare(`
    INSERT INTO pi_verified_payments (
      payment_id, txid, order_id, user_uid, amount_pi, network, verified, completed_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(payment_id) DO UPDATE SET
      txid = excluded.txid,
      order_id = COALESCE(excluded.order_id, pi_verified_payments.order_id),
      user_uid = COALESCE(excluded.user_uid, pi_verified_payments.user_uid),
      amount_pi = COALESCE(excluded.amount_pi, pi_verified_payments.amount_pi),
      network = excluded.network,
      verified = excluded.verified,
      completed_at_ms = excluded.completed_at_ms
  `);
  const stmtGetVerifiedPayment = db.prepare(`
    SELECT payment_id, txid, order_id, user_uid, amount_pi, network, verified, completed_at_ms
    FROM pi_verified_payments WHERE payment_id = ? LIMIT 1
  `);
  const stmtGetVerifiedPaymentByOrder = db.prepare(`
    SELECT payment_id, txid, order_id, user_uid, amount_pi, network, verified, completed_at_ms
    FROM pi_verified_payments WHERE order_id = ? ORDER BY completed_at_ms DESC LIMIT 1
  `);

  const stmtListChatsForUser = db.prepare(`
    SELECT payload_json FROM pi_chat_threads
    WHERE participant_a_id = ? OR participant_b_id = ?
    ORDER BY last_message_at_ms DESC
  `);
  const stmtFindChatBetween = db.prepare(`
    SELECT payload_json FROM pi_chat_threads
    WHERE (participant_a_id = ? AND participant_b_id = ?)
       OR (participant_a_id = ? AND participant_b_id = ?)
    LIMIT 1
  `);
  const stmtGetChatThread = db.prepare(`SELECT payload_json FROM pi_chat_threads WHERE id = ?`);
  const stmtUpsertChatThread = db.prepare(`
    INSERT INTO pi_chat_threads (id, participant_a_id, participant_b_id, last_message_at_ms, payload_json)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      participant_a_id = excluded.participant_a_id,
      participant_b_id = excluded.participant_b_id,
      last_message_at_ms = excluded.last_message_at_ms,
      payload_json = excluded.payload_json
  `);
  const stmtListChatMessages = db.prepare(`
    SELECT payload_json FROM pi_chat_messages WHERE chat_id = ? ORDER BY seq ASC LIMIT ?
  `);
  const stmtGetChatMessage = db.prepare(`
    SELECT payload_json FROM pi_chat_messages WHERE chat_id = ? AND id = ? LIMIT 1
  `);
  const stmtInsertChatMessage = db.prepare(`
    INSERT INTO pi_chat_messages (id, chat_id, created_at_ms, payload_json)
    VALUES (?, ?, ?, ?)
  `);
  const stmtUpdateChatMessage = db.prepare(`
    UPDATE pi_chat_messages SET payload_json = ? WHERE chat_id = ? AND id = ?
  `);
  const stmtTrimChatMessages = db.prepare(`
    DELETE FROM pi_chat_messages
    WHERE chat_id = ? AND seq NOT IN (
      SELECT seq FROM pi_chat_messages WHERE chat_id = ? ORDER BY seq DESC LIMIT 500
    )
  `);

  const stmtListReviews = db.prepare(`
    SELECT payload_json FROM pi_reviews ORDER BY created_at_ms DESC
  `);
  const stmtHasReview = db.prepare(`SELECT 1 AS found FROM pi_reviews WHERE id = ? LIMIT 1`);
  const stmtInsertReview = db.prepare(`
    INSERT INTO pi_reviews (id, order_id, created_at_ms, payload_json) VALUES (?, ?, ?, ?)
  `);

  const stmtListAlertsForUser = db.prepare(`
    SELECT payload_json FROM pi_alerts WHERE owner_id = ? ORDER BY created_at_ms DESC
  `);
  const stmtGetAlert = db.prepare(`SELECT payload_json FROM pi_alerts WHERE id = ?`);
  const stmtUpsertAlert = db.prepare(`
    INSERT INTO pi_alerts (id, owner_id, created_at_ms, payload_json)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      owner_id = excluded.owner_id,
      created_at_ms = excluded.created_at_ms,
      payload_json = excluded.payload_json
  `);
  const stmtDeleteAlert = db.prepare(`DELETE FROM pi_alerts WHERE id = ?`);

  const stmtInsertUpload = db.prepare(`
    INSERT INTO pi_uploads (
      id, owner_id, mime_type, name, size_bytes, sha256, purpose, file_name_on_disk, url, uploaded_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtUpsertUploadBlob = db.prepare(`
    INSERT INTO pi_upload_blobs (id, blob) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET blob = excluded.blob
  `);
  const stmtGetUploadByFile = db.prepare(`
    SELECT id, owner_id, mime_type, name, size_bytes, sha256, purpose, file_name_on_disk, url, uploaded_at_ms
    FROM pi_uploads WHERE file_name_on_disk = ? LIMIT 1
  `);
  const stmtGetUploadBlobByFile = db.prepare(`
    SELECT u.id, u.owner_id, u.mime_type, u.name, u.size_bytes, u.sha256, u.purpose, u.file_name_on_disk, u.url, u.uploaded_at_ms, b.blob AS binary_blob
    FROM pi_uploads u
    INNER JOIN pi_upload_blobs b ON b.id = u.id
    WHERE u.file_name_on_disk = ?
    LIMIT 1
  `);

  const stmtUpsertModerationReport = db.prepare(`
    INSERT INTO pi_moderation_reports (
      id, target_type, target_id, reporter_id, status, created_at_ms, updated_at_ms, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      updated_at_ms = excluded.updated_at_ms,
      payload_json = excluded.payload_json
  `);
  const stmtGetModerationReport = db.prepare(`
    SELECT payload_json FROM pi_moderation_reports WHERE id = ? LIMIT 1
  `);
  const stmtListModerationReports = db.prepare(`
    SELECT payload_json FROM pi_moderation_reports ORDER BY updated_at_ms DESC LIMIT 200
  `);

  const stmtUpsertSupportTicket = db.prepare(`
    INSERT INTO pi_support_tickets (
      id, ticket_number, category, status, created_at_ms, updated_at_ms, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      updated_at_ms = excluded.updated_at_ms,
      payload_json = excluded.payload_json
  `);
  const stmtGetSupportTicket = db.prepare(`
    SELECT payload_json FROM pi_support_tickets WHERE id = ? LIMIT 1
  `);
  const stmtListSupportTickets = db.prepare(`
    SELECT payload_json FROM pi_support_tickets ORDER BY updated_at_ms DESC LIMIT 200
  `);

  const stmtInsertMarketPrice = db.prepare(`
    INSERT INTO market_price_history (
      id, order_id, crop_key, date_iso, settled_at_ms, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(order_id) DO NOTHING
  `);
  const stmtListMarketPrices = db.prepare(`
    SELECT payload_json FROM market_price_history
    WHERE settled_at_ms >= ?
    ORDER BY settled_at_ms DESC
    LIMIT ?
  `);
  const stmtListMarketPricesByCrop = db.prepare(`
    SELECT payload_json FROM market_price_history
    WHERE crop_key = ? AND settled_at_ms >= ?
    ORDER BY settled_at_ms DESC
    LIMIT ?
  `);
  const stmtListDeliveredOrders = db.prepare(`
    SELECT payload_json FROM pi_orders WHERE status = 'delivered'
  `);
  const stmtGetRatesCache = db.prepare(`
    SELECT payload_json FROM market_rates_cache WHERE cache_key = ? LIMIT 1
  `);
  const stmtUpsertRatesCache = db.prepare(`
    INSERT INTO market_rates_cache (cache_key, fetched_at_ms, payload_json)
    VALUES (?, ?, ?)
    ON CONFLICT(cache_key) DO UPDATE SET
      fetched_at_ms = excluded.fetched_at_ms,
      payload_json = excluded.payload_json
  `);

  const stmtListAllAlerts = db.prepare(`SELECT payload_json FROM pi_alerts ORDER BY created_at_ms DESC`);
  const stmtDeleteAlertsForUser = db.prepare(`DELETE FROM pi_alerts WHERE owner_id = ?`);

  const stmtGetKv = db.prepare(`SELECT value_json FROM server_kv WHERE kv_key = ? LIMIT 1`);
  const stmtSetKv = db.prepare(`
    INSERT INTO server_kv (kv_key, value_json, updated_at_ms)
    VALUES (?, ?, ?)
    ON CONFLICT(kv_key) DO UPDATE SET
      value_json = excluded.value_json,
      updated_at_ms = excluded.updated_at_ms
  `);

  const stmtUpsertPushSub = db.prepare(`
    INSERT INTO push_subscriptions (
      id, owner_id, endpoint, p256dh, auth, user_agent, created_at_ms, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET
      owner_id = excluded.owner_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent,
      updated_at_ms = excluded.updated_at_ms
  `);
  const stmtListPushSubsForUser = db.prepare(`
    SELECT id, owner_id, endpoint, p256dh, auth, user_agent, created_at_ms, updated_at_ms
    FROM push_subscriptions WHERE owner_id = ? ORDER BY updated_at_ms DESC
  `);
  const stmtDeletePushSubByOwnerEndpoint = db.prepare(`
    DELETE FROM push_subscriptions WHERE owner_id = ? AND endpoint = ?
  `);
  const stmtDeletePushSubsForUser = db.prepare(`
    DELETE FROM push_subscriptions WHERE owner_id = ?
  `);
  const stmtDeletePushSubEverywhere = db.prepare(`
    DELETE FROM push_subscriptions WHERE endpoint = ?
  `);

  const stmtGetNotifPrefs = db.prepare(`
    SELECT payload_json FROM notification_preferences WHERE owner_id = ? LIMIT 1
  `);
  const stmtListAllNotifPrefs = db.prepare(`
    SELECT payload_json FROM notification_preferences ORDER BY updated_at_ms DESC LIMIT 500
  `);
  const stmtUpsertNotifPrefs = db.prepare(`
    INSERT INTO notification_preferences (owner_id, updated_at_ms, payload_json)
    VALUES (?, ?, ?)
    ON CONFLICT(owner_id) DO UPDATE SET
      updated_at_ms = excluded.updated_at_ms,
      payload_json = excluded.payload_json
  `);
  const stmtDeleteNotifPrefs = db.prepare(`
    DELETE FROM notification_preferences WHERE owner_id = ?
  `);

  const stmtInsertDispatch = db.prepare(`
    INSERT INTO alert_dispatches (id, owner_id, alert_id, trigger_key, dispatched_at_ms, payload_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const stmtListDispatchesForUser = db.prepare(`
    SELECT payload_json FROM alert_dispatches
    WHERE owner_id = ?
    ORDER BY dispatched_at_ms DESC
    LIMIT ?
  `);
  const stmtFindRecentDispatch = db.prepare(`
    SELECT 1 AS found FROM alert_dispatches
    WHERE owner_id = ? AND trigger_key = ? AND dispatched_at_ms >= ?
    LIMIT 1
  `);
  const stmtTrimDispatchesForUser = db.prepare(`
    DELETE FROM alert_dispatches
    WHERE owner_id = ? AND id NOT IN (
      SELECT id FROM alert_dispatches WHERE owner_id = ? ORDER BY dispatched_at_ms DESC LIMIT 100
    )
  `);
  const stmtClearDispatchesForUser = db.prepare(`
    DELETE FROM alert_dispatches WHERE owner_id = ?
  `);

  const stmtUpsertMarketLotSnapshot = db.prepare(`
    INSERT INTO alert_market_snapshot (id, updated_at_ms, payload_json)
    VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      updated_at_ms = excluded.updated_at_ms,
      payload_json = excluded.payload_json
  `);
  const stmtListMarketLotSnapshot = db.prepare(`
    SELECT payload_json FROM alert_market_snapshot ORDER BY updated_at_ms DESC LIMIT 500
  `);

  const recordMarketPriceFromOrderInternal = (
    order: ServerPiOrder
  ): ServerTradePriceRecord | null => {
    if (order.status !== 'delivered') return null;
    if (
      !Number.isFinite(order.unitPricePi) ||
      order.unitPricePi <= 0 ||
      !Number.isFinite(order.quantityKg) ||
      order.quantityKg <= 0 ||
      !Number.isFinite(order.totalPi) ||
      order.totalPi <= 0
    ) {
      return null;
    }

    const listingRow = stmtGetListing.get(order.listingId) as
      | { payload_json?: string }
      | undefined;
    const listing = listingRow ? parseJsonPayload<ServerPiListing>(listingRow.payload_json) : null;
    const settledAtMs =
      Number.isFinite(order.updatedAtMs) && order.updatedAtMs > 0 ? order.updatedAtMs : Date.now();
    const record: ServerTradePriceRecord = {
      id: `trade-${order.id}`,
      orderId: order.id,
      orderNumber: order.orderNumber || order.id,
      listingId: order.listingId,
      cropName: order.cropName,
      cropKey: normalizeCropKey(order.cropName),
      category: resolveTradeCategory(listing?.category, order.cropName),
      region: order.deliveryRegion || listing?.region || 'Ghana',
      unitPricePi: Number(order.unitPricePi),
      quantityKg: Number(order.quantityKg),
      totalPi: Number(order.totalPi),
      dateIso: toUtcDateIso(settledAtMs),
      settledAtMs,
    };

    stmtInsertMarketPrice.run(
      record.id,
      record.orderId,
      record.cropKey,
      record.dateIso,
      record.settledAtMs,
      JSON.stringify(record)
    );
    return record;
  };

  // Backfill any previously delivered orders in SQLite into market_price_history idempotently
  try {
    const deliveredRows = stmtListDeliveredOrders.all() as Array<{ payload_json?: string }>;
    if (deliveredRows.length > 0) {
      runInTransaction(() => {
        for (const row of deliveredRows) {
          const parsedOrder = parseJsonPayload<ServerPiOrder>(row.payload_json);
          if (parsedOrder) {
            recordMarketPriceFromOrderInternal(parsedOrder);
          }
        }
      });
    }
  } catch {
    // Non-fatal backfill guard on store startup
  }

  const rowToPayout = (row: Record<string, unknown> | undefined): SettledA2uPayout | undefined => {
    if (!row) return undefined;
    return {
      paymentId: String(row.payment_id),
      txid: String(row.txid),
      direction: row.direction === 'buyer_refund' ? 'buyer_refund' : 'producer_release',
      recipientUid: String(row.recipient_uid),
      amountPi: Number(row.amount_pi),
      status: 'completed',
      settledAtMs: Number(row.settled_at_ms),
    };
  };

  return {
    dbPath,
    dataDir,

    savePiSessionToken(token: string, uid: string, username: string, expiresAtMs: number): void {
      const tokenHash = hashToken(token);
      const countRow = stmtCountTokens.get() as { cnt?: number } | undefined;
      if ((countRow?.cnt ?? 0) > 1000) {
        stmtPruneExpiredTokens.run(Date.now());
      }
      stmtUpsertToken.run(tokenHash, uid, username, expiresAtMs);
    },

    getPiSessionByToken(token: string): VerifiedPiCaller | null {
      const tokenHash = hashToken(token);
      const row = stmtGetToken.get(tokenHash) as
        | { uid?: string; username?: string; expires_at_ms?: number }
        | undefined;
      if (!row || typeof row.uid !== 'string' || typeof row.expires_at_ms !== 'number') {
        return null;
      }
      if (row.expires_at_ms <= Date.now()) {
        stmtDeleteToken.run(tokenHash);
        return null;
      }
      return {
        uid: row.uid,
        username: typeof row.username === 'string' ? row.username : '',
      };
    },

    getPiProfile(uid: string): ServerPiProfile | null {
      const row = stmtGetProfile.get(uid) as { payload_json?: string } | undefined;
      return row ? parseJsonPayload<ServerPiProfile>(row.payload_json) : null;
    },

    upsertPiProfile(profile: ServerPiProfile): ServerPiProfile {
      stmtUpsertProfile.run(profile.uid, profile.updatedAtMs, JSON.stringify(profile));
      return profile;
    },

    listPublicProducers(): ServerPiProducer[] {
      const rows = stmtListPublicProducers.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiProducer>(r.payload_json))
        .filter((p): p is ServerPiProducer => Boolean(p));
    },

    listAllProducers(): ServerPiProducer[] {
      const rows = stmtListAllProducers.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiProducer>(r.payload_json))
        .filter((p): p is ServerPiProducer => Boolean(p));
    },

    listProducersByOwner(ownerId: string): ServerPiProducer[] {
      const rows = stmtListProducersByOwner.all(ownerId) as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiProducer>(r.payload_json))
        .filter((p): p is ServerPiProducer => Boolean(p));
    },

    getProducer(producerId: string): ServerPiProducer | undefined {
      const row = stmtGetProducer.get(producerId) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerPiProducer>(row.payload_json) : null) ?? undefined;
    },

    upsertProducer(producer: ServerPiProducer): ServerPiProducer {
      stmtUpsertProducer.run(
        producer.id,
        producer.ownerId,
        producer.isPublic ? 1 : 0,
        producer.updatedAtMs,
        JSON.stringify(producer)
      );
      return producer;
    },

    deleteProducer(producerId: string): void {
      stmtDeleteProducer.run(producerId);
    },

    listPublicListings(): ServerPiListing[] {
      const rows = stmtListPublicListings.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiListing>(r.payload_json))
        .filter((l): l is ServerPiListing => Boolean(l));
    },

    listFarmerListings(farmerId: string): ServerPiListing[] {
      const rows = stmtListFarmerListings.all(farmerId) as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiListing>(r.payload_json))
        .filter((l): l is ServerPiListing => Boolean(l));
    },

    getListing(listingId: string): ServerPiListing | undefined {
      const row = stmtGetListing.get(listingId) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerPiListing>(row.payload_json) : null) ?? undefined;
    },

    upsertListing(listing: ServerPiListing): ServerPiListing {
      stmtUpsertListing.run(
        listing.id,
        listing.farmerId,
        listing.status,
        listing.availableKg,
        listing.createdAtMs,
        JSON.stringify(listing)
      );
      return listing;
    },

    deleteListing(listingId: string): void {
      stmtDeleteListing.run(listingId);
    },

    listOrdersForUser(uid: string): ServerPiOrder[] {
      const rows = stmtListOrdersForUser.all(uid, uid, uid) as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiOrder>(r.payload_json))
        .filter((o): o is ServerPiOrder => Boolean(o))
        .sort((a, b) => b.orderNumber.localeCompare(a.orderNumber));
    },

    listOrdersForUsers(uids: string[]): ServerPiOrder[] {
      const map = new Map<string, ServerPiOrder>();
      for (const uid of Array.from(new Set(uids.filter(Boolean)))) {
        const rows = stmtListOrdersForUser.all(uid, uid, uid) as Array<{ payload_json?: string }>;
        for (const r of rows) {
          const parsed = parseJsonPayload<ServerPiOrder>(r.payload_json);
          if (parsed) {
            map.set(parsed.id, parsed);
          }
        }
      }
      return Array.from(map.values()).sort((a, b) => b.orderNumber.localeCompare(a.orderNumber));
    },

    countActiveEscrowOrdersForUsers(uids: string[]): number {
      let total = 0;
      for (const uid of Array.from(new Set(uids.filter(Boolean)))) {
        const row = stmtCountActiveOrdersForUser.get(uid, uid, uid) as { cnt?: number } | undefined;
        total += Number(row?.cnt ?? 0);
      }
      return total;
    },

    listDisputedOrders(): ServerPiOrder[] {
      const rows = stmtListDisputedOrders.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiOrder>(r.payload_json))
        .filter((o): o is ServerPiOrder => Boolean(o))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    },

    listActiveSlaOrders(): ServerPiOrder[] {
      const rows = stmtListActiveSlaOrders.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiOrder>(r.payload_json))
        .filter((o): o is ServerPiOrder => Boolean(o));
    },

    getOrder(orderId: string): ServerPiOrder | undefined {
      const row = stmtGetOrder.get(orderId) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerPiOrder>(row.payload_json) : null) ?? undefined;
    },

    createOrderWithInventory(order: ServerPiOrder): {
      order?: ServerPiOrder;
      listing?: ServerPiListing;
      error?: string;
      statusCode?: number;
    } {
      return runInTransaction(() => {
        const existingOrderRow = stmtGetOrder.get(order.id) as { payload_json?: string } | undefined;
        if (existingOrderRow) {
          return { error: 'An order with this ID already exists.', statusCode: 409 };
        }

        const listingRow = stmtGetListing.get(order.listingId) as { payload_json?: string } | undefined;
        const existingListing = listingRow
          ? parseJsonPayload<ServerPiListing>(listingRow.payload_json)
          : null;

        let updatedListing: ServerPiListing | undefined;
        if (existingListing) {
          if (existingListing.status !== 'active' || existingListing.availableKg <= 0) {
            return {
              error: `"${existingListing.cropName}" is currently sold out or unavailable.`,
              statusCode: 409,
            };
          }
          if (order.quantityKg > existingListing.availableKg) {
            return {
              error: `Requested ${order.quantityKg.toLocaleString()} kg exceeds remaining ${existingListing.availableKg.toLocaleString()} kg for "${existingListing.cropName}".`,
              statusCode: 409,
            };
          }
          const nextAvailable = Math.max(0, existingListing.availableKg - order.quantityKg);
          updatedListing = {
            ...existingListing,
            availableKg: nextAvailable,
            status: nextAvailable <= 0 ? 'sold_out' : 'active',
            lastOrderId: order.id,
          };
          stmtUpsertListing.run(
            updatedListing.id,
            updatedListing.farmerId,
            updatedListing.status,
            updatedListing.availableKg,
            updatedListing.createdAtMs,
            JSON.stringify(updatedListing)
          );
        }

        stmtInsertOrder.run(
          order.id,
          order.orderNumber,
          order.buyerId,
          order.farmerId,
          order.distributorOwnerId ?? null,
          order.listingId,
          order.status,
          order.updatedAtMs,
          JSON.stringify(order)
        );
        if (order.status === 'delivered') {
          recordMarketPriceFromOrderInternal(order);
        }

        return { order, ...(updatedListing ? { listing: updatedListing } : {}) };
      });
    },

    updateOrderWithInventoryRestore(
      updatedOrder: ServerPiOrder,
      shouldRestoreInventory: boolean
    ): { order: ServerPiOrder; listing?: ServerPiListing } {
      return runInTransaction(() => {
        stmtUpsertOrder.run(
          updatedOrder.id,
          updatedOrder.orderNumber,
          updatedOrder.buyerId,
          updatedOrder.farmerId,
          updatedOrder.distributorOwnerId ?? null,
          updatedOrder.listingId,
          updatedOrder.status,
          updatedOrder.updatedAtMs,
          JSON.stringify(updatedOrder)
        );
        if (updatedOrder.status === 'delivered') {
          recordMarketPriceFromOrderInternal(updatedOrder);
        }

        let updatedListing: ServerPiListing | undefined;
        if (shouldRestoreInventory) {
          const listingRow = stmtGetListing.get(updatedOrder.listingId) as
            | { payload_json?: string }
            | undefined;
          const existingListing = listingRow
            ? parseJsonPayload<ServerPiListing>(listingRow.payload_json)
            : null;
          if (existingListing) {
            const nextAvailable = existingListing.availableKg + updatedOrder.quantityKg;
            updatedListing = {
              ...existingListing,
              availableKg: nextAvailable,
              status: existingListing.status === 'paused' ? 'paused' : 'active',
              lastOrderId: updatedOrder.id,
            };
            stmtUpsertListing.run(
              updatedListing.id,
              updatedListing.farmerId,
              updatedListing.status,
              updatedListing.availableKg,
              updatedListing.createdAtMs,
              JSON.stringify(updatedListing)
            );
          }
        }

        return {
          order: updatedOrder,
          ...(updatedListing ? { listing: updatedListing } : {}),
        };
      });
    },

    upsertOrder(order: ServerPiOrder): ServerPiOrder {
      runInTransaction(() => {
        stmtUpsertOrder.run(
          order.id,
          order.orderNumber,
          order.buyerId,
          order.farmerId,
          order.distributorOwnerId ?? null,
          order.listingId,
          order.status,
          order.updatedAtMs,
          JSON.stringify(order)
        );
        if (order.status === 'delivered') {
          recordMarketPriceFromOrderInternal(order);
        }
      });
      return order;
    },

    listOrderTrackingEvents(orderId: string): ServerShipmentTrackingEvent[] {
      const rows = stmtListOrderTrackingEvents.all(orderId) as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerShipmentTrackingEvent>(r.payload_json))
        .filter((e): e is ServerShipmentTrackingEvent => Boolean(e));
    },

    addOrderTrackingEvent(
      event: ServerShipmentTrackingEvent,
      orderPatch?: Partial<ServerPiOrder>
    ): { event: ServerShipmentTrackingEvent; order?: ServerPiOrder } {
      return runInTransaction(() => {
        stmtInsertOrderTrackingEvent.run(
          event.id,
          event.orderId,
          event.recordedAtMs,
          JSON.stringify(event)
        );
        const existing = this.getOrder(event.orderId);
        let updatedOrder: ServerPiOrder | undefined;
        if (existing && orderPatch) {
          updatedOrder = {
            ...existing,
            ...orderPatch,
            updatedAtMs: Math.max(existing.updatedAtMs || 0, event.recordedAtMs),
          };
          stmtUpsertOrder.run(
            updatedOrder.id,
            updatedOrder.orderNumber,
            updatedOrder.buyerId,
            updatedOrder.farmerId,
            updatedOrder.distributorOwnerId ?? null,
            updatedOrder.listingId,
            updatedOrder.status,
            updatedOrder.updatedAtMs,
            JSON.stringify(updatedOrder)
          );
        }
        return { event, ...(updatedOrder ? { order: updatedOrder } : {}) };
      });
    },

    getA2uPayoutByOrderId(orderId: string): SettledA2uPayout | undefined {
      const row = stmtGetA2uByOrder.get(orderId) as Record<string, unknown> | undefined;
      return rowToPayout(row);
    },

    getA2uPayoutBySourcePaymentId(sourcePaymentId: string): SettledA2uPayout | undefined {
      const row = stmtGetA2uBySource.get(sourcePaymentId) as Record<string, unknown> | undefined;
      return rowToPayout(row);
    },

    recordA2uPayout(orderId: string, sourcePaymentId: string, payout: SettledA2uPayout): void {
      stmtInsertA2u.run(
        orderId,
        sourcePaymentId,
        payout.direction,
        payout.paymentId,
        payout.txid,
        payout.recipientUid,
        payout.amountPi,
        payout.settledAtMs
      );
    },

    recordVerifiedPayment(payment: ServerVerifiedPiPayment): void {
      stmtUpsertVerifiedPayment.run(
        payment.paymentId,
        payment.txid,
        payment.orderId ?? null,
        payment.userUid ?? null,
        typeof payment.amountPi === 'number' && Number.isFinite(payment.amountPi)
          ? payment.amountPi
          : null,
        payment.network,
        payment.verified ? 1 : 0,
        payment.completedAtMs
      );
    },

    getVerifiedPayment(paymentId: string): ServerVerifiedPiPayment | undefined {
      const row = stmtGetVerifiedPayment.get(paymentId) as Record<string, unknown> | undefined;
      if (!row) return undefined;
      return {
        paymentId: String(row.payment_id),
        txid: String(row.txid),
        ...(typeof row.order_id === 'string' && row.order_id ? { orderId: row.order_id } : {}),
        ...(typeof row.user_uid === 'string' && row.user_uid ? { userUid: row.user_uid } : {}),
        ...(typeof row.amount_pi === 'number' ? { amountPi: row.amount_pi } : {}),
        network: row.network === 'sandbox' ? 'sandbox' : 'mainnet',
        verified: Number(row.verified) === 1,
        completedAtMs: Number(row.completed_at_ms),
      };
    },

    getVerifiedPaymentByOrderId(orderId: string): ServerVerifiedPiPayment | undefined {
      const row = stmtGetVerifiedPaymentByOrder.get(orderId) as Record<string, unknown> | undefined;
      if (!row) return undefined;
      return {
        paymentId: String(row.payment_id),
        txid: String(row.txid),
        ...(typeof row.order_id === 'string' && row.order_id ? { orderId: row.order_id } : {}),
        ...(typeof row.user_uid === 'string' && row.user_uid ? { userUid: row.user_uid } : {}),
        ...(typeof row.amount_pi === 'number' ? { amountPi: row.amount_pi } : {}),
        network: row.network === 'sandbox' ? 'sandbox' : 'mainnet',
        verified: Number(row.verified) === 1,
        completedAtMs: Number(row.completed_at_ms),
      };
    },

    listChatsForUser(uid: string): ServerChatThread[] {
      const rows = stmtListChatsForUser.all(uid, uid) as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerChatThread>(r.payload_json))
        .filter((t): t is ServerChatThread => Boolean(t));
    },

    findChatBetweenParticipants(uidA: string, uidB: string): ServerChatThread | undefined {
      const row = stmtFindChatBetween.get(uidA, uidB, uidB, uidA) as
        | { payload_json?: string }
        | undefined;
      return (row ? parseJsonPayload<ServerChatThread>(row.payload_json) : null) ?? undefined;
    },

    getChatThread(chatId: string): ServerChatThread | undefined {
      const row = stmtGetChatThread.get(chatId) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerChatThread>(row.payload_json) : null) ?? undefined;
    },

    upsertChatThread(thread: ServerChatThread): ServerChatThread {
      stmtUpsertChatThread.run(
        thread.id,
        thread.participantAId,
        thread.participantBId,
        thread.lastMessageAtMs,
        JSON.stringify(thread)
      );
      return thread;
    },

    listChatMessages(chatId: string, limit = 500): ServerChatMessage[] {
      const rows = stmtListChatMessages.all(chatId, limit) as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerChatMessage>(r.payload_json))
        .filter((m): m is ServerChatMessage => Boolean(m));
    },

    getChatMessage(chatId: string, messageId: string): ServerChatMessage | undefined {
      const row = stmtGetChatMessage.get(chatId, messageId) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerChatMessage>(row.payload_json) : null) ?? undefined;
    },

    appendChatMessage(thread: ServerChatThread, message: ServerChatMessage): void {
      runInTransaction(() => {
        stmtUpsertChatThread.run(
          thread.id,
          thread.participantAId,
          thread.participantBId,
          thread.lastMessageAtMs,
          JSON.stringify(thread)
        );
        stmtInsertChatMessage.run(
          message.id,
          message.chatId,
          message.createdAtMs,
          JSON.stringify(message)
        );
        stmtTrimChatMessages.run(message.chatId, message.chatId);
      });
    },

    appendRfqCounterMessage(
      thread: ServerChatThread,
      message: ServerChatMessage,
      previousCounteredMessage?: ServerChatMessage
    ): void {
      runInTransaction(() => {
        stmtUpsertChatThread.run(
          thread.id,
          thread.participantAId,
          thread.participantBId,
          thread.lastMessageAtMs,
          JSON.stringify(thread)
        );
        if (previousCounteredMessage) {
          stmtUpdateChatMessage.run(
            JSON.stringify(previousCounteredMessage),
            previousCounteredMessage.chatId,
            previousCounteredMessage.id
          );
        }
        stmtInsertChatMessage.run(
          message.id,
          message.chatId,
          message.createdAtMs,
          JSON.stringify(message)
        );
        stmtTrimChatMessages.run(message.chatId, message.chatId);
      });
    },

    updateChatMessage(thread: ServerChatThread, message: ServerChatMessage): void {
      runInTransaction(() => {
        stmtUpsertChatThread.run(
          thread.id,
          thread.participantAId,
          thread.participantBId,
          thread.lastMessageAtMs,
          JSON.stringify(thread)
        );
        stmtUpdateChatMessage.run(JSON.stringify(message), message.chatId, message.id);
      });
    },

    convertRfqQuoteToEscrow(params: {
      chatId: string;
      messageId: string;
      callerUid: string;
      order: ServerPiOrder;
      lastMessageText: string;
    }): {
      order?: ServerPiOrder;
      listing?: ServerPiListing;
      message?: ServerChatMessage;
      thread?: ServerChatThread;
      error?: string;
      statusCode?: number;
    } {
      return runInTransaction(() => {
        const threadRow = stmtGetChatThread.get(params.chatId) as
          | { payload_json?: string }
          | undefined;
        const thread = threadRow ? parseJsonPayload<ServerChatThread>(threadRow.payload_json) : null;
        if (!thread) {
          return { error: 'Chat thread not found.', statusCode: 404 };
        }
        if (
          thread.participantAId !== params.callerUid &&
          thread.participantBId !== params.callerUid
        ) {
          return { error: 'Forbidden: you are not a participant in this chat.', statusCode: 403 };
        }

        const msgRow = stmtGetChatMessage.get(params.chatId, params.messageId) as
          | { payload_json?: string }
          | undefined;
        const msg = msgRow ? parseJsonPayload<ServerChatMessage>(msgRow.payload_json) : null;
        if (!msg || msg.messageType !== 'rfq_quote' || !msg.quote) {
          return { error: 'RFQ quote message not found.', statusCode: 404 };
        }

        const quote = msg.quote;
        if (quote.buyerId !== params.callerUid) {
          return {
            error: 'Only the wholesale buyer on this quote can convert it to an escrow contract.',
            statusCode: 403,
          };
        }
        if (quote.status === 'converted') {
          return {
            error: 'This RFQ quote has already been converted into an escrow contract.',
            statusCode: 409,
          };
        }

        const sellerApproved =
          (quote.status === 'accepted' && quote.respondedByUid === quote.farmerId) ||
          (quote.status === 'open' && msg.senderId === quote.farmerId);
        if (!sellerApproved) {
          return {
            error: 'The producer must accept or propose this RFQ quote before escrow creation.',
            statusCode: 403,
          };
        }

        const existingOrderRow = stmtGetOrder.get(params.order.id) as
          | { payload_json?: string }
          | undefined;
        if (existingOrderRow) {
          return { error: 'An order with this ID already exists.', statusCode: 409 };
        }

        const listingRow = stmtGetListing.get(quote.listingId) as
          | { payload_json?: string }
          | undefined;
        const existingListing = listingRow
          ? parseJsonPayload<ServerPiListing>(listingRow.payload_json)
          : null;

        let updatedListing: ServerPiListing | undefined;
        if (existingListing) {
          if (existingListing.status !== 'active' || existingListing.availableKg <= 0) {
            return {
              error: `"${existingListing.cropName}" is currently sold out or unavailable.`,
              statusCode: 409,
            };
          }
          if (quote.quantityKg > existingListing.availableKg) {
            return {
              error: `Quoted ${quote.quantityKg.toLocaleString()} kg exceeds remaining ${existingListing.availableKg.toLocaleString()} kg for "${existingListing.cropName}".`,
              statusCode: 409,
            };
          }
          const nextAvailable = Math.max(0, existingListing.availableKg - quote.quantityKg);
          updatedListing = {
            ...existingListing,
            availableKg: nextAvailable,
            status: nextAvailable <= 0 ? 'sold_out' : 'active',
            lastOrderId: params.order.id,
          };
          stmtUpsertListing.run(
            updatedListing.id,
            updatedListing.farmerId,
            updatedListing.status,
            updatedListing.availableKg,
            updatedListing.createdAtMs,
            JSON.stringify(updatedListing)
          );
        }

        stmtInsertOrder.run(
          params.order.id,
          params.order.orderNumber,
          params.order.buyerId,
          params.order.farmerId,
          params.order.distributorOwnerId ?? null,
          params.order.listingId,
          params.order.status,
          params.order.updatedAtMs,
          JSON.stringify(params.order)
        );

        const nowMs = Date.now();
        const updatedMessage: ServerChatMessage = {
          ...msg,
          quote: {
            ...quote,
            status: 'converted',
            respondedByUid: params.callerUid,
            respondedAtMs: nowMs,
            orderId: params.order.id,
            orderNumber: params.order.orderNumber,
          },
          updatedAtMs: nowMs,
        };
        stmtUpdateChatMessage.run(
          JSON.stringify(updatedMessage),
          updatedMessage.chatId,
          updatedMessage.id
        );

        const updatedThread: ServerChatThread = {
          ...thread,
          lastMessageText: params.lastMessageText,
          lastSenderId: params.callerUid,
          lastMessageAtMs: nowMs,
        };
        stmtUpsertChatThread.run(
          updatedThread.id,
          updatedThread.participantAId,
          updatedThread.participantBId,
          updatedThread.lastMessageAtMs,
          JSON.stringify(updatedThread)
        );

        return {
          order: params.order,
          ...(updatedListing ? { listing: updatedListing } : {}),
          message: updatedMessage,
          thread: updatedThread,
        };
      });
    },

    listReviews(): ServerDistributorReview[] {
      const rows = stmtListReviews.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerDistributorReview>(r.payload_json))
        .filter((r): r is ServerDistributorReview => Boolean(r));
    },

    hasReview(reviewId: string): boolean {
      const row = stmtHasReview.get(reviewId) as { found?: number } | undefined;
      return Boolean(row?.found);
    },

    createReview(review: ServerDistributorReview): ServerDistributorReview {
      stmtInsertReview.run(review.id, review.orderId, review.createdAtMs, JSON.stringify(review));
      return review;
    },

    listAlertsForUser(ownerId: string): ServerPiAlert[] {
      const rows = stmtListAlertsForUser.all(ownerId) as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiAlert>(r.payload_json))
        .filter((a): a is ServerPiAlert => Boolean(a));
    },

    getAlert(alertId: string): ServerPiAlert | undefined {
      const row = stmtGetAlert.get(alertId) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerPiAlert>(row.payload_json) : null) ?? undefined;
    },

    upsertAlert(alert: ServerPiAlert): ServerPiAlert {
      stmtUpsertAlert.run(alert.id, alert.ownerId, alert.createdAtMs, JSON.stringify(alert));
      return alert;
    },

    deleteAlert(alertId: string): void {
      stmtDeleteAlert.run(alertId);
    },

    saveUploadedMedia(record: UploadedMediaRecord, binaryData?: Buffer): UploadedMediaRecord {
      runInTransaction(() => {
        stmtInsertUpload.run(
          record.id,
          record.ownerId,
          record.mimeType,
          record.name,
          record.sizeBytes,
          record.sha256,
          record.purpose,
          record.fileNameOnDisk,
          record.url,
          record.uploadedAtMs
        );
        if (binaryData && binaryData.length > 0) {
          stmtUpsertUploadBlob.run(record.id, binaryData);
        }
      });
      return record;
    },

    getUploadedMediaByFileName(fileNameOnDisk: string): UploadedMediaRecord | undefined {
      const row = stmtGetUploadByFile.get(fileNameOnDisk) as Record<string, unknown> | undefined;
      if (!row) return undefined;
      return {
        id: String(row.id),
        ownerId: String(row.owner_id),
        mimeType: String(row.mime_type) as MediaMimeType,
        name: String(row.name),
        sizeBytes: Number(row.size_bytes),
        sha256: String(row.sha256),
        purpose: String(row.purpose) as UploadPurpose,
        fileNameOnDisk: String(row.file_name_on_disk),
        url: String(row.url),
        uploadedAtMs: Number(row.uploaded_at_ms),
      };
    },

    getUploadedBlobByFileName(
      fileNameOnDisk: string
    ): { meta: UploadedMediaRecord; binary: Buffer } | undefined {
      const row = stmtGetUploadBlobByFile.get(fileNameOnDisk) as
        | (Record<string, unknown> & { binary_blob?: Uint8Array | Buffer })
        | undefined;
      if (!row || !row.binary_blob) return undefined;
      return {
        meta: {
          id: String(row.id),
          ownerId: String(row.owner_id),
          mimeType: String(row.mime_type) as MediaMimeType,
          name: String(row.name),
          sizeBytes: Number(row.size_bytes),
          sha256: String(row.sha256),
          purpose: String(row.purpose) as UploadPurpose,
          fileNameOnDisk: String(row.file_name_on_disk),
          url: String(row.url),
          uploadedAtMs: Number(row.uploaded_at_ms),
        },
        binary: Buffer.from(row.binary_blob),
      };
    },

    createModerationReport(report: ServerModerationReport): ServerModerationReport {
      stmtUpsertModerationReport.run(
        report.id,
        report.targetType,
        report.targetId,
        report.reporterId,
        report.status,
        report.createdAtMs,
        report.updatedAtMs,
        JSON.stringify(report)
      );
      return report;
    },

    getModerationReport(reportId: string): ServerModerationReport | undefined {
      const row = stmtGetModerationReport.get(reportId) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerModerationReport>(row.payload_json) : null) ?? undefined;
    },

    listModerationReports(): ServerModerationReport[] {
      const rows = stmtListModerationReports.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerModerationReport>(r.payload_json))
        .filter((r): r is ServerModerationReport => Boolean(r));
    },

    updateModerationReport(report: ServerModerationReport): ServerModerationReport {
      stmtUpsertModerationReport.run(
        report.id,
        report.targetType,
        report.targetId,
        report.reporterId,
        report.status,
        report.createdAtMs,
        report.updatedAtMs,
        JSON.stringify(report)
      );
      return report;
    },

    createSupportTicket(ticket: ServerSupportTicket): ServerSupportTicket {
      stmtUpsertSupportTicket.run(
        ticket.id,
        ticket.ticketNumber,
        ticket.category,
        ticket.status,
        ticket.createdAtMs,
        ticket.updatedAtMs,
        JSON.stringify(ticket)
      );
      return ticket;
    },

    getSupportTicket(ticketId: string): ServerSupportTicket | undefined {
      const row = stmtGetSupportTicket.get(ticketId) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerSupportTicket>(row.payload_json) : null) ?? undefined;
    },

    listSupportTickets(): ServerSupportTicket[] {
      const rows = stmtListSupportTickets.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerSupportTicket>(r.payload_json))
        .filter((t): t is ServerSupportTicket => Boolean(t));
    },

    updateSupportTicket(ticket: ServerSupportTicket): ServerSupportTicket {
      stmtUpsertSupportTicket.run(
        ticket.id,
        ticket.ticketNumber,
        ticket.category,
        ticket.status,
        ticket.createdAtMs,
        ticket.updatedAtMs,
        JSON.stringify(ticket)
      );
      return ticket;
    },

    listMarketPriceHistory(days = 90, cropKey?: string, limit = 500): ServerTradePriceRecord[] {
      const safeDays = Math.max(1, Math.min(365, Math.floor(days)));
      const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
      const cutoffMs = Date.now() - safeDays * 86_400_000;
      const rows = (
        cropKey && cropKey.trim()
          ? stmtListMarketPricesByCrop.all(cropKey.trim().toLowerCase(), cutoffMs, safeLimit)
          : stmtListMarketPrices.all(cutoffMs, safeLimit)
      ) as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerTradePriceRecord>(r.payload_json))
        .filter((item): item is ServerTradePriceRecord => Boolean(item));
    },

    recordMarketPriceFromOrder(order: ServerPiOrder): ServerTradePriceRecord | null {
      return recordMarketPriceFromOrderInternal(order);
    },

    getMarketRatesCache(cacheKey = 'pi_fiat_rates'): ServerMarketRatesCache | undefined {
      const row = stmtGetRatesCache.get(cacheKey) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerMarketRatesCache>(row.payload_json) : null) ?? undefined;
    },

    upsertMarketRatesCache(cache: ServerMarketRatesCache, cacheKey = 'pi_fiat_rates'): void {
      stmtUpsertRatesCache.run(cacheKey, cache.fetchedAtMs, JSON.stringify(cache));
    },

    getKv<T>(kvKey: string): T | undefined {
      const row = stmtGetKv.get(kvKey) as { value_json?: string } | undefined;
      return (row ? parseJsonPayload<T>(row.value_json) : null) ?? undefined;
    },

    setKv<T>(kvKey: string, value: T): void {
      stmtSetKv.run(kvKey, JSON.stringify(value), Date.now());
    },

    listAllActiveAlerts(): ServerPiAlert[] {
      const rows = stmtListAllAlerts.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerPiAlert>(r.payload_json))
        .filter((a): a is ServerPiAlert => Boolean(a && a.active));
    },

    syncAlertsForUser(ownerId: string, alerts: ServerPiAlert[]): ServerPiAlert[] {
      return runInTransaction(() => {
        stmtDeleteAlertsForUser.run(ownerId);
        for (const alert of alerts) {
          const normalized: ServerPiAlert = {
            ...alert,
            ownerId,
          };
          stmtUpsertAlert.run(
            normalized.id,
            ownerId,
            normalized.createdAtMs,
            JSON.stringify(normalized)
          );
        }
        return alerts.map((a) => ({ ...a, ownerId }));
      });
    },

    upsertPushSubscription(sub: ServerPushSubscription): ServerPushSubscription {
      stmtUpsertPushSub.run(
        sub.id,
        sub.ownerId,
        sub.endpoint,
        sub.p256dh,
        sub.auth,
        sub.userAgent,
        sub.createdAtMs,
        sub.updatedAtMs
      );
      return sub;
    },

    listPushSubscriptionsForUser(ownerId: string): ServerPushSubscription[] {
      const rows = stmtListPushSubsForUser.all(ownerId) as Array<Record<string, unknown>>;
      return rows.map((row) => ({
        id: String(row.id),
        ownerId: String(row.owner_id),
        endpoint: String(row.endpoint),
        p256dh: String(row.p256dh),
        auth: String(row.auth),
        userAgent: String(row.user_agent),
        createdAtMs: Number(row.created_at_ms),
        updatedAtMs: Number(row.updated_at_ms),
      }));
    },

    deletePushSubscriptionByEndpoint(ownerId: string, endpoint: string): void {
      stmtDeletePushSubByOwnerEndpoint.run(ownerId, endpoint);
    },

    deletePushSubscriptionEverywhere(endpoint: string): void {
      stmtDeletePushSubEverywhere.run(endpoint);
    },

    getNotificationPreferences(ownerId: string): ServerNotificationPreferences | undefined {
      const row = stmtGetNotifPrefs.get(ownerId) as { payload_json?: string } | undefined;
      return (row ? parseJsonPayload<ServerNotificationPreferences>(row.payload_json) : null) ?? undefined;
    },

    listAllNotificationPreferences(): ServerNotificationPreferences[] {
      const rows = stmtListAllNotifPrefs.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerNotificationPreferences>(r.payload_json))
        .filter((p): p is ServerNotificationPreferences => Boolean(p));
    },

    upsertNotificationPreferences(
      prefs: ServerNotificationPreferences
    ): ServerNotificationPreferences {
      stmtUpsertNotifPrefs.run(prefs.ownerId, prefs.updatedAtMs, JSON.stringify(prefs));
      return prefs;
    },

    recordAlertDispatch(dispatch: ServerAlertDispatch): ServerAlertDispatch {
      runInTransaction(() => {
        stmtInsertDispatch.run(
          dispatch.id,
          dispatch.ownerId,
          dispatch.alertId,
          dispatch.triggerKey,
          dispatch.dispatchedAtMs,
          JSON.stringify(dispatch)
        );
        stmtTrimDispatchesForUser.run(dispatch.ownerId, dispatch.ownerId);
      });
      return dispatch;
    },

    listAlertDispatchesForUser(ownerId: string, limit = 40): ServerAlertDispatch[] {
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
      const rows = stmtListDispatchesForUser.all(ownerId, safeLimit) as Array<{
        payload_json?: string;
      }>;
      return rows
        .map((r) => parseJsonPayload<ServerAlertDispatch>(r.payload_json))
        .filter((d): d is ServerAlertDispatch => Boolean(d));
    },

    listAlertDispatchesForUsers(ownerIds: string[], limit = 40): ServerAlertDispatch[] {
      const cleanIds = Array.from(new Set(ownerIds.filter(Boolean)));
      if (cleanIds.length === 0) return [];
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
      const combined: ServerAlertDispatch[] = [];
      const seenIds = new Set<string>();
      for (const uid of cleanIds) {
        const rows = stmtListDispatchesForUser.all(uid, safeLimit) as Array<{
          payload_json?: string;
        }>;
        for (const r of rows) {
          const parsed = parseJsonPayload<ServerAlertDispatch>(r.payload_json);
          if (parsed && !seenIds.has(parsed.id)) {
            seenIds.add(parsed.id);
            combined.push(parsed);
          }
        }
      }
      return combined
        .sort((a, b) => b.dispatchedAtMs - a.dispatchedAtMs)
        .slice(0, safeLimit);
    },

    hasRecentAlertDispatch(ownerId: string, triggerKey: string, withinMs: number): boolean {
      const cutoff = Date.now() - Math.max(1000, withinMs);
      const row = stmtFindRecentDispatch.get(ownerId, triggerKey, cutoff) as
        | { found?: number }
        | undefined;
      return Boolean(row?.found);
    },

    clearAlertDispatchesForUser(ownerId: string): void {
      stmtClearDispatchesForUser.run(ownerId);
    },

    upsertAlertMarketSnapshot(lots: ServerAlertMarketLot[]): void {
      runInTransaction(() => {
        for (const lot of lots.slice(0, 200)) {
          stmtUpsertMarketLotSnapshot.run(lot.id, lot.updatedAtMs, JSON.stringify(lot));
        }
      });
    },

    listAlertMarketSnapshot(): ServerAlertMarketLot[] {
      const rows = stmtListMarketLotSnapshot.all() as Array<{ payload_json?: string }>;
      return rows
        .map((r) => parseJsonPayload<ServerAlertMarketLot>(r.payload_json))
        .filter((item): item is ServerAlertMarketLot => Boolean(item));
    },

    deleteAccountData(uids: string[]): {
      deletedListings: number;
      anonymizedListings: number;
      deletedProducers: number;
    } {
      const cleanUids = Array.from(new Set(uids.filter(Boolean)));
      return runInTransaction(() => {
        let deletedListings = 0;
        let anonymizedListings = 0;
        let deletedProducers = 0;

        for (const uid of cleanUids) {
          stmtDeleteProfile.run(uid);
          stmtDeleteAlertsForUser.run(uid);
          stmtDeletePushSubsForUser.run(uid);
          stmtDeleteNotifPrefs.run(uid);
          stmtClearDispatchesForUser.run(uid);
          stmtDeleteTokensByUid.run(uid);

          const ownedProducers = stmtListProducersByOwner.all(uid) as Array<{ payload_json?: string }>;
          deletedProducers += ownedProducers.length;
          stmtDeleteProducersByOwner.run(uid);

          const ownedListings = stmtListFarmerListings.all(uid) as Array<{ payload_json?: string }>;
          for (const row of ownedListings) {
            const parsed = parseJsonPayload<ServerPiListing>(row.payload_json);
            if (!parsed) continue;
            const hasOrders = Boolean(stmtHasOrdersForListing.get(parsed.id));
            if (hasOrders) {
              const anonymized: ServerPiListing = {
                ...parsed,
                farmName: 'Closed Producer Account',
                status: 'paused',
                availableKg: 0,
                packagingNotes: 'Listing withdrawn after account deletion.',
              };
              delete anonymized.ghanaPostGps;
              delete anonymized.plusCode;
              delete anonymized.landmark;
              delete anonymized.latitude;
              delete anonymized.longitude;
              delete anonymized.harvestPhotos;
              delete anonymized.inspectionDocs;
              delete anonymized.farmerPiUsername;
              stmtUpsertListing.run(
                anonymized.id,
                anonymized.farmerId,
                anonymized.status,
                anonymized.availableKg,
                anonymized.createdAtMs,
                JSON.stringify(anonymized)
              );
              anonymizedListings += 1;
            } else {
              stmtDeleteListing.run(parsed.id);
              deletedListings += 1;
            }
          }
        }

        return { deletedListings, anonymizedListings, deletedProducers };
      });
    },

    close(): void {
      db.close();
    },
  };
}

export type PiStore = ReturnType<typeof createPiStore>;

