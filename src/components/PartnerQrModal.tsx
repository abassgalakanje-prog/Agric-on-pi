import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, X } from 'lucide-react';
import { buildPartnerQrPayload } from '../lib/qrPayload';
import { Producer } from '../types';

interface PartnerQrModalProps {
  partner: Producer | null;
  onClose: () => void;
}

export const PartnerQrModal: React.FC<PartnerQrModalProps> = ({ partner, onClose }) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!partner) {
      setDataUrl('');
      return;
    }

    const payload = buildPartnerQrPayload(partner);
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
  }, [partner]);

  if (!partner) return null;

  const handleCopyPartnerId = async () => {
    try {
      await navigator.clipboard.writeText(partner.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#18221D]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="partner-qr-title"
    >
      <div className="bg-white border border-[#E2E5DF] rounded-xl w-full max-w-sm overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E5DF]">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332]">
            <QrCode className="w-4 h-4" />
            <span>Agric on Pi Partner QR Pass</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label="Close QR pass"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-center">
          <div>
            <h3 id="partner-qr-title" className="text-base font-bold text-[#18221D]">
              {partner.businessName}
            </h3>
            <p className="text-xs text-[#4A5A52] mt-0.5">
              {partner.region}
              {partner.ghanaPostGps ? ` · ${partner.ghanaPostGps}` : ''}
            </p>
          </div>

          <div className="mx-auto w-[240px] h-[240px] bg-white border border-[#E2E5DF] rounded-xl p-3 flex items-center justify-center">
            {dataUrl ? (
              <img
                src={dataUrl}
                alt={`QR locator code for ${partner.businessName}`}
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="text-xs text-[#4A5A52]">Generating QR code...</span>
            )}
          </div>

          <div className="bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-2">
            <span className="text-[#4A5A52] shrink-0">Partner ID</span>
            <span className="font-mono font-semibold text-[#18221D] truncate">{partner.id}</span>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopyPartnerId}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1B4332]" />
                  <span>Copied ID</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy ID</span>
                </>
              )}
            </button>

            {dataUrl && (
              <a
                href={dataUrl}
                download={`${partner.id}-qr.png`}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save QR PNG</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
