const CONTROL_CHAR_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizeText(value: string, maxLength?: number): string {
  const cleaned = value.replace(CONTROL_CHAR_REGEX, '').trim();
  return typeof maxLength === 'number' && maxLength > 0
    ? cleaned.slice(0, maxLength)
    : cleaned;
}

export function sanitizeBatchId(value: string): string {
  const cleaned = sanitizeText(value, 32)
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '');
  return cleaned.slice(0, 32);
}

export function generateShipmentBatchId(): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const randPart = Math.floor(1000 + Math.random() * 8999);
  return `SB-${datePart}-${randPart}`;
}

export function sanitizeSafeUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = sanitizeText(rawUrl, 2048);
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function validateQrImageFile(
  file: File,
  maxBytes = 5 * 1024 * 1024
): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
    return { ok: false, error: 'Please select a valid PNG, JPG, or WebP QR image file.' };
  }
  if (file.size <= 0 || file.size > maxBytes) {
    return {
      ok: false,
      error: `Image file size must be under ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }
  return { ok: true };
}
