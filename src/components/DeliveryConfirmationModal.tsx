import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Loader2,
  QrCode,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { computeOrderEscrowBreakdown } from '../lib/escrowSplits';
import { useI18n } from '../lib/i18n';
import { isSafeSignatureUrl, isSafeUploadUrl } from '../lib/mediaUpload';
import { isLikelyNetworkError, isOfflinePendingUrl } from '../lib/offlineSyncQueue';
import { ParsedOrderQr } from '../lib/qrPayload';
import { useOnlineStatus } from '../lib/usePWAInstall';
import { MediaAttachment, WholesaleOrder } from '../types';
import { ProofOfDeliveryPayload } from './EscrowDetailModal';
import { MediaUploader } from './MediaUploader';
import { SignaturePad } from './SignaturePad';

export interface OrderQrScanOutcome {
  order: WholesaleOrder;
}

interface DeliveryConfirmationModalProps {
  scannedOrderQr: ParsedOrderQr | null;
  orders: WholesaleOrder[];
  getAuthTokens: () => Promise<{ authToken: string; piToken?: string } | null>;
  onClose: () => void;
  onExecuteQrDeliveryConfirmation: (
    parsed: ParsedOrderQr,
    manualReleaseCode?: string,
    podData?: ProofOfDeliveryPayload
  ) => Promise<OrderQrScanOutcome>;
  onQueueOfflineDelivery?: (params: {
    parsed: ParsedOrderQr;
    manualReleaseCode?: string;
    podData?: ProofOfDeliveryPayload;
    order?: WholesaleOrder | null;
  }) => Promise<void>;
  onOpenEscrow?: (order: WholesaleOrder) => void;
}

type SequencePhase =
  | 'pod_review'
  | 'verifying'
  | 'needs_release_code'
  | 'confirming'
  | 'confirmed'
  | 'queued_offline'
  | 'blocked';

export const DeliveryConfirmationModal: React.FC<DeliveryConfirmationModalProps> = ({
  scannedOrderQr,
  orders,
  getAuthTokens,
  onClose,
  onExecuteQrDeliveryConfirmation,
  onQueueOfflineDelivery,
  onOpenEscrow,
}) => {
  const { t } = useI18n();
  const isOnline = useOnlineStatus();
  const [phase, setPhase] = useState<SequencePhase>('pod_review');
  const [confirmedOrder, setConfirmedOrder] = useState<WholesaleOrder | null>(null);
  const [queuedSummary, setQueuedSummary] = useState<{
    photoCount: number;
    hasSignature: boolean;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [podPhotos, setPodPhotos] = useState<MediaAttachment[]>([]);
  const [podSignatureUrl, setPodSignatureUrl] = useState<string | undefined>(undefined);
  const [podSignerName, setPodSignerName] = useState('');

  const matchedLocalOrder = scannedOrderQr
    ? orders.find(
        (o) =>
          (scannedOrderQr.orderId && o.id === scannedOrderQr.orderId) ||
          (scannedOrderQr.orderNumber &&
            o.orderNumber.toUpperCase() === scannedOrderQr.orderNumber.toUpperCase())
      ) || null
    : null;

  useEffect(() => {
    if (!scannedOrderQr) {
      setConfirmedOrder(null);
      setErrorMsg(null);
      setManualCode('');
      setPodPhotos([]);
      setPodSignatureUrl(undefined);
      setPodSignerName('');
      setPhase('pod_review');
      return;
    }

    setConfirmedOrder(null);
    setQueuedSummary(null);
    setErrorMsg(null);
    setManualCode(scannedOrderQr.releaseCode || '');
    setPodPhotos([]);
    setPodSignatureUrl(undefined);
    setPodSignerName(matchedLocalOrder?.buyerName || '');
    setPhase('pod_review');
  }, [scannedOrderQr, matchedLocalOrder?.buyerName]);

  if (!scannedOrderQr) return null;

  const displayOrder = confirmedOrder || matchedLocalOrder;
  const displayOrderNumber =
    displayOrder?.orderNumber || scannedOrderQr.orderNumber || scannedOrderQr.orderId || 'Order';
  const displayDistributor =
    displayOrder?.distributorName || scannedOrderQr.distributorName || 'Assigned Distributor';
  const displayCrop = displayOrder?.cropName || scannedOrderQr.cropName || 'Wholesale Produce';
  const displayQty = displayOrder?.quantityKg || scannedOrderQr.quantityKg;
  const displayRegion =
    displayOrder?.deliveryRegion || scannedOrderQr.deliveryRegion || 'Regional Hub';
  const displayBreakdown = displayOrder ? computeOrderEscrowBreakdown(displayOrder) : null;

  const runSequence = async (parsed: ParsedOrderQr, overrideCode?: string) => {
    setErrorMsg(null);
    setPhase('verifying');

    const cleanPhotos = podPhotos.filter(
      (p) => isSafeUploadUrl(p.url) || isOfflinePendingUrl(p.url)
    );
    const cleanSig =
      isSafeSignatureUrl(podSignatureUrl) || isOfflinePendingUrl(podSignatureUrl)
        ? podSignatureUrl
        : undefined;
    const cleanSigner = podSignerName.trim().slice(0, 100);
    const podData: ProofOfDeliveryPayload | undefined =
      cleanPhotos.length > 0 || cleanSig
        ? {
            ...(cleanPhotos.length > 0 ? { proofOfDeliveryPhotos: cleanPhotos } : {}),
            ...(cleanSig ? { proofOfDeliverySignatureUrl: cleanSig } : {}),
            ...(cleanSig && cleanSigner ? { proofOfDeliverySignerName: cleanSigner } : {}),
          }
        : undefined;

    const effectiveReleaseCode = (overrideCode || parsed.releaseCode || '').trim().toUpperCase();

    if (!isOnline && onQueueOfflineDelivery) {
      if (!effectiveReleaseCode) {
        setErrorMsg(null);
        setPhase('needs_release_code');
        return;
      }
      await onQueueOfflineDelivery({
        parsed,
        manualReleaseCode: effectiveReleaseCode,
        podData,
        order: displayOrder,
      });
      setQueuedSummary({
        photoCount: cleanPhotos.length,
        hasSignature: Boolean(cleanSig),
      });
      setPhase('queued_offline');
      return;
    }

    await new Promise((resolve) => window.setTimeout(resolve, 140));
    setPhase('confirming');

    try {
      const outcome = await onExecuteQrDeliveryConfirmation(parsed, overrideCode, podData);
      setConfirmedOrder(outcome.order);
      setPhase('confirmed');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to confirm delivery via QR.';
      if (message.includes('RELEASE_CODE_REQUIRED')) {
        setErrorMsg(null);
        setPhase('needs_release_code');
        return;
      }
      if (onQueueOfflineDelivery && isLikelyNetworkError(err)) {
        if (!effectiveReleaseCode) {
          setErrorMsg(null);
          setPhase('needs_release_code');
          return;
        }
        await onQueueOfflineDelivery({
          parsed,
          manualReleaseCode: effectiveReleaseCode,
          podData,
          order: displayOrder,
        });
        setQueuedSummary({
          photoCount: cleanPhotos.length,
          hasSignature: Boolean(cleanSig),
        });
        setPhase('queued_offline');
        return;
      }
      setErrorMsg(message);
      setPhase('blocked');
    }
  };

  const handleConfirmClick = () => {
    const clean = manualCode.trim().toUpperCase();
    void runSequence(scannedOrderQr, clean || undefined);
  };

  const handleManualCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim().toUpperCase();
    if (clean.length < 4) {
      setErrorMsg('Enter the 6-character delivery release code printed on the order.');
      return;
    }
    void runSequence(scannedOrderQr, clean);
  };

  const step1Done = phase === 'confirming' || phase === 'confirmed';
  const step2Done = phase === 'confirmed';
  const step3Done = phase === 'confirmed';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#18221D]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivery-seq-title"
    >
      <div className="bg-white border border-[#E2E5DF] rounded-xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-xl flex flex-col">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#E2E5DF] bg-[#F8F8F6]">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332]">
              <QrCode className="w-4 h-4" />
              <span>{t('pod.modalHeader')}</span>
            </div>
            <h3 id="delivery-seq-title" className="text-lg font-bold text-[#18221D] mt-0.5 font-mono tabular-nums">
              {displayOrderNumber}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label={t('common.close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Scanned Order Context */}
          <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-1 text-xs">
            <div className="font-semibold text-sm text-[#18221D]">
              {displayCrop}
              {displayQty ? (
                <span className="font-mono tabular-nums"> · {displayQty.toLocaleString()} kg</span>
              ) : null}
              {displayOrder ? (
                <span className="font-mono text-[#B45309] tabular-nums">
                  {' '}
                  · {displayOrder.totalPi.toFixed(2)} π
                </span>
              ) : null}
            </div>
            <div className="text-[#4A5A52]">
              {displayDistributor} · {displayRegion}
              {displayOrder?.deliveryGhanaPostGps || scannedOrderQr.deliveryGhanaPostGps
                ? ` · ${displayOrder?.deliveryGhanaPostGps || scannedOrderQr.deliveryGhanaPostGps}`
                : ''}
            </div>
          </div>

          {!isOnline && phase === 'pod_review' && (
            <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl text-xs text-[#92400E] flex items-start gap-2">
              <CloudOff className="w-4 h-4 shrink-0 text-[#B45309] mt-0.5" />
              <span>{t('offline.bannerOffline')}</span>
            </div>
          )}

          {phase === 'pod_review' ? (
            <div className="space-y-4">
              {!scannedOrderQr.releaseCode && (
                <div>
                  <label className="block text-xs font-medium text-[#3F4E46] mb-1">
                    {t('pod.releaseCodeLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                    placeholder={t('pod.releaseCodePlaceholder')}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
              )}

              <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-4">
                <MediaUploader
                  label={t('pod.arrivalPhotosLabel')}
                  helperText={t('pod.arrivalPhotosHelp')}
                  purpose="pod_photo"
                  accept="image/jpeg,image/png,image/webp"
                  maxFiles={3}
                  items={podPhotos}
                  getAuthTokens={getAuthTokens}
                  onChange={setPodPhotos}
                  compact
                />
                <SignaturePad
                  signerName={podSignerName}
                  onSignerNameChange={setPodSignerName}
                  capturedUrl={podSignatureUrl}
                  onCaptured={setPodSignatureUrl}
                  getAuthTokens={getAuthTokens}
                />
              </div>

              {displayBreakdown && (
                <div className="p-3 bg-[#F0FDF4]/60 border border-[#BBF7D0] rounded-lg text-xs text-[#166534] space-y-1">
                  <div className="font-semibold text-[#15803D]">Pi A2U Release Breakdown</div>
                  <div className="flex items-center justify-between font-mono tabular-nums">
                    <span>Producer Final Tranche</span>
                    <span>{displayBreakdown.remainingProducerCommodityPi.toFixed(2)} π</span>
                  </div>
                  {displayBreakdown.deliveryFeePi > 0 && (
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span>Distributor Freight Fee</span>
                      <span>{displayBreakdown.remainingDistributorFeePi.toFixed(2)} π</span>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleConfirmClick}
                className={`w-full py-3 px-4 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                  !isOnline && onQueueOfflineDelivery
                    ? 'bg-[#B45309] hover:bg-[#92400E]'
                    : 'bg-[#15803D] hover:bg-[#166534]'
                }`}
              >
                {!isOnline && onQueueOfflineDelivery
                  ? t('pod.queueOfflineBtn')
                  : t('pod.confirmReleaseBtn')}
              </button>
            </div>
          ) : phase === 'queued_offline' ? (
            <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl space-y-2 text-xs text-[#92400E]">
              <div className="flex items-center gap-2 font-semibold text-sm text-[#92400E]">
                <CloudOff className="w-4 h-4 text-[#B45309] shrink-0" />
                <span>{t('pod.queuedTitle')}</span>
              </div>
              <p className="leading-relaxed">{t('pod.queuedBody')}</p>
              {queuedSummary && (queuedSummary.photoCount > 0 || queuedSummary.hasSignature) && (
                <div className="font-medium text-[#78350F] pt-1">
                  {[
                    queuedSummary.photoCount > 0
                      ? t('offline.photosQueued', { count: queuedSummary.photoCount })
                      : '',
                    queuedSummary.hasSignature ? t('offline.signatureQueued') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* 3-Step Sequence Progress */}
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center gap-3 p-3 rounded-lg border border-[#E2E5DF] bg-white">
                  {step1Done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                  ) : phase === 'blocked' ? (
                    <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
                  ) : (
                    <Loader2 className="w-4 h-4 text-[#1B4332] animate-spin shrink-0" />
                  )}
                  <div className="flex-1">
                    <div className="font-semibold text-[#18221D]">
                      01. Order &amp; Release Token Verification
                    </div>
                    <div className="text-[#4A5A52]">
                      Matching order reference and QR release code
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-lg border border-[#E2E5DF] bg-white">
                  {step2Done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                  ) : phase === 'confirming' ? (
                    <Loader2 className="w-4 h-4 text-[#1B4332] animate-spin shrink-0" />
                  ) : phase === 'blocked' ? (
                    <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-[#9CA3AF] shrink-0" />
                  )}
                  <div className="flex-1">
                    <div className="font-semibold text-[#18221D]">
                      02. Pi Escrow &amp; Distributor Authorization
                    </div>
                    <div className="text-[#4A5A52]">
                      Confirming active escrow funding and Proof of Delivery record
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-lg border border-[#E2E5DF] bg-white">
                  {step3Done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                  ) : phase === 'confirming' ? (
                    <Loader2 className="w-4 h-4 text-[#1B4332] animate-spin shrink-0" />
                  ) : (
                    <Truck className="w-4 h-4 text-[#9CA3AF] shrink-0" />
                  )}
                  <div className="flex-1">
                    <div className="font-semibold text-[#18221D]">
                      03. Delivery Confirmed &amp; Escrow Released
                    </div>
                    <div className="text-[#4A5A52]">
                      Closing shipment ledger and releasing Pi settlement
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {phase === 'needs_release_code' && (
            <form
              onSubmit={handleManualCodeSubmit}
              className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl space-y-3"
            >
              <div className="text-xs font-semibold text-[#92400E]">
                Enter Delivery Release Code to Complete Confirmation
              </div>
              <p className="text-xs text-[#78350F]">
                Enter the 6-character code from the Order QR pass to confirm delivery.
              </p>
              <input
                type="text"
                maxLength={16}
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                placeholder="e.g. X7K9P2"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#FCD34D] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
              {errorMsg && <p className="text-xs text-[#B91C1C]">{errorMsg}</p>}
              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-[#1B4332] text-white text-xs font-semibold rounded-lg hover:bg-[#2D6A4F] transition-colors"
              >
                Verify Code &amp; Confirm Delivery
              </button>
            </form>
          )}

          {phase === 'confirmed' && confirmedOrder && (() => {
            const settledBreakdown = computeOrderEscrowBreakdown(confirmedOrder);
            return (
              <div className="p-4 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl space-y-1.5 text-xs text-[#166534]">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-sm text-[#15803D]">
                    Delivery Confirmed &amp;{' '}
                    {(
                      settledBreakdown.producerTotalPaidPi +
                      settledBreakdown.distributorPaidPi
                    ).toFixed(2)}{' '}
                    π Settled
                  </div>
                  {confirmedOrder.piPayoutStatus && (
                    <span className="font-mono text-[11px] font-semibold text-[#15803D]">
                      {confirmedOrder.piPayoutStatus === 'completed'
                        ? 'Live Pi A2U Paid'
                        : 'Preview Escrow Settled'}
                    </span>
                  )}
                </div>
                <div>
                  Recorded via QR scan
                  {confirmedOrder.deliveryConfirmedByName
                    ? ` by ${confirmedOrder.deliveryConfirmedByName}`
                    : ''}
                  . {confirmedOrder.resolutionNotes}
                </div>
                {(confirmedOrder.proofOfDeliverySignatureUrl ||
                  (confirmedOrder.proofOfDeliveryPhotos?.length || 0) > 0) && (
                  <div className="font-medium text-[#15803D]">
                    POD Saved:{' '}
                    {[
                      confirmedOrder.proofOfDeliveryPhotos?.length
                        ? `${confirmedOrder.proofOfDeliveryPhotos.length} arrival photo${
                            confirmedOrder.proofOfDeliveryPhotos.length > 1 ? 's' : ''
                          }`
                        : '',
                      confirmedOrder.proofOfDeliverySignatureUrl ? 'Signed PNG' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                {confirmedOrder.piPayoutTxId && (
                  <div className="font-mono text-[11px] text-[#15803D] break-all pt-0.5">
                    Producer A2U TxID: {confirmedOrder.piPayoutTxId}
                  </div>
                )}
                {confirmedOrder.distributorPayoutTxId && (
                  <div className="font-mono text-[11px] text-[#15803D] break-all">
                    Distributor Freight TxID ({(confirmedOrder.distributorPayoutAmountPi || 0).toFixed(2)} π):{' '}
                    {confirmedOrder.distributorPayoutTxId}
                  </div>
                )}
              </div>
            );
          })()}

          {phase === 'blocked' && errorMsg && (
            <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#B91C1C] leading-relaxed">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            {phase === 'blocked' && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setPhase('pod_review');
                }}
                className="px-4 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332]"
              >
                Back
              </button>
            )}
            {displayOrder && onOpenEscrow && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenEscrow(displayOrder);
                }}
                className="px-4 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
              >
                Open Escrow Contract
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] whitespace-nowrap"
            >
              {phase === 'confirmed' || phase === 'queued_offline' ? 'Done' : t('common.close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
