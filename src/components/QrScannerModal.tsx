import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, ImageUp, Keyboard, QrCode, RefreshCw, X } from 'lucide-react';
import {
  ParsedOrderQr,
  ParsedQrLocator,
  parseOrderQrPayload,
  parseQrCodePayload,
} from '../lib/qrPayload';
import { sanitizeText, validateQrImageFile } from '../lib/sanitize';
import { Producer } from '../types';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  partners?: Producer[];
  scanMode?: 'locator' | 'order';
  onDetected?: (result: ParsedQrLocator) => void;
  onOrderDetected?: (result: ParsedOrderQr) => void;
}

type ScanTab = 'camera' | 'upload' | 'manual';

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  partners = [],
  scanMode = 'locator',
  onDetected,
  onOrderDetected,
}) => {
  const isOrderMode = scanMode === 'order';
  const resolvedTitle =
    title || (isOrderMode ? 'Scan Order Waybill QR' : 'Scan Postal / Digital Address or Partner QR');
  const resolvedSubtitle =
    subtitle ||
    (isOrderMode
      ? 'Point your camera at an Agric on Pi Order QR, upload a waybill QR PNG, or paste the order QR code to trigger delivery confirmation.'
      : 'Point your camera at an address QR or Agric on Pi Partner Pass, upload a QR image, or enter a code.');
  const [activeTab, setActiveTab] = useState<ScanTab>('camera');
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [manualText, setManualText] = useState('');
  const [uploadPreviewName, setUploadPreviewName] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const handledRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDecodedRaw = useCallback(
    (rawText: string): boolean => {
      if (isOrderMode) {
        const parsedOrder = parseOrderQrPayload(rawText);
        if (!parsedOrder) {
          setScanError(
            `QR read ("${rawText.slice(0, 60)}") did not contain a valid Agric on Pi Order ID or Order Number.`
          );
          return false;
        }
        handledRef.current = true;
        stopCamera();
        onOrderDetected?.(parsedOrder);
        onClose();
        return true;
      }

      const parsed = parseQrCodePayload(rawText, partners);
      if (!parsed) {
        setScanError(
          `QR read ("${rawText.slice(0, 60)}") did not contain a recognized Postal / Digital Address, Partner ID, Plus Code, or coordinates.`
        );
        return false;
      }
      handledRef.current = true;
      stopCamera();
      onDetected?.(parsed);
      onClose();
      return true;
    },
    [isOrderMode, partners, onDetected, onOrderDetected, onClose, stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    handledRef.current = false;
    setScanError(null);
    setCameraError(null);
    setCameraStatus('starting');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraStatus('error');
      setCameraError(
        'Live camera access is unavailable in this browser context. Use Upload QR Image or Paste Code.'
      );
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }

      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      await video.play();
      setCameraStatus('active');

      const scanFrame = () => {
        if (handledRef.current) return;
        const vid = videoRef.current;
        const canvas = canvasRef.current;
        if (!vid || !canvas || vid.readyState < 2) {
          rafRef.current = window.requestAnimationFrame(scanFrame);
          return;
        }

        const vw = vid.videoWidth;
        const vh = vid.videoHeight;
        if (vw > 0 && vh > 0) {
          const maxDim = 720;
          const scale = Math.min(1, maxDim / Math.max(vw, vh));
          const cw = Math.round(vw * scale);
          const ch = Math.round(vh * scale);
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(vid, 0, 0, cw, ch);
            const imageData = ctx.getImageData(0, 0, cw, ch);
            const code = jsQR(imageData.data, cw, ch, {
              inversionAttempts: 'dontInvert',
            });
            if (code && code.data) {
              const accepted = handleDecodedRaw(code.data);
              if (accepted) return;
            }
          }
        }
        rafRef.current = window.requestAnimationFrame(scanFrame);
      };

      rafRef.current = window.requestAnimationFrame(scanFrame);
    } catch (err) {
      setCameraStatus('error');
      setCameraError(
        err instanceof Error
          ? `${err.message}. Allow camera access or switch to Upload QR Image.`
          : 'Unable to access camera. Switch to Upload QR Image or Paste Code.'
      );
    }
  }, [handleDecodedRaw, stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setScanError(null);
      setCameraError(null);
      setManualText('');
      setUploadPreviewName(null);
      setActiveTab('camera');
      return;
    }

    if (activeTab === 'camera') {
      void startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [open, activeTab, startCamera, stopCamera]);

  if (!open) return null;

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setScanError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateQrImageFile(file);
    if (!validation.ok) {
      setScanError(validation.error);
      e.target.value = '';
      return;
    }
    setUploadPreviewName(sanitizeText(file.name, 80));

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setScanError('Unable to process uploaded image.');
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        const decoded = jsQR(imageData.data, width, height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!decoded || !decoded.data) {
          setScanError(
            'No QR code was detected in that image. Ensure the QR square is crisp and uncropped.'
          );
          return;
        }
        handleDecodedRaw(decoded.data);
      };
      img.onerror = () => {
        setScanError('Could not read the selected image file.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    const cleaned = sanitizeText(manualText, 1200);
    if (!cleaned) {
      setScanError('Enter or paste a Postal / Digital Address, Partner ID, or QR payload.');
      return;
    }
    handleDecodedRaw(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#18221D]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
    >
      <div className="bg-white border border-[#E2E5DF] rounded-xl w-full max-w-md overflow-hidden shadow-xl">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#E2E5DF]">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4332] mb-0.5">
              <QrCode className="w-3.5 h-3.5" />
              <span>
                {isOrderMode ? 'Order Waybill QR Scanner' : 'QR Locator & Partner Scanner'}
              </span>
            </div>
            <h3 id="qr-scanner-title" className="text-base font-bold text-[#18221D]">
              {resolvedTitle}
            </h3>
            <p className="text-xs text-[#4A5A52] mt-0.5">{resolvedSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label="Close QR scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Input Method Switcher */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F2EE] rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('camera')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'camera'
                  ? 'bg-white text-[#18221D] shadow-sm'
                  : 'text-[#4A5A52] hover:text-[#18221D]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Camera</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'upload'
                  ? 'bg-white text-[#18221D] shadow-sm'
                  : 'text-[#4A5A52] hover:text-[#18221D]'
              }`}
            >
              <ImageUp className="w-3.5 h-3.5" />
              <span>QR Image</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('manual')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'manual'
                  ? 'bg-white text-[#18221D] shadow-sm'
                  : 'text-[#4A5A52] hover:text-[#18221D]'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>Paste / ID</span>
            </button>
          </div>

          {activeTab === 'camera' && (
            <div className="space-y-3">
              <div className="relative aspect-square w-full max-h-[290px] bg-[#18221D] rounded-xl overflow-hidden border border-[#E2E5DF] flex items-center justify-center">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className={`w-full h-full object-cover ${
                    cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                <canvas ref={canvasRef} className="hidden" />

                {cameraStatus === 'active' && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-48 h-48 border-2 border-white/80 rounded-xl shadow-[0_0_0_9999px_rgba(24,34,29,0.35)]" />
                  </div>
                )}

                {cameraStatus === 'starting' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-white/90 text-xs px-6 text-center gap-2">
                    <Camera className="w-6 h-6 text-white/75" />
                    <span>Starting device camera...</span>
                  </div>
                )}

                {cameraStatus === 'error' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#F8F8F6] text-[#18221D] text-xs px-6 text-center space-y-3">
                    <Camera className="w-6 h-6 text-[#4A5A52]" />
                    <p className="text-[#4A5A52] leading-relaxed">{cameraError}</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startCamera()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332]"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry Camera</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('upload')}
                        className="px-3 py-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
                      >
                        Upload QR Image
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-[#4A5A52] text-center">
                {isOrderMode
                  ? 'Accepts Agric on Pi Order Waybill QR PNGs, order links, or AG-order references.'
                  : 'Accepts Postal / Digital codes, Agric on Pi Partner IDs, Plus Codes, what3words, and GPS QR codes.'}
              </p>
            </div>
          )}

          {activeTab === 'upload' && (
            <div className="space-y-3">
              <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[#D4D8D0] hover:border-[#1B4332] bg-[#F8F8F6] rounded-xl p-8 text-center cursor-pointer transition-colors">
                <ImageUp className="w-7 h-7 text-[#1B4332]" />
                <span className="text-sm font-medium text-[#18221D]">
                  Select a QR Code Photo or Screenshot
                </span>
                <span className="text-xs text-[#4A5A52]">
                  {uploadPreviewName
                    ? `Last checked: ${uploadPreviewName}`
                    : isOrderMode
                    ? 'PNG, JPG, or WebP saved from an Agric on Pi Order Waybill QR pass'
                    : 'PNG, JPG, or WebP downloaded from an Agric on Pi Partner Pass or address QR label'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="sr-only"
                />
              </label>
            </div>
          )}

          {activeTab === 'manual' && (
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                  {isOrderMode
                    ? 'Order Number, Order ID, or Pasted Order QR Payload'
                    : 'Postal / Digital Address, Partner ID, or Scanned QR Text'}
                </label>
                <textarea
                  rows={3}
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  placeholder={
                    isOrderMode
                      ? 'e.g. AG-12345-678, ord-..., or pasted Order QR JSON payload'
                      : 'e.g. 50309, SW1A 1AA, prod-iowa-grain, or pasted QR JSON payload'
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#2D6A4F] transition-colors"
              >
                {isOrderMode ? 'Scan & Trigger Delivery Confirmation' : 'Decode & Fill Form'}
              </button>
            </form>
          )}

          {scanError && (
            <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
              {scanError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
