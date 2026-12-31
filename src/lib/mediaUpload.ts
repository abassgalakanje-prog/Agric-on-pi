import { MediaAttachment, UploadPurpose } from '../types';

const SAFE_UPLOAD_URL_REGEX = /^\/api\/uploads\/upl_[a-f0-9]{16,32}\.(jpg|png|webp|pdf)$/;
const SAFE_SIGNATURE_URL_REGEX = /^\/api\/uploads\/upl_[a-f0-9]{16,32}\.png$/;

export function isSafeUploadUrl(url: unknown): url is string {
  return typeof url === 'string' && SAFE_UPLOAD_URL_REGEX.test(url.trim());
}

export function isSafeSignatureUrl(url: unknown): url is string {
  return typeof url === 'string' && SAFE_SIGNATURE_URL_REGEX.test(url.trim());
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file bytes.'));
    reader.readAsDataURL(blob);
  });
}

export async function compressRasterImageIfNeeded(
  file: Blob,
  fileName: string
): Promise<{ blob: Blob; name: string }> {
  const mime = (file.type || '').toLowerCase();
  const isCompressibleRaster =
    mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp';
  if (!isCompressibleRaster || file.size <= 380 * 1024 || mime === 'image/png' && file.size <= 650 * 1024) {
    return { blob: file, name: fileName };
  }

  try {
    const dataUrl = await readBlobAsDataUrl(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image file.'));
      el.src = dataUrl;
    });

    const maxEdge = 1440;
    const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob: file, name: fileName };
    ctx.drawImage(img, 0, 0, width, height);

    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.84)
    );
    if (!outBlob || outBlob.size >= file.size) {
      return { blob: file, name: fileName };
    }
    const baseName = fileName.replace(/\.[^.]+$/, '') || 'photo';
    return { blob: outBlob, name: `${baseName}.jpg` };
  } catch {
    return { blob: file, name: fileName };
  }
}

export async function uploadAgriMediaFile(params: {
  file: Blob;
  fileName: string;
  purpose: UploadPurpose;
  authToken: string;
  piToken?: string;
}): Promise<MediaAttachment> {
  const { file, fileName, purpose, authToken, piToken } = params;
  if (!authToken) {
    throw new Error('Sign in with Pi or Google before uploading photos or certificates.');
  }

  const normalized =
    purpose === 'pod_signature'
      ? { blob: file, name: fileName }
      : await compressRasterImageIfNeeded(file, fileName);

  if (normalized.blob.size > 4 * 1024 * 1024) {
    throw new Error(`"${fileName}" exceeds the 4 MB upload limit after compression.`);
  }

  const dataUrl = await readBlobAsDataUrl(normalized.blob);
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      ...(piToken ? { 'X-Pi-Token': piToken } : {}),
    },
    body: JSON.stringify({
      fileName: normalized.name,
      purpose,
      dataBase64: dataUrl,
    }),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.attachment) {
    throw new Error(payload?.error || 'Unable to upload file.');
  }

  const att = payload.attachment as MediaAttachment;
  if (!isSafeUploadUrl(att.url)) {
    throw new Error('Server returned an unexpected attachment URL.');
  }
  return att;
}

export async function fetchProtectedUploadBlobUrl(
  url: string,
  getAuthTokens: () => Promise<{ authToken: string; piToken?: string } | null>
): Promise<string> {
  if (!isSafeUploadUrl(url)) {
    throw new Error('Invalid attachment reference.');
  }
  const tokens = await getAuthTokens();
  const headers: Record<string, string> = {};
  if (tokens?.authToken) {
    headers.Authorization = `Bearer ${tokens.authToken}`;
  }
  if (tokens?.piToken) {
    headers['X-Pi-Token'] = tokens.piToken;
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    const errPayload = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errPayload?.error || 'Unable to load protected document.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

