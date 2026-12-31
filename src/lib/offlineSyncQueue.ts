import { MediaAttachment, MediaMimeType, UploadPurpose } from '../types';
import { ParsedOrderQr } from './qrPayload';
import { isSafeSignatureUrl, isSafeUploadUrl, uploadAgriMediaFile } from './mediaUpload';

const DB_NAME = 'agripi_offline_sync_v1';
const DB_VERSION = 1;
const STORE_MEDIA = 'media_blobs';
const STORE_QUEUE = 'delivery_queue';
export const AGRIPI_SYNC_TAG = 'agripi-offline-sync';

const OFFLINE_MEDIA_URL_REGEX = /^offline:\/\/(upl_[a-f0-9]{16,32})\.(jpg|png|webp|pdf)$/;

export interface OfflineMediaRecord {
  id: string;
  url: string;
  name: string;
  mimeType: MediaMimeType;
  purpose: UploadPurpose;
  sizeBytes: number;
  blob: Blob;
  createdAtMs: number;
}

export type OfflineDeliveryTaskKind = 'qr_delivery' | 'manual_delivery';
export type OfflineDeliveryTaskStatus = 'queued' | 'syncing' | 'failed';

export interface OfflineDeliveryTask {
  id: string;
  kind: OfflineDeliveryTaskKind;
  orderId: string;
  orderNumber: string;
  cropName: string;
  actorUid?: string;
  parsedQr?: ParsedOrderQr;
  manualReleaseCode?: string;
  resolutionNotes?: string;
  podPhotos: MediaAttachment[];
  podSignatureUrl?: string;
  podSignerName?: string;
  status: OfflineDeliveryTaskStatus;
  attempts: number;
  lastError?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

type QueueListener = (tasks: OfflineDeliveryTask[]) => void;
const queueListeners = new Set<QueueListener>();
const memoryMediaMap = new Map<string, OfflineMediaRecord>();
const memoryQueueMap = new Map<string, OfflineDeliveryTask>();

export function isOfflinePendingUrl(url: unknown): url is string {
  return typeof url === 'string' && OFFLINE_MEDIA_URL_REGEX.test(url.trim());
}

export function extractOfflineMediaId(url: string): string | null {
  const m = url.trim().match(OFFLINE_MEDIA_URL_REGEX);
  return m ? m[1] : null;
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err instanceof TypeError) {
    return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('unavailable')
  );
}

function randomHex12(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

function extensionForMime(mimeType: MediaMimeType): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'application/pdf') return 'pdf';
  return 'jpg';
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_MEDIA)) {
          db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function notifyListeners(): Promise<void> {
  const tasks = await listOfflineDeliveryTasks();
  for (const fn of queueListeners) {
    try {
      fn(tasks);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeOfflineQueue(listener: QueueListener): () => void {
  queueListeners.add(listener);
  void listOfflineDeliveryTasks().then((tasks) => {
    if (queueListeners.has(listener)) {
      listener(tasks);
    }
  });
  return () => {
    queueListeners.delete(listener);
  };
}

export async function registerBackgroundSyncTag(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const syncMgr = (reg as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    }).sync;
    if (syncMgr && typeof syncMgr.register === 'function') {
      await syncMgr.register(AGRIPI_SYNC_TAG);
    }
  } catch {
    // Background Sync API unavailable in Safari/Firefox; window online listener handles sync
  }
}

export async function saveOfflineMediaBlob(params: {
  blob: Blob;
  fileName: string;
  mimeType: MediaMimeType;
  purpose: UploadPurpose;
}): Promise<MediaAttachment> {
  const id = `upl_${randomHex12()}`;
  const ext = extensionForMime(params.mimeType);
  const url = `offline://${id}.${ext}`;
  const nowMs = Date.now();
  const cleanName = params.fileName.trim().slice(0, 120) || `file.${ext}`;

  const record: OfflineMediaRecord = {
    id,
    url,
    name: cleanName,
    mimeType: params.mimeType,
    purpose: params.purpose,
    sizeBytes: params.blob.size,
    blob: params.blob,
    createdAtMs: nowMs,
  };

  memoryMediaMap.set(id, record);
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_MEDIA, 'readwrite');
        tx.objectStore(STORE_MEDIA).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  return {
    id,
    url,
    name: cleanName,
    mimeType: params.mimeType,
    sizeBytes: params.blob.size,
    uploadedAtMs: nowMs,
  };
}

export async function getOfflineMediaRecordByUrl(url: string): Promise<OfflineMediaRecord | null> {
  const id = extractOfflineMediaId(url);
  if (!id) return null;
  const cached = memoryMediaMap.get(id);
  if (cached) return cached;

  const db = await openOfflineDb();
  if (!db) return null;
  const rec = await new Promise<OfflineMediaRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(id);
      req.onsuccess = () => resolve((req.result as OfflineMediaRecord | undefined) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  if (rec) {
    memoryMediaMap.set(id, rec);
  }
  return rec;
}

export async function getOfflineMediaObjectUrl(url: string): Promise<string | null> {
  const rec = await getOfflineMediaRecordByUrl(url);
  if (!rec) return null;
  return URL.createObjectURL(rec.blob);
}

export async function deleteOfflineMediaById(id: string): Promise<void> {
  memoryMediaMap.delete(id);
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      tx.objectStore(STORE_MEDIA).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

export async function listOfflineDeliveryTasks(): Promise<OfflineDeliveryTask[]> {
  const db = await openOfflineDb();
  if (!db) {
    return Array.from(memoryQueueMap.values()).sort((a, b) => a.createdAtMs - b.createdAtMs);
  }
  const tasks = await new Promise<OfflineDeliveryTask[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as OfflineDeliveryTask[]) : [];
        resolve(list);
      };
      req.onerror = () => resolve(Array.from(memoryQueueMap.values()));
    } catch {
      resolve(Array.from(memoryQueueMap.values()));
    }
  });
  db.close();
  return tasks.sort((a, b) => a.createdAtMs - b.createdAtMs);
}

export async function enqueueOfflineDeliveryTask(params: {
  kind: OfflineDeliveryTaskKind;
  orderId: string;
  orderNumber: string;
  cropName: string;
  actorUid?: string;
  parsedQr?: ParsedOrderQr;
  manualReleaseCode?: string;
  resolutionNotes?: string;
  podPhotos?: MediaAttachment[];
  podSignatureUrl?: string;
  podSignerName?: string;
}): Promise<OfflineDeliveryTask> {
  const existingTasks = await listOfflineDeliveryTasks();
  const duplicate = existingTasks.find(
    (t) =>
      (params.orderId && t.orderId === params.orderId) ||
      (params.orderNumber &&
        t.orderNumber.toUpperCase() === params.orderNumber.toUpperCase())
  );

  const nowMs = Date.now();
  const task: OfflineDeliveryTask = {
    id: duplicate?.id || `sync_${randomHex12()}`,
    kind: params.kind,
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    cropName: params.cropName,
    ...(params.actorUid ? { actorUid: params.actorUid } : {}),
    ...(params.parsedQr ? { parsedQr: params.parsedQr } : {}),
    ...(params.manualReleaseCode ? { manualReleaseCode: params.manualReleaseCode } : {}),
    ...(params.resolutionNotes ? { resolutionNotes: params.resolutionNotes } : {}),
    podPhotos: params.podPhotos || [],
    ...(params.podSignatureUrl ? { podSignatureUrl: params.podSignatureUrl } : {}),
    ...(params.podSignerName ? { podSignerName: params.podSignerName } : {}),
    status: 'queued',
    attempts: duplicate?.attempts || 0,
    createdAtMs: duplicate?.createdAtMs || nowMs,
    updatedAtMs: nowMs,
  };

  memoryQueueMap.set(task.id, task);
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).put(task);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  await registerBackgroundSyncTag();
  await notifyListeners();
  return task;
}

export async function updateOfflineDeliveryTask(task: OfflineDeliveryTask): Promise<void> {
  const next: OfflineDeliveryTask = {
    ...task,
    updatedAtMs: Date.now(),
  };
  memoryQueueMap.set(next.id, next);
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).put(next);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }
  await notifyListeners();
}

export async function removeOfflineDeliveryTask(taskId: string): Promise<void> {
  const existing = memoryQueueMap.get(taskId);
  memoryQueueMap.delete(taskId);

  const db = await openOfflineDb();
  let storedTask = existing;
  if (db) {
    if (!storedTask) {
      storedTask = await new Promise<OfflineDeliveryTask | undefined>((resolve) => {
        try {
          const tx = db.transaction(STORE_QUEUE, 'readonly');
          const req = tx.objectStore(STORE_QUEUE).get(taskId);
          req.onsuccess = () => resolve(req.result as OfflineDeliveryTask | undefined);
          req.onerror = () => resolve(undefined);
        } catch {
          resolve(undefined);
        }
      });
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).delete(taskId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  if (storedTask) {
    for (const p of storedTask.podPhotos) {
      const mediaId = extractOfflineMediaId(p.url);
      if (mediaId) await deleteOfflineMediaById(mediaId);
    }
    if (storedTask.podSignatureUrl) {
      const sigId = extractOfflineMediaId(storedTask.podSignatureUrl);
      if (sigId) await deleteOfflineMediaById(sigId);
    }
  }

  await notifyListeners();
}

export async function clearFailedOfflineTasks(): Promise<void> {
  const tasks = await listOfflineDeliveryTasks();
  for (const t of tasks) {
    if (t.status === 'failed') {
      await removeOfflineDeliveryTask(t.id);
    }
  }
}

export async function resolveAndUploadOfflinePod(params: {
  task: OfflineDeliveryTask;
  authToken: string;
  piToken?: string;
}): Promise<{
  podPhotos: MediaAttachment[];
  podSignatureUrl?: string;
  podSignerName?: string;
}> {
  const { task, authToken, piToken } = params;
  const resolvedPhotos: MediaAttachment[] = [];
  let changed = false;

  for (const item of task.podPhotos) {
    if (isSafeUploadUrl(item.url)) {
      resolvedPhotos.push(item);
      continue;
    }
    if (isOfflinePendingUrl(item.url)) {
      const media = await getOfflineMediaRecordByUrl(item.url);
      if (!media) {
        continue;
      }
      const uploaded = await uploadAgriMediaFile({
        file: media.blob,
        fileName: media.name,
        purpose: media.purpose,
        authToken,
        piToken,
      });
      resolvedPhotos.push(uploaded);
      await deleteOfflineMediaById(media.id);
      changed = true;
    }
  }

  let resolvedSig = isSafeSignatureUrl(task.podSignatureUrl) ? task.podSignatureUrl : undefined;
  if (!resolvedSig && task.podSignatureUrl && isOfflinePendingUrl(task.podSignatureUrl)) {
    const sigMedia = await getOfflineMediaRecordByUrl(task.podSignatureUrl);
    if (sigMedia) {
      const uploadedSig = await uploadAgriMediaFile({
        file: sigMedia.blob,
        fileName: sigMedia.name,
        purpose: 'pod_signature',
        authToken,
        piToken,
      });
      resolvedSig = uploadedSig.url;
      await deleteOfflineMediaById(sigMedia.id);
      changed = true;
    }
  }

  if (changed) {
    await updateOfflineDeliveryTask({
      ...task,
      podPhotos: resolvedPhotos,
      ...(resolvedSig ? { podSignatureUrl: resolvedSig } : { podSignatureUrl: undefined }),
    });
  }

  return {
    podPhotos: resolvedPhotos,
    ...(resolvedSig ? { podSignatureUrl: resolvedSig } : {}),
    ...(task.podSignerName ? { podSignerName: task.podSignerName } : {}),
  };
}
