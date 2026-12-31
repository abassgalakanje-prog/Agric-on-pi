import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, Loader2, PenTool } from 'lucide-react';
import { isSafeSignatureUrl, uploadAgriMediaFile } from '../lib/mediaUpload';
import {
  isLikelyNetworkError,
  isOfflinePendingUrl,
  saveOfflineMediaBlob,
} from '../lib/offlineSyncQueue';
import { useI18n } from '../lib/i18n';

interface SignaturePadProps {
  signerName: string;
  onSignerNameChange: (name: string) => void;
  capturedUrl?: string;
  onCaptured: (url: string | undefined) => void;
  getAuthTokens: () => Promise<{ authToken: string; piToken?: string } | null>;
  disabled?: boolean;
  allowOfflineQueue?: boolean;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({
  signerName,
  onSignerNameChange,
  capturedUrl,
  onCaptured,
  getAuthTokens,
  disabled = false,
  allowOfflineQueue = true,
}) => {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#18221D';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || saving) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getPoint(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setHasStrokes(true);
    if (capturedUrl) {
      onCaptured(undefined);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled || saving) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    setHasStrokes(false);
    setErrorMsg(null);
    onCaptured(undefined);
  };

  const handleSaveSignature = async () => {
    if (!canvasRef.current || !hasStrokes || disabled) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvasRef.current?.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) {
        throw new Error('Unable to export signature image.');
      }

      if (allowOfflineQueue && typeof navigator !== 'undefined' && navigator.onLine === false) {
        const queued = await saveOfflineMediaBlob({
          blob,
          fileName: 'pod-signature.png',
          mimeType: 'image/png',
          purpose: 'pod_signature',
        });
        onCaptured(queued.url);
        return;
      }

      const tokens = await getAuthTokens();
      if (!tokens?.authToken) {
        throw new Error('Sign in with Pi or Google to save Proof-of-Delivery signature.');
      }

      try {
        const attachment = await uploadAgriMediaFile({
          file: blob,
          fileName: 'pod-signature.png',
          purpose: 'pod_signature',
          authToken: tokens.authToken,
          piToken: tokens.piToken,
        });
        onCaptured(attachment.url);
      } catch (uploadErr) {
        if (allowOfflineQueue && isLikelyNetworkError(uploadErr)) {
          const queued = await saveOfflineMediaBlob({
            blob,
            fileName: 'pod-signature.png',
            mimeType: 'image/png',
            purpose: 'pod_signature',
          });
          onCaptured(queued.url);
          return;
        }
        throw uploadErr;
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save signature.');
    } finally {
      setSaving(false);
    }
  };

  const isQueuedSig = isOfflinePendingUrl(capturedUrl);
  const hasSavedSig = isSafeSignatureUrl(capturedUrl) || isQueuedSig;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3F4E46]">
          <PenTool className="w-3.5 h-3.5 text-[#1B4332]" />
          <span>{t('pod.signatureTitle')}</span>
        </label>
        <input
          type="text"
          maxLength={100}
          disabled={disabled}
          value={signerName}
          onChange={(e) => onSignerNameChange(e.target.value)}
          placeholder={t('pod.signerPlaceholder')}
          aria-label={t('pod.signatureTitle')}
          className="px-2.5 py-1.5 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332] sm:w-48"
        />
      </div>

      <div className="border border-[#D4D8D0] rounded-lg overflow-hidden bg-white">
        <canvas
          ref={canvasRef}
          width={520}
          height={150}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-32 touch-none cursor-crosshair block bg-white"
        />
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#F8F8F6] border-t border-[#E2E5DF]">
          <span className="text-[11px] text-[#4A5A52]">
            {isQueuedSig ? (
              <span className="text-[#B45309] font-semibold">{t('pod.sigQueuedOffline')}</span>
            ) : hasSavedSig ? (
              <span className="text-[#15803D] font-semibold">{t('pod.sigAttached')}</span>
            ) : hasStrokes ? (
              t('pod.sigHintReady')
            ) : (
              t('pod.sigHintEmpty')
            )}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled || saving}
              onClick={handleClear}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#4A5A52] hover:text-[#18221D] bg-white border border-[#D4D8D0] rounded-md"
            >
              <Eraser className="w-3 h-3" />
              <span>{t('pod.clear')}</span>
            </button>
            <button
              type="button"
              disabled={disabled || saving || !hasStrokes || hasSavedSig}
              onClick={handleSaveSignature}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#1B4332] text-white rounded-md hover:bg-[#2D6A4F] disabled:opacity-40"
            >
              {saving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Check className="w-3 h-3" />
              )}
              <span>{hasSavedSig ? t('pod.attached') : t('pod.attachSignature')}</span>
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-1.5">
          {errorMsg}
        </p>
      )}
    </div>
  );
};
