export type UserRole = 'farmer' | 'trader' | 'distributor' | 'consumer' | 'buyer';
export type RegistrationRole = 'farmer' | 'trader' | 'distributor' | 'consumer';
export type PartnerType = 'farmer' | 'distributor' | 'buyer';
export type MarketplaceSection = 'foods' | 'finished_products' | 'farm_inputs';
export type FoodCategory = 'Grains & Cereals' | 'Fresh Produce' | 'Root & Tubers' | 'Cash Crops';
export type CropCategory = FoodCategory | 'Finished Products' | 'Farm Inputs';
export type QualityGrade = 'Grade A Export' | 'Organic Certified' | 'Standard Bulk';
export type ImageKey =
  | 'maize'
  | 'tomatoes'
  | 'coffee'
  | 'cassava'
  | 'hero'
  | 'finished_flour'
  | 'finished_oils'
  | 'farm_seeds'
  | 'farm_equipment';
export type ListingStatus = 'active' | 'paused' | 'sold_out';
export type LogisticsMode = 'local_distributor' | 'farm_pickup';

export const FOOD_CATEGORIES: FoodCategory[] = [
  'Grains & Cereals',
  'Fresh Produce',
  'Root & Tubers',
  'Cash Crops',
];

export const MARKETPLACE_SECTIONS: {
  id: MarketplaceSection;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'foods',
    label: 'Foods',
    shortLabel: 'Foods',
    description: 'Raw farm-gate grains, fresh produce, root tubers & cash crops.',
  },
  {
    id: 'finished_products',
    label: 'Finished Products',
    shortLabel: 'Finished Products',
    description: 'Milled flours, roasted cassava farinha/gari, unrefined shea butter & cold-pressed oils.',
  },
  {
    id: 'farm_inputs',
    label: 'Farm Inputs',
    shortLabel: 'Farm Inputs',
    description: 'Certified hybrid seeds, bio-compost & NPK fertilizers, drip irrigation & tools.',
  },
];

export function getMarketplaceSection(category: CropCategory): MarketplaceSection {
  if (category === 'Finished Products') return 'finished_products';
  if (category === 'Farm Inputs') return 'farm_inputs';
  return 'foods';
}

export function getMarketplaceSectionLabel(category: CropCategory): string {
  const section = getMarketplaceSection(category);
  return MARKETPLACE_SECTIONS.find((s) => s.id === section)?.label || 'Foods';
}
export type OrderStatus =
  | 'pending_pi_payment'
  | 'escrow_funded'
  | 'in_transit'
  | 'disputed'
  | 'delivered'
  | 'refunded'
  | 'partially_refunded'
  | 'cancelled';

export type MilestonePlan = 'full_on_delivery' | 'split_30_70' | 'split_50_50';
export type PiA2uDirection = 'producer_release' | 'buyer_refund' | 'distributor_fee';

export const REGISTRATION_ROLES: {
  id: RegistrationRole;
  label: string;
  shortLabel: string;
  summary: string;
  orgLabel: string;
  orgPlaceholder: string;
  ctaLabel: string;
}[] = [
  {
    id: 'farmer',
    label: 'Farmer / Producer',
    shortLabel: 'Farmer',
    summary: 'List farm-gate harvest lots, publish postal/digital pickup locators, and settle in Pi.',
    orgLabel: 'Farm or Cooperative Name',
    orgPlaceholder: 'e.g. Heartland Grain Cooperative',
    ctaLabel: 'Register as Farmer',
  },
  {
    id: 'trader',
    label: 'Wholesale Trader',
    shortLabel: 'Trader',
    summary: 'Source bulk commodities across global corridors, locate farms, and lock contracts.',
    orgLabel: 'Trading Desk or Company',
    orgPlaceholder: 'e.g. Rotterdam Agri-Trading Desk',
    ctaLabel: 'Register as Trader',
  },
  {
    id: 'distributor',
    label: 'Local Distributor',
    shortLabel: 'Distributor',
    summary: 'Connect refrigerated or dry-bulk fleets using Postal/Digital Address & GPS dispatch hubs.',
    orgLabel: 'Logistics or Depot Name',
    orgPlaceholder: 'e.g. GreenLine Global Cold-Chain',
    ctaLabel: 'Register as Distributor',
  },
  {
    id: 'consumer',
    label: 'Consumer / Direct Buyer',
    shortLabel: 'Consumer',
    summary: 'Purchase fresh farm produce directly on Pi Network with exact postal or GPS delivery.',
    orgLabel: 'Household or Kitchen Name',
    orgPlaceholder: 'e.g. Metro Fresh Kitchen',
    ctaLabel: 'Register as Consumer',
  },
];

export function formatRoleLabel(role?: UserRole | null): string {
  if (!role || role === 'buyer') return 'Trader';
  const match = REGISTRATION_ROLES.find((r) => r.id === role);
  return match ? match.shortLabel : 'Trader';
}

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 80,
  ORG_MAX: 100,
  REGION_MAX: 80,
  PI_USERNAME_MAX: 64,
  PI_WALLET_MAX: 128,
  PHONE_MAX: 32,
  CROP_NAME_MAX: 100,
  SPECIALTY_MAX: 120,
  PACKAGING_NOTES_MAX: 400,
  HARVEST_DATE_MAX: 32,
  GHANA_POST_MAX: 20,
  PLUS_CODE_MAX: 32,
  W3W_MAX: 80,
  LANDMARK_MAX: 120,
  CHAT_CONTEXT_LABEL_MAX: 140,
  CHAT_BODY_MAX: 1000,
  REVIEW_COMMENT_MAX: 400,
  SHIPMENT_BATCH_MAX: 32,
  BUSINESS_REG_MAX: 64,
  VERIFICATION_NOTES_MAX: 300,
  DISPUTE_NOTES_MAX: 300,
  RFQ_NOTES_MAX: 240,
  MEDIA_NAME_MAX: 120,
  UPLOAD_URL_MAX: 160,
  SIGNER_NAME_MAX: 100,
  HARVEST_PHOTOS_MAX: 4,
  INSPECTION_DOCS_MAX: 3,
  KYC_DOCS_MAX: 3,
  DISPUTE_EVIDENCE_MAX: 4,
  POD_PHOTOS_MAX: 3,
  TARGET_LABEL_MAX: 120,
  REPORT_DETAILS_MAX: 400,
  REPORT_NOTES_MAX: 300,
  VEHICLE_PLATE_MAX: 32,
  DRIVER_NAME_MAX: 80,
  CHECKPOINT_LABEL_MAX: 140,
  TRACKING_NOTES_MAX: 300,
} as const;

export type MediaMimeType = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
export type UploadPurpose =
  | 'harvest_photo'
  | 'inspection_cert'
  | 'kyc_license'
  | 'dispute_proof'
  | 'pod_photo'
  | 'pod_signature';

export interface MediaAttachment {
  id: string;
  url: string;
  name: string;
  mimeType: MediaMimeType;
  sizeBytes: number;
  uploadedAtMs: number;
}

export interface LocatorFields {
  ghanaPostGps?: string;
  plusCode?: string;
  what3words?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
}

export interface PiUserSession {
  uid: string;
  username: string;
  accessToken: string;
  chatToken?: string;
  verifiedByServer: boolean;
  role: RegistrationRole;
}

export interface UserProfile extends LocatorFields {
  uid: string;
  displayName: string;
  role: UserRole;
  organization: string;
  region: string;
  piUsername?: string;
  piUid?: string;
  piWalletAddress?: string;
  phone?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PartnerVerificationStatus = 'pending' | 'verified' | 'rejected';

export interface Producer extends LocatorFields {
  id: string;
  ownerId: string;
  businessName: string;
  partnerType: PartnerType;
  region: string;
  specialty: string;
  capacityTonsPerMonth: number;
  deliveryRadiusKm: number;
  coldChainAvailable: boolean;
  deliveryFeePerKgPi?: number;
  piUid?: string;
  businessRegNumber?: string;
  kycDocs?: MediaAttachment[];
  verificationStatus: PartnerVerificationStatus;
  verificationNotes?: string;
  reviewedByName?: string;
  reviewedAt?: unknown;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HarvestListing {
  id: string;
  farmerId: string;
  farmerPiUid?: string;
  farmerPiUsername?: string;
  farmName: string;
  cropName: string;
  category: CropCategory;
  qualityGrade: QualityGrade;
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
  imageKey: ImageKey;
  harvestPhotos?: MediaAttachment[];
  inspectionDocs?: MediaAttachment[];
  packagingNotes: string;
  status: ListingStatus;
  lastOrderId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isReferenceSeed?: boolean;
}

export type SlaOutcome =
  | 'auto_cancelled_unpaid'
  | 'auto_refunded_dispatch_overdue'
  | 'auto_released_inspection_expired';

export interface WholesaleOrder {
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
  commoditySubtotalPi?: number;
  deliveryFeePi?: number;
  totalPi: number;
  logisticsMode: LogisticsMode;
  milestonePlan?: MilestonePlan;
  dispatchReleasePct?: 0 | 30 | 50;
  distributorId?: string;
  distributorOwnerId?: string;
  distributorPiUid?: string;
  distributorName: string;
  deliveryRegion: string;
  pickupGhanaPostGps?: string;
  deliveryGhanaPostGps?: string;
  deliveryPlusCode?: string;
  deliveryLandmark?: string;
  status: OrderStatus;
  piPaymentId: string;
  piTxId: string;
  paymentMode?: 'mainnet' | 'sandbox';
  fundingSlaHours?: number;
  dispatchSlaHours?: number;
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
  piPayoutDirection?: PiA2uDirection;
  piPayoutRecipientUid?: string;
  piPayoutStatus?: 'completed';
  piPayoutAmountPi?: number;
  piPayoutAt?: unknown;
  dispatchPayoutPaymentId?: string;
  dispatchPayoutTxId?: string;
  dispatchPayoutRecipientUid?: string;
  dispatchPayoutStatus?: 'completed';
  dispatchPayoutAmountPi?: number;
  dispatchPayoutAtMs?: number;
  distributorPayoutPaymentId?: string;
  distributorPayoutTxId?: string;
  distributorPayoutRecipientUid?: string;
  distributorPayoutStatus?: 'completed';
  distributorPayoutAmountPi?: number;
  distributorPayoutAtMs?: number;
  partialRefundPaymentId?: string;
  partialRefundTxId?: string;
  partialRefundRecipientUid?: string;
  partialRefundAmountPi?: number;
  partialRefundAtMs?: number;
  partialSplitProposal?: {
    refundBuyerPi: number;
    releaseProducerPi: number;
    releaseDistributorPi: number;
    proposedByUid?: string;
    proposedByRole?: string;
    reason?: string;
    proposedAtMs?: number;
  };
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
  escrowFundedAt?: unknown;
  dispatchedAt?: unknown;
  escrowClosedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtMs?: number;
  escrowFundedAtMs?: number;
  dispatchedAtMs?: number;
  escrowClosedAtMs?: number;
  fundingDeadlineAtMs?: number;
  dispatchDeadlineAtMs?: number;
  inspectionDeadlineAtMs?: number;
  slaOutcome?: SlaOutcome;
  slaEnforcedAt?: unknown;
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

export interface ShipmentTrackingEvent {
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
  createdAt?: unknown;
}

export interface SettledA2uReceipt {
  paymentId: string;
  txid: string;
  direction: PiA2uDirection;
  recipientUid: string;
  amountPi: number;
  status: 'completed';
  settledAtMs: number;
}

export interface CartItem {
  listing: HarvestListing;
  quantityKg: number;
}

export interface PriceAlertRule {
  id: string;
  ownerId: string;
  cropQuery: string;
  category: 'All' | CropCategory;
  condition: 'below' | 'above';
  targetPricePi: number;
  region: string;
  rainAlertEnabled: boolean;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ChatContextType = 'direct' | 'listing' | 'order' | 'partner';

export interface ChatThread {
  id: string;
  participantAId: string;
  participantAName: string;
  participantARole: UserRole;
  participantBId: string;
  participantBName: string;
  participantBRole: UserRole;
  contextType: ChatContextType;
  contextId?: string;
  contextLabel?: string;
  lastMessageText: string;
  lastSenderId: string;
  lastMessageAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ChatMessageType = 'text' | 'rfq_quote';
export type RfqQuoteStatus = 'open' | 'accepted' | 'declined' | 'countered' | 'converted';

export interface RfqQuote {
  listingId: string;
  cropName: string;
  farmName: string;
  farmerId: string;
  buyerId: string;
  quantityKg: number;
  unitPricePi: number;
  listedUnitPricePi: number;
  commoditySubtotalPi?: number;
  deliveryFeePi?: number;
  totalPi: number;
  logisticsMode: LogisticsMode;
  milestonePlan?: MilestonePlan;
  escrowInspectionHours: number;
  notes?: string;
  status: RfqQuoteStatus;
  respondedByUid?: string;
  respondedAtMs?: number;
  orderId?: string;
  orderNumber?: string;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  participantAId: string;
  participantBId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  body: string;
  messageType?: ChatMessageType;
  quote?: RfqQuote;
  createdAt?: unknown;
  createdAtMs?: number;
  updatedAt?: unknown;
}

export interface DistributorReview {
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
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface TradePriceRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  listingId: string;
  cropName: string;
  cropKey: string;
  category: CropCategory;
  region: string;
  unitPricePi: number;
  quantityKg: number;
  totalPi: number;
  dateIso: string;
  settledAtMs: number;
  createdAt?: unknown;
}

export type MarketRateSource =
  | 'coingecko'
  | 'okx_frankfurter'
  | 'cached'
  | 'reference_fallback';

export interface LivePiFiatRates {
  usdPerPi: number;
  eurPerPi: number;
  change24hUsdPct: number | null;
  source: MarketRateSource;
  sourceLabel: string;
  isLive: boolean;
  fetchedAtMs: number;
  fetchedAt: string;
  cacheAgeSeconds?: number;
  upstreamNote?: string;
}

export interface PushServerConfig {
  publicKey: string;
  webPushReady: boolean;
  emailConfigured: boolean;
  smsConfigured: boolean;
  evaluatorIntervalMs: number;
}

export interface NotificationPreferences {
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

export interface NotificationDispatchLog {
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

export type ModerationTargetType = 'listing' | 'partner';
export type ModerationReportReason =
  | 'counterfeit_docs'
  | 'off_platform_payment'
  | 'misleading_grade'
  | 'non_delivery'
  | 'spam_or_abuse';
export type ModerationReportStatus = 'open' | 'resolved' | 'dismissed';
export type ModerationReportAction = 'none' | 'pause_listing' | 'reject_partner';

export const MODERATION_REPORT_REASONS: {
  id: ModerationReportReason;
  label: string;
  description: string;
}[] = [
  {
    id: 'counterfeit_docs',
    label: 'Suspected counterfeit license or lab certificate',
    description: 'Altered moisture report, fake registration ID, or forged harvest photo.',
  },
  {
    id: 'off_platform_payment',
    label: 'Soliciting off-platform payment outside Pi Escrow',
    description: 'User demands direct wallet/cash transfers to bypass Agric on Pi escrow protection.',
  },
  {
    id: 'misleading_grade',
    label: 'Misleading crop grade, tonnage, or location',
    description: 'Mismatch between stated Grade A/Organic status, MOQ, or postal/GPS coordinates.',
  },
  {
    id: 'non_delivery',
    label: 'Non-delivery or unresponsive counterparty',
    description: 'Repeated failure to honor quoted supply or pickup commitments.',
  },
  {
    id: 'spam_or_abuse',
    label: 'Spam, harassment, or prohibited item',
    description: 'Duplicate listings, abusive messaging, or non-agricultural goods.',
  },
];

export interface ModerationReport {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: ModerationTargetType;
  targetId: string;
  targetLabel: string;
  reason: ModerationReportReason;
  details: string;
  status: ModerationReportStatus;
  actionTaken?: ModerationReportAction;
  reviewedByName?: string;
  reviewNotes?: string;
  createdAt?: unknown;
  createdAtMs?: number;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export type SupportTicketCategory =
  | 'escrow_dispute'
  | 'kyc_review'
  | 'account_deletion'
  | 'safety_appeal'
  | 'general';

export type SupportTicketStatus = 'open' | 'resolved';

export const SUPPORT_TICKET_CATEGORIES: { id: SupportTicketCategory; label: string }[] = [
  { id: 'escrow_dispute', label: 'Escrow / Delivery Dispute Assistance' },
  { id: 'kyc_review', label: 'Partner KYC & Export License Review' },
  { id: 'account_deletion', label: 'Account / Data Deletion Request' },
  { id: 'safety_appeal', label: 'Listing Suspension or Moderation Appeal' },
  { id: 'general', label: 'General Support & Pi Ecosystem Inquiry' },
];

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  requesterName: string;
  requesterEmail: string;
  requesterUid?: string;
  category: SupportTicketCategory;
  referenceCode?: string;
  message: string;
  status: SupportTicketStatus;
  adminNotes?: string;
  reviewedByName?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdminPiReadiness {
  network: string;
  sandbox: boolean;
  sdkVersion: string;
  piApiBase: string;
  serverKeyConfigured: boolean;
  a2uWalletConfigured: boolean;
  validationKeyConfigured: boolean;
  appStudioAuthConfigured?: boolean;
  appStudioValidationConfigured?: boolean;
  appStudioValidationLength?: number;
  appStudioValidationFormatValid?: boolean;
  appStudioValidationPath?: string;
  dataDirExplicit?: boolean;
  piSandboxExplicit: boolean;
  piSandboxEnvValue: 'true' | 'false' | 'unset';
  nodeEnv: string;
  appUrlConfigured: boolean;
  appUrl: string;
  validationKeySource: 'env' | 'file' | 'missing';
  validationKeyLength: number;
  validationKeyPath: string;
  a2uSeedPresent: boolean;
  a2uSeedFormatValid: boolean;
  a2uSeedChecksumValid: boolean;
}

export interface AdminPiReadinessCheckItem {
  ok: boolean;
  status: string;
  message: string;
  httpStatus?: number;
  source?: 'env' | 'file' | 'missing';
  byteLength?: number;
}

export interface AdminPiReadinessTestResult {
  checkedAtMs: number;
  readiness: AdminPiReadiness;
  checks: {
    apiKeyCheck: AdminPiReadinessCheckItem;
    walletSeedCheck: AdminPiReadinessCheckItem;
    validationKeyCheck: AdminPiReadinessCheckItem;
    sandboxCheck: AdminPiReadinessCheckItem;
    appStudioValidationCheck?: AdminPiReadinessCheckItem;
    storageCheck?: AdminPiReadinessCheckItem;
  };
}


export type WorkspaceTab =
  | 'trade'
  | 'network'
  | 'orders'
  | 'news'
  | 'accounts'
  | 'admin'
  | 'legal';
