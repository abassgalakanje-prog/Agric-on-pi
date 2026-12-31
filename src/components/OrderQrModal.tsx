import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, ScanLine, X } from 'lucide-react';
import { buildOrderQrPayload } from '../lib/qrPayload';
import { WholesaleOrder } from '../types';

interface OrderQrModalProps {
  order: WholesaleOrder | null;
  onClose: () => void;
  onOpenScanner?: () => void;
}

export const OrderQrModal: React.FC<OrderQrModalProps> = ({
  order,
  onClose,
  onOpenScanner,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copiedPayload, setCopiedPayload] = useState(false);

  const payload = order ? buildOrderQrPayload(order) : '';

  useEffect(() => {
    if (!order || !payload) {
      setDataUrl('');
      return;
    }

    let cancelled = false;
    void QRCode.toDataURL(payload, {
      width: 280,
      margin: 2,
      color: {
        dark: '#18221D',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    }).then((url) => {
      if (!cancelled) {
        setDataUrl(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [order?.id, order?.status, order?.escrowReleaseCode, payload]);

  if (!order) return null;

  const canConfirmDelivery =
    order.status === 'escrow_funded' || order.status === 'in_transit';

  const handleCopyPayload = async () => {
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedPayload(true);
      window.setTimeout(() => setCopiedPayload(false), 2000);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#18221D]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-qr-modal-title"
    >
      <div className="bg-white border border-[#E2E5DF] rounded-xl w-full max-w-md overflow-hidden shadow-xl flex flex-col max-h-[92vh]">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#E2E5DF] bg-[#F8F8F6]">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332]">
              <QrCode className="w-4 h-4" />
              <span>Order Waybill Delivery QR</span>
            </div>
            <h3 id="order-qr-modal-title" className="text-lg font-bold text-[#18221D] mt-0.5">
              {order.orderNumber}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label="Close order QR code"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5 text-center">
          <div className="text-xs text-[#4A5A52] space-y-1">
            <div className="font-semibold text-sm text-[#18221D]">
              {order.cropName} ·{' '}
              <span className="font-mono tabular-nums">
                {order.quantityKg.toLocaleString()} kg
              </span>{' '}
              ·{' '}
              <span className="font-mono text-[#B45309] tabular-nums">
                {order.totalPi.toFixed(2)} π
              </span>
            </div>
            <div>
              {order.logisticsMode === 'local_distributor'
                ? order.distributorName
                : 'Direct Farm Pickup'}{' '}
              · {order.deliveryRegion}
              {order.deliveryGhanaPostGps ? ` · ${order.deliveryGhanaPostGps}` : ''}
            </div>
          </div>

          <div className="mx-auto w-[240px] h-[240px] bg-white border border-[#E2E5DF] rounded-xl p-3 flex items-center justify-center">
            {dataUrl ? (
              <img
                src={dataUrl}
                alt={`Delivery confirmation QR code for order ${order.orderNumber}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="text-xs text-[#4A5A52]">Generating Order QR...</span>
            )}
          </div>

          <div className="bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg px-4 py-2.5 text-xs flex items-center justify-between gap-2">
            <span className="text-[#4A5A52]">Delivery Release Code</span>
            <span className="font-mono font-bold text-[#1B4332] tracking-wider tabular-nums">
              {order.escrowReleaseCode || 'DIRECT-HANDOFF'}
            </span>
          </div>

          {order.status === 'pending_pi_payment' && (
            <p className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3.5 py-2.5 text-left">
              Escrow is awaiting buyer Pi payment. Fund the escrow contract first so distributor scanning can release settlement on arrival.
            </p>
          )}

          {order.status === 'delivered' && (
            <p className="text-xs text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3.5 py-2.5 text-left">
              Delivery already confirmed{order.deliveryConfirmedByName ? ` by ${order.deliveryConfirmedByName}` : ''} and Pi escrow released.
            </p>
          )}

          {canConfirmDelivery && (
            <p className="text-xs text-[#4A5A52] text-left leading-relaxed">
              The assigned distributor can scan this QR code directly in Agric on Pi at drop-off to immediately verify the release token and confirm delivery.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopyPayload}
              className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
            >
              {copiedPayload ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1B4332]" />
                  <span>Copied QR Code</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy QR Payload</span>
                </>
              )}
            </button>

            {dataUrl && (
              <a
                href={dataUrl}
                download={`${order.orderNumber}-waybill-qr.png`}
                className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save QR PNG</span>
              </a>
            )}
          </div>

          {canConfirmDelivery && onOpenScanner && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScanner();
              }}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold bg-[#F8F8F6] border border-[#1B4332]/40 text-[#1B4332] rounded-lg hover:bg-[#F0FDF4] transition-colors whitespace-nowrap"
            >
              <ScanLine className="w-4 h-4" />
              <span>Open Distributor Order Scanner</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
