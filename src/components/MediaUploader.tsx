import React, { useEffect, useId, useState } from 'react';
import { ExternalLink, FileText, ImagePlus, Loader2, Lock, Trash2, UploadCloud } from 'lucide-react';
import { MediaAttachment, MediaMimeType, UploadPurpose } from '../types';
import {
  compressRasterImageIfNeeded,
  fetchProtectedUploadBlobUrl,
  formatFileSize,
  isSafeUploadUrl,
  uploadAgriMediaFile,
} from '../lib/mediaUpload';
import {
  getOfflineMediaObjectUrl,
  isLikelyNetworkError,
  isOfflinePendingUrl,
  saveOfflineMediaBlob,
} from '../lib/offlineSyncQueue';
import { useI18n } from '../lib/i18n';

interface MediaUploaderProps {
  label: string;
  helperText?: string;
  purpose: UploadPurpose;
  accept: string;
  maxFiles: number;
  items: MediaAttachment[];
  disabled?: boolean;
  allowOfflineQueue?: boolean;
  getAuthTokens: () => Promise<{ authToken: string; piToken?: string } | null>;
  onChange: (nextItems: MediaAttachment[]) => void;
  compact?: boolean;
}

const UploadAttachmentPreview: React.FC<{
  att: MediaAttachment;
  purpose: UploadPurpose;
  getAuthTokens: () => Promise<{ authToken: string; piToken?: string } | null>;
}> = ({ att, purpose, getAuthTokens }) => {
  const isOfflinePending = isOfflinePendingUrl(att.url);
  const safeUrl = isSafeUploadUrl(att.url) ? att.url : '';
  const isPdf = att.mimeType === 'application/pdf';
  const requiresAuth = purpose === 'kyc_license';
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [authError, setAuthError] = useState(false);

  useEffect(() => {
    if (!isOfflinePending && (!requiresAuth || !safeUrl)) {
      setBlobUrl(null);
      return;
    }
    let active = true;
    let createdObjectUrl: string | null = null;
    setAuthError(false);

    const loader = isOfflinePending
      ? getOfflineMediaObjectUrl(att.url)
      : fetchProtectedUploadBlobUrl(safeUrl, getAuthTokens);

    void loader
      .then((objUrl) => {
        if (!objUrl) return;
        if (!active) {
          URL.revokeObjectURL(objUrl);
          return;
        }
        createdObjectUrl = objUrl;
        setBlobUrl(objUrl);
      })
      .catch(() => {
        if (active) setAuthError(true);
      });

    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [isOfflinePending, att.url, requiresAuth, safeUrl, getAuthTokens]);

  const resolvedHref = isOfflinePending ? blobUrl || '#' : requiresAuth ? blobUrl || '#' : safeUrl || '#';

  if (isPdf) {
    return (
      <a
        href={resolvedHref}
        download={requiresAuth || isOfflinePending ? att.name : undefined}
        target={requiresAuth || isOfflinePending ? undefined : '_blank'}
        rel="noopener noreferrer"
        className="flex flex-col items-center justify-center p-3 h-24 text-center hover:bg-[#ECEEE8] transition-colors"
      >
        <FileText className="w-6 h-6 text-[#1B4332] mb-1" />
        <span className="text-[11px] font-medium text-[#18221D] line-clamp-1 w-full">
          {att.name}
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] text-[#4A5A52] mt-0.5">
          {isOfflinePending ? (
            <span>Queued · {formatFileSize(att.sizeBytes)}</span>
          ) : requiresAuth ? (
            <>
              <Lock className="w-2.5 h-2.5 text-[#1B4332]" />
              <span>{authError ? 'Restricted PDF' : `Private PDF · ${formatFileSize(att.sizeBytes)}`}</span>
            </>
          ) : (
            <>
              <span>PDF · {formatFileSize(att.sizeBytes)}</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </>
          )}
        </span>
      </a>
    );
  }

  return (
    <a
      href={resolvedHref}
      download={requiresAuth ? att.name : undefined}
      target={requiresAuth || isOfflinePending ? undefined : '_blank'}
      rel="noopener noreferrer"
      className="relative flex items-center justify-center h-24 bg-[#ECEEE8]"
      title={att.name}
    >
      {isOfflinePending ? (
        blobUrl ? (
          <>
            <img src={blobUrl} alt={att.name} className="w-full h-full object-cover" />
            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-medium bg-[#B45309] text-white rounded">
              Queued
            </span>
          </>
        ) : (
          <span className="text-[11px] text-[#4A5A52]">Queued offline</span>
        )
      ) : requiresAuth ? (
        blobUrl ? (
          <img src={blobUrl} alt={att.name} className="w-full h-full object-cover" />
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#4A5A52] px-2 text-center">
            <Lock className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
            <span>{authError ? 'Restricted License' : 'Loading private file...'}</span>
          </span>
        )
      ) : (
        safeUrl && <img src={safeUrl} alt={att.name} className="w-full h-full object-cover" />
      )}
    </a>
  );
};

export const MediaUploader: React.FC<MediaUploaderProps> = ({
  label,
  helperText,
  purpose,
  accept,
  maxFiles,
  items,
  disabled = false,
  allowOfflineQueue,
  getAuthTokens,
  onChange,
  compact = false,
}) => {
  const { t } = useI18n();
  const inputId = useId();
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const offlineFallbackAllowed = allowOfflineQueue ?? purpose === 'pod_photo';

  const queueFileLocally = async (file: File): Promise<MediaAttachment> => {
    const normalized =
      purpose === 'pod_signature'
        ? { blob: file as Blob, name: file.name }
        : await compressRasterImageIfNeeded(file, file.name);
    if (normalized.blob.size <= 0 || normalized.blob.size > 4 * 1024 * 1024) {
      throw new Error(`"${file.name}" exceeds the 4 MB upload limit after compression.`);
    }
    const rawMime = (normalized.blob.type || file.type || '').toLowerCase();
    const mimeType: MediaMimeType =
      rawMime === 'image/png'
        ? 'image/png'
        : rawMime === 'image/webp'
        ? 'image/webp'
        : rawMime === 'application/pdf'
        ? 'application/pdf'
        : 'image/jpeg';
    return saveOfflineMediaBlob({
      blob: normalized.blob,
      fileName: normalized.name,
      mimeType,
      purpose,
    });
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);

    const remainingSlots = Math.max(0, maxFiles - items.length);
    if (remainingSlots <= 0) {
      setErrorMsg(`Maximum of ${maxFiles} files attached.`);
      e.target.value = '';
      return;
    }

    const files = Array.from(fileList).slice(0, remainingSlots);
    setUploading(true);
    try {
      const uploaded: MediaAttachment[] = [];
      if (offlineFallbackAllowed && typeof navigator !== 'undefined' && navigator.onLine === false) {
        for (const file of files) {
          uploaded.push(await queueFileLocally(file));
        }
      } else {
        const tokens = await getAuthTokens();
        if (!tokens?.authToken) {
          throw new Error('Sign in with Pi or Google to upload photos or inspection certificates.');
        }

        for (const file of files) {
          try {
            const attachment = await uploadAgriMediaFile({
              file,
              fileName: file.name,
              purpose,
              authToken: tokens.authToken,
              piToken: tokens.piToken,
            });
            uploaded.push(attachment);
          } catch (uploadErr) {
            if (offlineFallbackAllowed && isLikelyNetworkError(uploadErr)) {
              uploaded.push(await queueFileLocally(file));
            } else {
              throw uploadErr;
            }
          }
        }
      }

      onChange([...items, ...uploaded].slice(0, maxFiles));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload selected file.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleRemove = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const canAddMore = items.length < maxFiles && !disabled && !uploading;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-xs font-medium text-[#3F4E46]">
          {label}{' '}
          <span className="font-mono text-[11px] text-[#6B7280] tabular-nums">
            ({items.length}/{maxFiles})
          </span>
        </label>
        {canAddMore && (
          <label
            htmlFor={inputId}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1B4332] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg hover:bg-[#DCFCE7] cursor-pointer transition-colors"
          >
            {purpose === 'inspection_cert' ||
            purpose === 'dispute_proof' ||
            purpose === 'kyc_license' ? (
              <UploadCloud className="w-3.5 h-3.5" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5" />
            )}
            <span>{t('pod.addFile')}</span>
          </label>
        )}
      </div>

      {helperText && <p className="text-[11px] text-[#4A5A52]">{helperText}</p>}

      <input
        id={inputId}
        type="file"
        accept={accept}
        multiple={maxFiles > 1}
        disabled={!canAddMore}
        onChange={handleFilesSelected}
        className="sr-only"
      />

      {uploading && (
        <div className="inline-flex items-center gap-2 text-xs text-[#1B4332] bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg px-3 py-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{t('pod.uploading')}</span>
        </div>
      )}

      {items.length > 0 && (
        <div
          className={`grid gap-2.5 ${
            compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
          }`}
        >
          {items.map((att, idx) => {
            const isPdf = att.mimeType === 'application/pdf';
            return (
              <div
                key={att.id}
                className="relative group border border-[#E2E5DF] rounded-lg overflow-hidden bg-[#F8F8F6]"
              >
                <UploadAttachmentPreview
                  att={att}
                  purpose={purpose}
                  getAuthTokens={getAuthTokens}
                />

                {purpose === 'harvest_photo' && idx === 0 && !isPdf && (
                  <span className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[10px] font-medium bg-[#1B4332]/90 text-white rounded">
                    Cover
                  </span>
                )}

                {!disabled && (
                  <button
                    type="button"
                    onClick={() => handleRemove(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="absolute top-1 right-1 p-1 rounded-md bg-white/90 text-[#B91C1C] border border-[#FECACA] hover:bg-[#FEF2F2] shadow-sm"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {items.length === 0 && !uploading && (
        <label
          htmlFor={canAddMore ? inputId : undefined}
          className={`flex items-center justify-center gap-2 border border-dashed border-[#D4D8D0] rounded-lg px-3 py-3 text-xs text-[#4A5A52] bg-[#F8F8F6] ${
            canAddMore ? 'cursor-pointer hover:border-[#1B4332] hover:text-[#18221D]' : 'opacity-60'
          }`}
        >
          {purpose === 'inspection_cert' ||
          purpose === 'dispute_proof' ||
          purpose === 'kyc_license' ? (
            <FileText className="w-4 h-4 text-[#1B4332]" />
          ) : (
            <ImagePlus className="w-4 h-4 text-[#1B4332]" />
          )}
          <span>
            {purpose === 'harvest_photo'
              ? 'Select JPG, PNG, or WEBP photos of the actual harvest lot'
              : purpose === 'inspection_cert'
              ? 'Upload PDF or photo moisture, weight, or lab certificates'
              : purpose === 'dispute_proof'
              ? 'Attach damaged cargo photos or weighbridge inspection reports'
              : purpose === 'kyc_license'
              ? 'Upload business registration, tax ID, or export license PDF/photo'
              : 'Upload cargo arrival photos'}
          </span>
        </label>
      )}

      {errorMsg && (
        <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-1.5">
          {errorMsg}
        </p>
      )}
    </div>
  );
};
