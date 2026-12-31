import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Lock,
  MessageSquare,
  PenTool,
  QrCode,
  ShieldCheck,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { computeEscrowSlaState, formatSlaOutcomeLabel } from '../lib/escrowSla';
import { useI18n } from '../lib/i18n';
import { buildMapDirectionsHref } from '../lib/locators';
import { formatFileSize, isSafeSignatureUrl, isSafeUploadUrl } from '../lib/mediaUpload';
import { isLikelyNetworkError, isOfflinePendingUrl } from '../lib/offlineSyncQueue';
import { PiCheckoutStage } from '../lib/piSdk';
import { useOnlineStatus } from '../lib/usePWAInstall';
import {
  COLD_CHAIN_PRESETS,
  DispatchMetadataInput,
  LogTrackingEventInput,
} from '../lib/shipmentTracking';
import {
  DistributorReview,
  MediaAttachment,
  OrderStatus,
  ShipmentTrackingEvent,
  WholesaleOrder,
} from '../types';
import { MediaUploader } from './MediaUploader';
import { ShipmentTrackingPanel } from './ShipmentTrackingPanel';
import { SignaturePad } from './SignaturePad';

export interface ProofOfDeliveryPayload {
  proofOfDeliveryPhotos?: MediaAttachment[];
  proofOfDeliverySignatureUrl?: string;
  proofOfDeliverySignerName?: string;
}

interface EscrowDetailModalProps {
  order: WholesaleOrder | null;
  currentUid: string | null;
  piBrowserDetected: boolean;
  piServerConfigured: boolean;
  piA2uWalletConfigured?: boolean;
  piSandboxMode?: boolean;
  hasLinkedPiSession?: boolean;
  hasActivePiSession?: boolean;
  existingReview?: DistributorReview | null;
  trackingEvents?: ShipmentTrackingEvent[];
  trackingLoading?: boolean;
  canLogTracking?: boolean;
  getAuthTokens: () => Promise<{ authToken: string; piToken?: string } | null>;
  onClose: () => void;
  onPayWithPi: (
    order: WholesaleOrder,
    onStageChange: (stage: PiCheckoutStage, detail?: string) => void
  ) => Promise<void>;
  onAttachFarmerPiUid?: (order: WholesaleOrder) => Promise<void>;
  onOpenAccount?: () => void;
  onMarkInTransit: (
    order: WholesaleOrder,
    dispatchNotes?: string,
    dispatchMeta?: DispatchMetadataInput
  ) => Promise<void>;
  onLogTrackingEvent?: (order: WholesaleOrder, input: LogTrackingEventInput) => Promise<void>;
  onConfirmDelivery: (
    order: WholesaleOrder,
    resolutionNotes?: string,
    podData?: ProofOfDeliveryPayload
  ) => Promise<void>;
  onQueueOfflineManualDelivery?: (
    order: WholesaleOrder,
    resolutionNotes?: string,
    podData?: ProofOfDeliveryPayload
  ) => Promise<void>;
  onOpenDispute: (
    order: WholesaleOrder,
    disputeReason: string,
    disputeEvidence?: MediaAttachment[]
  ) => Promise<void>;
  onAddDisputeEvidence?: (order: WholesaleOrder, disputeEvidence: MediaAttachment[]) => Promise<void>;
  onEscalateDispute?: (order: WholesaleOrder, escalationNotes?: string) => Promise<void>;
  onResolveRelease: (
    order: WholesaleOrder,
    resolutionNotes?: string,
    podData?: ProofOfDeliveryPayload
  ) => Promise<void>;
  onRefundEscrow: (order: WholesaleOrder, resolutionNotes?: string) => Promise<void>;
  onCancelOrder: (order: WholesaleOrder) => Promise<void>;
  onEnforceOrderSla?: (order: WholesaleOrder) => Promise<void>;
  onChatCounterparty?: (order: WholesaleOrder) => void;
  onRateDistributor?: (order: WholesaleOrder) => void;
  onOpenOrderQr?: (order: WholesaleOrder) => void;
  onOpenExportDocs?: (order: WholesaleOrder) => void;
}

const STATUS_TITLE: Record<OrderStatus, string> = {
  pending_pi_payment: 'Awaiting Direct Pi Payment',
  escrow_funded: 'Pi Funds Locked in Escrow',
  in_transit: 'Goods Dispatched (Escrow Held)',
  disputed: 'Escrow Frozen — Dispute Open',
  delivered: 'Delivered & Pi Escrow Released',
  refunded: 'Escrow Refunded to Buyer',
  partially_refunded: 'Escrow Partially Refunded & Split Settled',
  cancelled: 'Order Cancelled',
};

const STAGE_LABEL: Record<PiCheckoutStage, string> = {
  authenticating: '1/5 Authenticating Pi Wallet...',
  creating_payment: '2/5 Initializing Pi Network transaction...',
  server_approval: '3/5 Verifying order & approving on server...',
  awaiting_wallet: '4/5 Confirm transfer inside your Pi Wallet...',
  server_completion: '5/5 Recording blockchain transaction ID...',
  confirmed: 'Pi Escrow Locked',
};

export const EscrowDetailModal: React.FC<EscrowDetailModalProps> = ({
  order,
  currentUid,
  piBrowserDetected,
  piServerConfigured,
  piA2uWalletConfigured = false,
  piSandboxMode = false,
  hasLinkedPiSession = false,
  hasActivePiSession,
  existingReview = null,
  trackingEvents = [],
  trackingLoading = false,
  canLogTracking = false,
  getAuthTokens,
  onClose,
  onPayWithPi,
  onAttachFarmerPiUid,
  onOpenAccount,
  onMarkInTransit,
  onLogTrackingEvent,
  onConfirmDelivery,
  onQueueOfflineManualDelivery,
  onOpenDispute,
  onAddDisputeEvidence,
  onEscalateDispute,
  onResolveRelease,
  onRefundEscrow,
  onCancelOrder,
  onEnforceOrderSla,
  onChatCounterparty,
  onRateDistributor,
  onOpenOrderQr,
  onOpenExportDocs,
}) => {
  const { t } = useI18n();
  const isOnline = useOnlineStatus();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [stageNotice, setStageNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [dispatchNotes, setDispatchNotes] = useState('');
  const [dispatchVehiclePlate, setDispatchVehiclePlate] = useState('');
  const [dispatchDriverName, setDispatchDriverName] = useState('');
  const [dispatchDriverPhone, setDispatchDriverPhone] = useState('');
  const [dispatchEtaHours, setDispatchEtaHours] = useState<string>('24');
  const [dispatchColdPresetId, setDispatchColdPresetId] = useState<string>('fresh_produce');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [releaseCodeInput, setReleaseCodeInput] = useState('');
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [escalationNotes, setEscalationNotes] = useState('');
  const [disputeEvidenceDraft, setDisputeEvidenceDraft] = useState<MediaAttachment[]>([]);
  const [podPhotosDraft, setPodPhotosDraft] = useState<MediaAttachment[]>([]);
  const [podSignatureUrl, setPodSignatureUrl] = useState<string | undefined>(undefined);
  const [podSignerName, setPodSignerName] = useState('');

  useEffect(() => {
    if (!order) return;
    setErrorMsg(null);
    setStageNotice(null);
    setDispatchNotes(order.dispatchNotes || '');
    setDispatchVehiclePlate(order.carrierVehiclePlate || '');
    setDispatchDriverName(order.carrierDriverName || '');
    setDispatchDriverPhone(order.carrierDriverPhone || '');
    setDispatchEtaHours('24');
    setDispatchColdPresetId('fresh_produce');
    setResolutionNotes('');
    setReleaseCodeInput('');
    setDisputeOpen(false);
    setDisputeReason('');
    setEscalationNotes(order.disputeEscalationNotes || '');
    setDisputeEvidenceDraft(order.disputeEvidence || []);
    setPodPhotosDraft(order.proofOfDeliveryPhotos || []);
    setPodSignatureUrl(order.proofOfDeliverySignatureUrl);
    setPodSignerName(order.proofOfDeliverySignerName || order.buyerName || '');
  }, [order?.id, order?.status]);

  useEffect(() => {
    if (!order) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, [order?.id]);

  if (!order) return null;

  const isBuyer = Boolean(currentUid && order.buyerId === currentUid);
  const isFarmer = Boolean(currentUid && order.farmerId === currentUid);
  const piSessionActive = hasActivePiSession ?? hasLinkedPiSession;
  const isLiveEscrowOrder = order.paymentMode === 'mainnet';
  const isOrderActive = ['pending_pi_payment', 'escrow_funded', 'in_transit', 'disputed'].includes(
    order.status
  );
  const sla = computeEscrowSlaState(order, nowMs);
  const canUserEnforceSla =
    Boolean(onEnforceOrderSla) &&
    sla.isBreached &&
    ((sla.enforcementAction === 'auto_cancel_unpaid' && (isBuyer || isFarmer)) ||
      (sla.enforcementAction === 'sla_refund_buyer' && isBuyer) ||
      (sla.enforcementAction === 'sla_release_producer' && isFarmer));

  const runAction = async (fn: () => Promise<void>) => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setStageNotice(null);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process escrow action.');
    } finally {
      setBusy(false);
    }
  };

  const handlePayDirectPi = () =>
    runAction(async () => {
      await onPayWithPi(order, (stage, detail) => {
        setStageNotice(detail || STAGE_LABEL[stage]);
      });
    });

  const buildPodPayload = (): ProofOfDeliveryPayload | undefined => {
    const cleanPhotos = podPhotosDraft.filter(
      (p) => isSafeUploadUrl(p.url) || isOfflinePendingUrl(p.url)
    );
    const cleanSig =
      isSafeSignatureUrl(podSignatureUrl) || isOfflinePendingUrl(podSignatureUrl)
        ? podSignatureUrl
        : undefined;
    const cleanSigner = podSignerName.trim().slice(0, 100);
    if (cleanPhotos.length === 0 && !cleanSig) return undefined;
    return {
      ...(cleanPhotos.length > 0 ? { proofOfDeliveryPhotos: cleanPhotos } : {}),
      ...(cleanSig ? { proofOfDeliverySignatureUrl: cleanSig } : {}),
      ...(cleanSig && cleanSigner ? { proofOfDeliverySignerName: cleanSigner } : {}),
    };
  };

  const handleReleaseConfirm = () => {
    if (
      order.escrowReleaseCode &&
      releaseCodeInput.trim() &&
      releaseCodeInput.trim().toUpperCase() !== order.escrowReleaseCode.toUpperCase()
    ) {
      setErrorMsg(
        `Release code mismatch. Enter ${order.escrowReleaseCode} or leave blank if verified manually.`
      );
      return;
    }
    const podData = buildPodPayload();
    const notes = resolutionNotes.trim() || undefined;
    void runAction(async () => {
      if (!isOnline && onQueueOfflineManualDelivery) {
        await onQueueOfflineManualDelivery(order, notes, podData);
        setStageNotice(t('pod.queuedTitle'));
        return;
      }
      try {
        await onConfirmDelivery(order, notes, podData);
      } catch (err) {
        if (onQueueOfflineManualDelivery && isLikelyNetworkError(err)) {
          await onQueueOfflineManualDelivery(order, notes, podData);
          setStageNotice(t('pod.queuedTitle'));
          return;
        }
        throw err;
      }
    });
  };

  const handleSubmitDispute = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = disputeReason.trim();
    if (clean.length < 5) {
      setErrorMsg('Provide at least 5 characters describing the escrow dispute.');
      return;
    }
    const cleanEvidence = disputeEvidenceDraft.filter((d) => isSafeUploadUrl(d.url));
    void runAction(() =>
      onOpenDispute(order, clean, cleanEvidence.length > 0 ? cleanEvidence : undefined)
    );
  };

  const stepFunded =
    order.status === 'escrow_funded' ||
    order.status === 'in_transit' ||
    order.status === 'disputed' ||
    order.status === 'delivered' ||
    order.status === 'refunded';
  const stepDispatched =
    order.status === 'in_transit' ||
    order.status === 'delivered' ||
    (order.status === 'disputed' && Boolean(order.dispatchNotes || order.dispatchedAt));
  const stepClosed =
    order.status === 'delivered' ||
    order.status === 'refunded' ||
    order.status === 'cancelled';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18221D]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="escrow-modal-title"
    >
      <div className="bg-white w-full max-w-2xl rounded-xl border border-[#E2E5DF] shadow-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E5DF] bg-[#F8F8F6]">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#4A5A52]">
              <Lock className="w-3.5 h-3.5 text-[#1B4332]" />
              <span className="font-mono font-semibold text-[#18221D] tabular-nums">
                {order.orderNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span>Pi Escrow Contract</span>
            </div>
            <h2 id="escrow-modal-title" className="text-lg font-bold text-[#18221D] mt-0.5">
              {STATUS_TITLE[order.status]}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label="Close escrow contract details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Contract Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl text-xs">
            <div>
              <span className="text-[#6B7280] block">Commodity</span>
              <span className="font-semibold text-[#18221D] mt-0.5 block">{order.cropName}</span>
            </div>
            <div>
              <span className="text-[#6B7280] block">Contract Volume</span>
              <span className="font-mono font-semibold text-[#18221D] tabular-nums mt-0.5 block">
                {order.quantityKg.toLocaleString()} kg
              </span>
            </div>
            <div>
              <span className="text-[#6B7280] block">Escrow Amount</span>
              <span className="font-mono font-bold text-[#B45309] text-sm tabular-nums mt-0.5 block">
                {order.totalPi.toFixed(2)} π
              </span>
            </div>
            <div>
              <span className="text-[#6B7280] block">Inspection Window</span>
              <span className="font-mono font-semibold text-[#18221D] tabular-nums mt-0.5 block">
                {order.escrowInspectionHours || 48} hours
              </span>
            </div>
          </div>

          {/* 4-Stage Escrow Timeline */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-[#1B4332]/40 bg-[#F0FDF4]">
              <div className="font-mono font-semibold text-[#1B4332]">01. Created</div>
              <div className="text-[#3F4E46] mt-0.5">Contract locked</div>
            </div>
            <div
              className={`p-3 rounded-lg border ${
                stepFunded
                  ? 'border-[#1B4332]/40 bg-[#F0FDF4]'
                  : 'border-[#E2E5DF] bg-white text-[#6B7280]'
              }`}
            >
              <div className={`font-mono font-semibold ${stepFunded ? 'text-[#1B4332]' : ''}`}>
                02. Pi Locked
              </div>
              <div className="mt-0.5">
                {stepFunded
                  ? 'Pi Mainnet verified'
                  : 'Awaiting Pi payment'}
              </div>
            </div>
            <div
              className={`p-3 rounded-lg border ${
                stepDispatched
                  ? 'border-[#1D4ED8]/40 bg-[#EFF6FF]'
                  : 'border-[#E2E5DF] bg-white text-[#6B7280]'
              }`}
            >
              <div className={`font-mono font-semibold ${stepDispatched ? 'text-[#1D4ED8]' : ''}`}>
                03. Dispatched
              </div>
              <div className="mt-0.5">
                {stepDispatched ? 'In transit to drop-off' : 'Pending dispatch'}
              </div>
            </div>
            <div
              className={`p-3 rounded-lg border ${
                order.status === 'delivered'
                  ? 'border-[#15803D]/40 bg-[#F0FDF4]'
                  : order.status === 'disputed'
                  ? 'border-[#B45309]/50 bg-[#FFFBEB]'
                  : order.status === 'refunded' || order.status === 'cancelled'
                  ? 'border-[#D4D8D0] bg-[#F1F2EE]'
                  : 'border-[#E2E5DF] bg-white text-[#6B7280]'
              }`}
            >
              <div
                className={`font-mono font-semibold ${
                  order.status === 'delivered'
                    ? 'text-[#15803D]'
                    : order.status === 'disputed'
                    ? 'text-[#B45309]'
                    : ''
                }`}
              >
                04.{' '}
                {order.status === 'disputed'
                  ? 'Disputed'
                  : order.status === 'refunded'
                  ? 'Refunded'
                  : order.status === 'cancelled'
                  ? 'Cancelled'
                  : 'Released'}
              </div>
              <div className="mt-0.5">
                {order.status === 'delivered'
                  ? 'Pi released to farm'
                  : order.status === 'disputed'
                  ? 'Funds frozen in hold'
                  : order.status === 'refunded'
                  ? 'Returned to buyer'
                  : stepClosed
                  ? 'Closed'
                  : 'On arrival check'}
              </div>
            </div>
          </div>

          {/* Automated Escrow SLA Timer & Deadline Enforcement */}
          <div
            className={`p-4 rounded-xl border text-xs space-y-2.5 ${
              sla.isBreached
                ? 'bg-[#FEF2F2] border-[#FECACA]'
                : sla.stage === 'dispute_paused' || sla.isUrgent
                ? 'bg-[#FFFBEB] border-[#FDE68A]'
                : sla.stage === 'closed'
                ? 'bg-[#F8F8F6] border-[#E2E5DF]'
                : 'bg-[#F0FDF4]/50 border-[#BBF7D0]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-[#18221D]">
                <Clock
                  className={`w-4 h-4 shrink-0 ${
                    sla.isBreached
                      ? 'text-[#B91C1C]'
                      : sla.stage === 'dispute_paused' || sla.isUrgent
                      ? 'text-[#B45309]'
                      : 'text-[#1B4332]'
                  }`}
                />
                <span>{sla.label}</span>
              </div>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  sla.isBreached
                    ? 'text-[#B91C1C]'
                    : sla.stage === 'dispute_paused' || sla.isUrgent
                    ? 'text-[#B45309]'
                    : 'text-[#1B4332]'
                }`}
              >
                {sla.countdownText}
              </span>
            </div>

            {isOrderActive && sla.stage !== 'dispute_paused' && (
              <div className="w-full h-1.5 bg-white/80 rounded-full overflow-hidden border border-[#E2E5DF]">
                <div
                  className={`h-full transition-all duration-500 ${
                    sla.isBreached
                      ? 'bg-[#B91C1C]'
                      : sla.isUrgent
                      ? 'bg-[#B45309]'
                      : 'bg-[#1B4332]'
                  }`}
                  style={{ width: `${sla.progressPct}%` }}
                />
              </div>
            )}

            <p className="text-[#4A5A52] leading-relaxed">{sla.ruleSummary}</p>

            {sla.deadlineMs && isOrderActive && (
              <div className="font-mono text-[11px] text-[#4A5A52]">
                Deadline:{' '}
                {new Date(sla.deadlineMs).toLocaleString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
            )}

            {order.slaOutcome && (
              <div className="font-mono text-[11px] font-semibold text-[#15803D]">
                SLA Audit: {formatSlaOutcomeLabel(order.slaOutcome)}
              </div>
            )}

            {sla.isBreached && sla.enforcementAction && (
              <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-[11px] font-medium text-[#991B1B]">
                  {sla.enforcementHint}
                </span>
                {canUserEnforceSla && onEnforceOrderSla && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(() => onEnforceOrderSla(order))}
                    className="px-3.5 py-2 text-xs font-semibold bg-[#B91C1C] text-white rounded-lg hover:bg-[#991B1B] whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {busy
                      ? 'Enforcing SLA...'
                      : sla.enforcementAction === 'auto_cancel_unpaid'
                      ? 'Enforce 24h SLA: Cancel & Restore Stock'
                      : sla.enforcementAction === 'sla_refund_buyer'
                      ? 'Enforce 72h Dispatch SLA: Claim Pi A2U Refund'
                      : 'Inspection SLA Expired: Claim Pi A2U Auto-Release'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Parties, Pi Transaction & Postal / Digital Locator Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 border border-[#E2E5DF] rounded-xl space-y-2">
              <div className="font-semibold text-[#18221D]">Escrow Counterparties</div>
              <div className="space-y-1 text-[#4A5A52]">
                <div>
                  <span className="text-[#6B7280]">Buyer:</span>{' '}
                  <span className="font-medium text-[#18221D]">{order.buyerName}</span>
                  {order.buyerPiUsername && (
                    <span className="font-mono ml-1.5 text-[#B45309]">
                      (@{order.buyerPiUsername})
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[#6B7280]">Producer:</span>{' '}
                  <span className="font-medium text-[#18221D]">{order.farmName}</span>
                </div>
                <div>
                  <span className="text-[#6B7280]">Producer Pi UID:</span>{' '}
                  <span className="font-mono text-[#18221D]">
                    {order.farmerPiUid || 'Not linked'}
                  </span>
                </div>
                {order.farmerPiWallet && (
                  <div className="font-mono text-[11px] truncate">
                    Producer Pi Wallet: {order.farmerPiWallet}
                  </div>
                )}
                <div>
                  <span className="text-[#6B7280]">Logistics:</span>{' '}
                  {order.logisticsMode === 'local_distributor'
                    ? order.distributorName
                    : 'Direct Farm Loading Bay'}
                </div>
              </div>
              {onChatCounterparty && (
                <button
                  type="button"
                  onClick={() => {
                    onChatCounterparty(order);
                    onClose();
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-md hover:border-[#1B4332]"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#1B4332]" />
                  <span>Message {isBuyer ? 'Producer' : 'Buyer'}</span>
                </button>
              )}
            </div>

            <div className="p-4 border border-[#E2E5DF] rounded-xl space-y-2">
              <div className="font-semibold text-[#18221D]">Pi & Locator Verification</div>
              <div className="space-y-1 text-[#4A5A52]">
                <div>
                  <span className="text-[#6B7280]">Pi Payment ID:</span>{' '}
                  <span className="font-mono text-[#18221D]">
                    {order.piPaymentId || 'Pending buyer checkout'}
                  </span>
                </div>
                <div>
                  <span className="text-[#6B7280]">Pi Blockchain Tx:</span>{' '}
                  <span className="font-mono text-[#18221D] break-all">
                    {order.piTxId || '—'}
                  </span>
                </div>
                {isLiveEscrowOrder && (
                  <div>
                    <span className="text-[#6B7280]">A2U App Wallet:</span>{' '}
                    <span
                      className={`font-mono font-medium ${
                        piA2uWalletConfigured ? 'text-[#15803D]' : 'text-[#B45309]'
                      }`}
                    >
                      {piA2uWalletConfigured ? 'Configured' : 'Seed Required'}
                    </span>
                  </div>
                )}
                {isBuyer && order.escrowReleaseCode && (
                  <div>
                    <span className="text-[#6B7280]">Buyer Release Code:</span>{' '}
                    <span className="font-mono font-semibold text-[#1B4332]">
                      {order.escrowReleaseCode}
                    </span>
                  </div>
                )}
                <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {order.pickupGhanaPostGps && (
                    <span className="font-mono">Pickup: {order.pickupGhanaPostGps}</span>
                  )}
                  {order.deliveryGhanaPostGps && (
                    <span className="font-mono">Drop: {order.deliveryGhanaPostGps}</span>
                  )}
                  <a
                    href={buildMapDirectionsHref({
                      ghanaPostGps: order.deliveryGhanaPostGps || order.pickupGhanaPostGps,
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
                  {onOpenOrderQr && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenOrderQr(order);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 text-[#1B4332] font-medium hover:underline"
                    >
                      <QrCode className="w-3 h-3" />
                      <span>Waybill QR</span>
                    </button>
                  )}
                  {onOpenExportDocs && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenExportDocs(order);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 text-[#1B4332] font-medium hover:underline"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Export Docs</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Shipment Waypoints, Carrier GPS, ETA & Cold-Chain Telemetry */}
          {(stepFunded || trackingEvents.length > 0 || order.trackingStage) && (
            <ShipmentTrackingPanel
              order={order}
              trackingEvents={trackingEvents}
              trackingLoading={trackingLoading}
              canLogTracking={canLogTracking || isFarmer}
              nowMs={nowMs}
              onLogTrackingEvent={onLogTrackingEvent}
            />
          )}

          {/* Recorded Dispatch / Dispute / Resolution Notes & Evidence */}
          {(order.dispatchNotes ||
            order.disputeReason ||
            order.resolutionNotes ||
            (order.disputeEvidence && order.disputeEvidence.length > 0) ||
            (order.proofOfDeliveryPhotos && order.proofOfDeliveryPhotos.length > 0) ||
            order.proofOfDeliverySignatureUrl) && (
            <div className="space-y-3 text-xs">
              {order.dispatchNotes && (
                <div className="p-3 bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg text-[#1E3A8A]">
                  <span className="font-semibold">Dispatch Waybill Note:</span> {order.dispatchNotes}
                </div>
              )}
              {order.disputeReason && (
                <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg text-[#92400E] space-y-2">
                  <div>
                    <span className="font-semibold">Escrow Dispute Reason:</span> {order.disputeReason}
                  </div>
                  {order.disputeEvidence && order.disputeEvidence.length > 0 && (
                    <div className="pt-2 border-t border-[#FDE68A] space-y-1.5">
                      <div className="font-semibold">
                        Damaged Cargo &amp; Dispute Proof ({order.disputeEvidence.length})
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {order.disputeEvidence
                          .filter((item) => isSafeUploadUrl(item.url))
                          .map((item) =>
                            item.mimeType === 'application/pdf' ? (
                              <a
                                key={item.id}
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex flex-col items-center justify-center p-2 h-20 bg-white border border-[#FCD34D] rounded-lg text-center hover:border-[#B45309]"
                              >
                                <FileText className="w-5 h-5 text-[#B45309] mb-1" />
                                <span className="text-[11px] font-medium truncate w-full">
                                  {item.name}
                                </span>
                                <span className="text-[10px] text-[#78350F]">
                                  {formatFileSize(item.sizeBytes)}
                                </span>
                              </a>
                            ) : (
                              <a
                                key={item.id}
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block h-20 rounded-lg overflow-hidden border border-[#FCD34D] bg-white"
                                title={item.name}
                              >
                                <img
                                  src={item.url}
                                  alt={item.name}
                                  className="w-full h-full object-cover"
                                />
                              </a>
                            )
                          )}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {((order.proofOfDeliveryPhotos && order.proofOfDeliveryPhotos.length > 0) ||
                isSafeSignatureUrl(order.proofOfDeliverySignatureUrl)) && (
                <div className="p-3.5 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[#166534] font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5" />
                      <span>Proof of Delivery (POD) Verification</span>
                    </span>
                    {order.proofOfDeliverySignerName && (
                      <span className="font-normal text-[11px]">
                        Signed by <strong className="font-semibold">{order.proofOfDeliverySignerName}</strong>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(order.proofOfDeliveryPhotos || [])
                      .filter((p) => isSafeUploadUrl(p.url))
                      .map((photo) => (
                        <a
                          key={photo.id}
                          href={photo.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block h-20 rounded-lg overflow-hidden border border-[#BBF7D0] bg-white"
                          title={photo.name}
                        >
                          <img
                            src={photo.url}
                            alt={photo.name}
                            className="w-full h-full object-cover"
                          />
                        </a>
                      ))}
                    {isSafeSignatureUrl(order.proofOfDeliverySignatureUrl) && (
                      <a
                        href={order.proofOfDeliverySignatureUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex flex-col justify-between p-1.5 h-20 rounded-lg border border-[#BBF7D0] bg-white"
                        title="Receiver signature capture"
                      >
                        <img
                          src={order.proofOfDeliverySignatureUrl}
                          alt="Proof of delivery signature"
                          className="w-full h-14 object-contain"
                        />
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#15803D] font-medium px-1">
                          <PenTool className="w-2.5 h-2.5" />
                          <span>Signature PNG</span>
                        </span>
                      </a>
                    )}
                  </div>
                </div>
              )}
              {order.disputeEscalated && (
                <div className="p-3 bg-[#FFFBEB] border border-[#FCD34D] rounded-lg text-[#92400E]">
                  <span className="font-semibold">Admin Arbitration Escalated:</span>{' '}
                  {order.disputeEscalationNotes ||
                    'Awaiting compliance review in the Admin Verification Queue.'}
                </div>
              )}
              {order.disputeArbitrationNotes && (
                <div className="p-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg text-[#166534]">
                  <span className="font-semibold">
                    Admin Arbitration Ruling
                    {order.disputeArbitratedBy ? ` (${order.disputeArbitratedBy})` : ''}:
                  </span>{' '}
                  {order.disputeArbitrationNotes}
                </div>
              )}
              {order.resolutionNotes && (
                <div className="p-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg text-[#166534]">
                  <span className="font-semibold">Settlement / Resolution Note:</span>{' '}
                  {order.resolutionNotes}
                </div>
              )}
            </div>
          )}

          {/* Recorded A2U Settlement Receipt */}
          {order.piPayoutStatus === 'completed' && (
            <div className="p-4 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[#15803D]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {order.piPayoutDirection === 'buyer_refund'
                      ? 'Pi App-to-User Refund Executed (A2U)'
                      : 'Pi App-to-User Producer Payout Executed (A2U)'}
                  </span>
                </div>
                {typeof order.piPayoutAmountPi === 'number' && (
                  <span className="font-mono font-bold text-[#15803D] tabular-nums">
                    {order.piPayoutAmountPi.toFixed(2)} π
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[#166534]">
                {order.piPayoutPaymentId && (
                  <div className="truncate">
                    <span className="text-[#4A5A52]">A2U Payment ID:</span>{' '}
                    <span className="font-mono">{order.piPayoutPaymentId}</span>
                  </div>
                )}
                {order.piPayoutRecipientUid && (
                  <div className="truncate">
                    <span className="text-[#4A5A52]">Recipient Pi UID:</span>{' '}
                    <span className="font-mono">{order.piPayoutRecipientUid}</span>
                  </div>
                )}
                {order.piPayoutTxId && (
                  <div className="sm:col-span-2 break-all">
                    <span className="text-[#4A5A52]">Payout Tx ID:</span>{' '}
                    <span className="font-mono">{order.piPayoutTxId}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Producer Pi UID Linking Reminder for Live A2U Payouts */}
          {isFarmer && isOrderActive && !order.farmerPiUid && (
            <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 text-[#92400E]">
                <div className="font-semibold">
                  Link Your Producer Pi UID for Direct A2U Settlement
                </div>
                <p>
                  Live escrow releases pay directly from the app wallet to your verified Pi Network UID.
                </p>
              </div>
              {hasLinkedPiSession && onAttachFarmerPiUid ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(() => onAttachFarmerPiUid(order))}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {busy ? 'Linking...' : 'Link Pi Payout UID'}
                </button>
              ) : onOpenAccount ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccount();
                  }}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] whitespace-nowrap shrink-0"
                >
                  Connect Pi Account
                </button>
              ) : null}
            </div>
          )}

          {stageNotice && (
            <div className="p-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg text-xs text-[#1B4332] font-medium">
              {stageNotice}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          {/* Action Panel: 1. Pending Pi Payment (Buyer) */}
          {order.status === 'pending_pi_payment' && isBuyer && (
            <div className="p-4 border border-[#1B4332]/30 bg-[#F8F8F6] rounded-xl space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#18221D]">
                    Pay {order.totalPi.toFixed(2)} π Directly into Escrow
                  </h3>
                  <p className="text-xs text-[#4A5A52] mt-0.5">
                    Pi funds lock in escrow now and are released to {order.farmName} only after arrival confirmation.
                  </p>
                </div>
                <ShieldCheck className="w-5 h-5 text-[#1B4332] shrink-0" />
              </div>

              <div className="text-[11px] font-mono text-[#4A5A52]">
                Pi-Only Gate · Network: Pi Mainnet · Pi Account:{' '}
                {piSessionActive ? 'Connected' : 'Connect Pi Required'} · Pi SDK:{' '}
                {piBrowserDetected ? 'Active' : 'Pi Browser Required'} · Server Key:{' '}
                {piServerConfigured ? 'Configured' : 'Not Configured'}
              </div>

              {(!piSessionActive || !piBrowserDetected || !piServerConfigured) && (
                <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                  {!piSessionActive
                    ? 'Pi-Only Payment Gate: connect your Pi Network account before signing and locking escrow funds.'
                    : !piBrowserDetected
                    ? 'Open this app URL inside Pi Browser to authorize and lock your Pi Mainnet escrow payment.'
                    : 'Live Pi Mainnet checkout is waiting for server PI_API_KEY configuration.'}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {!piSessionActive && onOpenAccount ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      onClose();
                      onOpenAccount();
                    }}
                    className="px-4 py-2.5 text-xs font-semibold bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] transition-colors disabled:opacity-50"
                  >
                    Connect Pi Account to Pay
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || !piBrowserDetected || !piServerConfigured || !piSessionActive}
                    onClick={handlePayDirectPi}
                    className="px-4 py-2.5 text-xs font-semibold bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] transition-colors disabled:opacity-50"
                  >
                    {busy
                      ? 'Processing Pi Payment...'
                      : `Pay ${order.totalPi.toFixed(2)} π (Pi Mainnet)`}
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(() => onCancelOrder(order))}
                  className="px-3 py-2.5 text-xs font-medium text-[#4A5A52] hover:text-[#B91C1C]"
                >
                  Cancel Contract
                </button>
              </div>
            </div>
          )}

          {/* Action Panel: 2. Escrow Funded -> Farmer Dispatch or Refund */}
          {order.status === 'escrow_funded' && isFarmer && (
            <div className="p-4 border border-[#E2E5DF] bg-[#F8F8F6] rounded-xl space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#18221D]">
                <Truck className="w-4 h-4 text-[#1B4332]" />
                <span>Dispatch Goods &amp; Initialize Live Tracking</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <input
                  type="text"
                  maxLength={32}
                  value={dispatchVehiclePlate}
                  onChange={(e) => setDispatchVehiclePlate(e.target.value.toUpperCase())}
                  placeholder="Vehicle plate (e.g. AS-4921-24)"
                  className="px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                />
                <input
                  type="text"
                  maxLength={80}
                  value={dispatchDriverName}
                  onChange={(e) => setDispatchDriverName(e.target.value)}
                  placeholder="Driver name (optional)"
                  className="px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg"
                />
                <input
                  type="text"
                  maxLength={32}
                  value={dispatchDriverPhone}
                  onChange={(e) => setDispatchDriverPhone(e.target.value)}
                  placeholder="Driver phone (optional)"
                  className="px-3 py-2 font-mono bg-white border border-[#D4D8D0] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <select
                  aria-label="Estimated transit window"
                  value={dispatchEtaHours}
                  onChange={(e) => setDispatchEtaHours(e.target.value)}
                  className="px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg"
                >
                  <option value="6">ETA Window: +6 hours (Same-day corridor)</option>
                  <option value="12">ETA Window: +12 hours (Regional express)</option>
                  <option value="24">ETA Window: +24 hours (Next-day delivery)</option>
                  <option value="48">ETA Window: +48 hours (Cross-border haul)</option>
                  <option value="72">ETA Window: +72 hours (Long-haul corridor)</option>
                </select>
                <select
                  aria-label="Cold-chain target band"
                  value={dispatchColdPresetId}
                  onChange={(e) => setDispatchColdPresetId(e.target.value)}
                  className="px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg"
                >
                  {COLD_CHAIN_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      Cold-Chain: {preset.label}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                maxLength={240}
                value={dispatchNotes}
                onChange={(e) => setDispatchNotes(e.target.value)}
                placeholder="Optional seal number, loading gate, or waybill reference..."
                className="w-full px-3 py-2 text-xs bg-white border border-[#D4D8D0] rounded-lg"
              />
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const etaHrs = Number(dispatchEtaHours) || 24;
                    const preset =
                      COLD_CHAIN_PRESETS.find((p) => p.id === dispatchColdPresetId) ||
                      COLD_CHAIN_PRESETS[0];
                    const meta: DispatchMetadataInput = {
                      ...(dispatchVehiclePlate.trim()
                        ? { carrierVehiclePlate: dispatchVehiclePlate.trim().toUpperCase() }
                        : {}),
                      ...(dispatchDriverName.trim()
                        ? { carrierDriverName: dispatchDriverName.trim() }
                        : {}),
                      ...(dispatchDriverPhone.trim()
                        ? { carrierDriverPhone: dispatchDriverPhone.trim() }
                        : {}),
                      estimatedArrivalAtMs: Date.now() + etaHrs * 3_600_000,
                      coldChainTargetMinC: preset.minC,
                      coldChainTargetMaxC: preset.maxC,
                      coldChainMaxHumidityPct: preset.maxHumidityPct,
                    };
                    return runAction(() =>
                      onMarkInTransit(order, dispatchNotes.trim() || undefined, meta)
                    );
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50"
                >
                  {busy ? 'Updating...' : 'Confirm Dispatch & Mark In Transit'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(() =>
                      onRefundEscrow(order, 'Producer refunded escrow prior to dispatch.')
                    )
                  }
                  className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#B91C1C] rounded-lg hover:border-[#B91C1C] disabled:opacity-50"
                >
                  Refund Buyer via Pi A2U
                </button>
              </div>
            </div>
          )}

          {/* Action Panel: 3. Confirm Delivery & Release Pi Escrow (Buyer) */}
          {isBuyer &&
            (order.status === 'in_transit' ||
              (order.status === 'escrow_funded' && order.logisticsMode === 'farm_pickup')) && (
              <div className="p-4 border border-[#15803D]/30 bg-[#F0FDF4]/60 rounded-xl space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#18221D]">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                  <span>
                    Inspect Goods &amp; Release {order.totalPi.toFixed(2)} π (Pi A2U Payout)
                  </span>
                </div>
                {(!isLiveEscrowOrder || !piA2uWalletConfigured || !order.farmerPiUid) && (
                  <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                    {!isLiveEscrowOrder
                      ? 'This order must complete verified Pi Mainnet escrow funding before release.'
                      : !piA2uWalletConfigured
                      ? 'Server A2U wallet seed is not configured yet—releasing live escrow requires PI_WALLET_PRIVATE_SEED on the server.'
                      : 'Producer Pi UID is not linked to this order yet. Ask the producer to link their Pi UID in Escrow or Account before releasing live Pi.'}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    maxLength={16}
                    value={releaseCodeInput}
                    onChange={(e) => setReleaseCodeInput(e.target.value.toUpperCase())}
                    placeholder={
                      order.escrowReleaseCode
                        ? `Release code (${order.escrowReleaseCode})`
                        : 'Handoff code (optional)'
                    }
                    className="px-3 py-2 text-xs font-mono bg-white border border-[#D4D8D0] rounded-lg"
                  />
                  <input
                    type="text"
                    maxLength={300}
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                    placeholder="Arrival weight & grade check notes..."
                    className="px-3 py-2 text-xs bg-white border border-[#D4D8D0] rounded-lg"
                  />
                </div>
                <div className="p-3.5 bg-white border border-[#D4D8D0] rounded-lg space-y-4">
                  <MediaUploader
                    label={t('pod.arrivalPhotosLabel')}
                    helperText={t('pod.arrivalPhotosHelp')}
                    purpose="pod_photo"
                    accept="image/jpeg,image/png,image/webp"
                    maxFiles={3}
                    items={podPhotosDraft}
                    disabled={busy}
                    getAuthTokens={getAuthTokens}
                    onChange={setPodPhotosDraft}
                    compact
                  />
                  <SignaturePad
                    signerName={podSignerName}
                    onSignerNameChange={setPodSignerName}
                    capturedUrl={podSignatureUrl}
                    onCaptured={setPodSignatureUrl}
                    getAuthTokens={getAuthTokens}
                    disabled={busy}
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReleaseConfirm}
                  className={`px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-50 ${
                    !isOnline && onQueueOfflineManualDelivery
                      ? 'bg-[#B45309] hover:bg-[#92400E]'
                      : 'bg-[#15803D] hover:bg-[#166534]'
                  }`}
                >
                  {busy
                    ? 'Executing Pi A2U Payout...'
                    : !isOnline && onQueueOfflineManualDelivery
                    ? t('pod.queueOfflineBtn')
                    : t('pod.confirmReleaseBtn')}
                </button>
              </div>
            )}

          {/* Action Panel: 4. Open Dispute Hold (Buyer or Farmer on Funded/In-Transit) */}
          {(isBuyer || isFarmer) &&
            (order.status === 'escrow_funded' || order.status === 'in_transit') && (
              <div className="border-t border-[#E2E5DF] pt-4">
                {!disputeOpen ? (
                  <button
                    type="button"
                    onClick={() => setDisputeOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] hover:underline"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Report Issue &amp; Freeze Escrow (Open Dispute)</span>
                  </button>
                ) : (
                  <form
                    onSubmit={handleSubmitDispute}
                    className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl space-y-3"
                  >
                    <div className="text-xs font-semibold text-[#92400E]">
                      Freeze Pi Escrow &amp; Open Dispute
                    </div>
                    <textarea
                      rows={2}
                      required
                      maxLength={300}
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="Describe short weight, spoilage, or delayed dispatch..."
                      className="w-full px-3 py-2 text-xs bg-white border border-[#FCD34D] rounded-lg"
                    />
                    <MediaUploader
                      label="Damaged Cargo Photos or Inspection Reports"
                      helperText="Upload photos of damaged packaging, moisture readings, or weighbridge tickets (max 4 files)."
                      purpose="dispute_proof"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      maxFiles={4}
                      items={disputeEvidenceDraft}
                      disabled={busy}
                      getAuthTokens={getAuthTokens}
                      onChange={setDisputeEvidenceDraft}
                      compact
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-[#B45309] text-white rounded-md hover:bg-[#92400E] disabled:opacity-50"
                      >
                        {busy ? 'Freezing...' : 'Freeze Escrow'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDisputeOpen(false)}
                        className="px-3 py-1.5 text-xs text-[#4A5A52]"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

          {/* Action Panel: 5. Dispute Resolution (Buyer releases OR Farmer refunds) */}
          {order.status === 'disputed' && (isBuyer || isFarmer) && (
            <div className="p-4 bg-[#FFFBEB] border border-[#FCD34D] rounded-xl space-y-3">
              <div className="text-sm font-semibold text-[#92400E]">
                Dispute Resolution &amp; Evidence
              </div>
              {onAddDisputeEvidence && (
                <div className="p-3 bg-white border border-[#FDE68A] rounded-lg space-y-2.5">
                  <MediaUploader
                    label="Update Dispute Cargo Photos / Reports"
                    helperText="Both buyer and producer can attach photographic or PDF inspection proof while disputed."
                    purpose="dispute_proof"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    maxFiles={4}
                    items={disputeEvidenceDraft}
                    disabled={busy}
                    getAuthTokens={getAuthTokens}
                    onChange={setDisputeEvidenceDraft}
                    compact
                  />
                  <button
                    type="button"
                    disabled={
                      busy ||
                      JSON.stringify(disputeEvidenceDraft) ===
                        JSON.stringify(order.disputeEvidence || [])
                    }
                    onClick={() =>
                      runAction(() => onAddDisputeEvidence(order, disputeEvidenceDraft))
                    }
                    className="px-3 py-1.5 text-xs font-semibold bg-[#92400E] text-white rounded-md hover:bg-[#78350F] disabled:opacity-40"
                  >
                    {busy ? 'Saving Evidence...' : 'Save Dispute Evidence'}
                  </button>
                </div>
              )}
              <input
                type="text"
                maxLength={300}
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="Resolution agreement or inspection settlement note..."
                className="w-full px-3 py-2 text-xs bg-white border border-[#FCD34D] rounded-lg"
              />
              <div className="flex flex-wrap items-center gap-2.5">
                {isBuyer && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(() =>
                        onResolveRelease(
                          order,
                          resolutionNotes.trim() || 'Dispute resolved by buyer; Pi released.',
                          buildPodPayload()
                        )
                      )
                    }
                    className="px-4 py-2 text-xs font-semibold bg-[#15803D] text-white rounded-lg hover:bg-[#166534] disabled:opacity-50"
                  >
                    Resolve &amp; Release Pi to Producer (A2U)
                  </button>
                )}
                {isFarmer && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(() =>
                        onRefundEscrow(
                          order,
                          resolutionNotes.trim() || 'Producer approved escrow refund to buyer.'
                        )
                      )
                    }
                    className="px-4 py-2 text-xs font-semibold bg-white border border-[#B91C1C] text-[#B91C1C] rounded-lg hover:bg-[#FEF2F2] disabled:opacity-50"
                  >
                    Approve Escrow Refund to Buyer (A2U)
                  </button>
                )}
              </div>

              {onEscalateDispute && (
                <div className="pt-3 border-t border-[#FDE68A] space-y-2">
                  {order.disputeEscalated ? (
                    <p className="text-xs font-medium text-[#92400E]">
                      This contract has been escalated to the Agric on Pi Admin Arbitration Queue.
                    </p>
                  ) : (
                    <>
                      <div className="text-xs font-semibold text-[#92400E]">
                        Need Neutral Arbitration?
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          maxLength={300}
                          value={escalationNotes}
                          onChange={(e) => setEscalationNotes(e.target.value)}
                          placeholder="Reason for requesting admin escrow ruling (optional)..."
                          className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#FCD34D] rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAction(() =>
                              onEscalateDispute(order, escalationNotes.trim() || undefined)
                            )
                          }
                          className="px-3.5 py-1.5 text-xs font-semibold bg-[#18221D] text-white rounded-lg hover:bg-[#1B4332] whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          Escalate to Admin Queue
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Action Panel: 6. Farmer Distributor Rating after Confirmed Delivery */}
          {order.status === 'delivered' &&
            order.logisticsMode === 'local_distributor' &&
            isFarmer && (
              <div className="p-4 border border-[#E2E5DF] bg-[#F8F8F6] rounded-xl space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#18221D]">
                    <Star className="w-4 h-4 fill-[#B45309] text-[#B45309]" />
                    <span>Distributor Delivery Feedback</span>
                  </div>
                  {existingReview && (
                    <span className="font-mono text-xs font-semibold text-[#B45309] tabular-nums">
                      {existingReview.rating} / 5 ★
                    </span>
                  )}
                </div>

                {existingReview ? (
                  <p className="text-xs text-[#3F4E46] leading-relaxed">
                    “{existingReview.comment}” — posted on {order.distributorName}’s producer profile.
                  </p>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-[#4A5A52]">
                      Delivery is confirmed. Rate {order.distributorName} so other farmers see verified transport performance.
                    </p>
                    {onRateDistributor && (
                      <button
                        type="button"
                        onClick={() => {
                          onRateDistributor(order);
                          onClose();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] whitespace-nowrap shrink-0"
                      >
                        <Star className="w-3.5 h-3.5" />
                        <span>Rate Distributor</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
