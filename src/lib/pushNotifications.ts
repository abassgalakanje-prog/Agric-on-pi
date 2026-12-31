import type {
  HarvestListing,
  NotificationDispatchLog,
  NotificationPreferences,
  PriceAlertRule,
  PushServerConfig,
} from '../types';

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getBrowserPushPermission(): NotificationPermission | 'unsupported' {
  if (!isWebPushSupported()) return 'unsupported';
  return Notification.permission;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getActiveBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeBrowserToWebPush(
  vapidPublicKey: string
): Promise<PushSubscriptionJSON> {
  if (!isWebPushSupported()) {
    throw new Error('This browser does not support background Web Push notifications.');
  }
  if (!vapidPublicKey) {
    throw new Error('Server Web Push key is not available yet.');
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    throw new Error(
      'Notification permission was blocked. Allow notifications in browser site settings to receive background alerts.'
    );
  }

  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;

  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    return existing.toJSON();
  }

  const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
  const sub = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
  });
  return sub.toJSON();
}

export async function unsubscribeBrowserFromWebPush(): Promise<string | null> {
  const existing = await getActiveBrowserPushSubscription();
  if (!existing) return null;
  const endpoint = existing.endpoint;
  await existing.unsubscribe();
  return endpoint;
}

export async function fetchPushServerConfig(): Promise<PushServerConfig> {
  const res = await fetch('/api/push/config');
  const payload = (await res.json().catch(() => ({}))) as Partial<PushServerConfig> & {
    error?: string;
  };
  if (!res.ok || !payload.publicKey) {
    throw new Error(payload.error || 'Unable to load Web Push server configuration.');
  }
  return payload as PushServerConfig;
}

export async function fetchPushPreferences(
  headers: Record<string, string>
): Promise<{
  preferences: NotificationPreferences;
  subscriptionCount: number;
  webPushReady: boolean;
  emailConfigured: boolean;
  smsConfigured: boolean;
}> {
  const res = await fetch('/api/push/preferences', { headers });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.preferences) {
    throw new Error(payload?.error || 'Unable to load notification preferences.');
  }
  return payload;
}

export async function savePushPreferences(
  headers: Record<string, string>,
  preferences: Partial<NotificationPreferences>
): Promise<{
  preferences: NotificationPreferences;
  subscriptionCount: number;
  emailConfigured: boolean;
  smsConfigured: boolean;
}> {
  const res = await fetch('/api/push/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ preferences }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.preferences) {
    throw new Error(payload?.error || 'Unable to save notification preferences.');
  }
  return payload;
}

export async function registerServerPushSubscription(
  headers: Record<string, string>,
  subscription: PushSubscriptionJSON
): Promise<{ subscribed: boolean; subscriptionCount: number }> {
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ subscription }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || 'Unable to register device push subscription.');
  }
  return payload;
}

export async function unregisterServerPushSubscription(
  headers: Record<string, string>,
  endpoint?: string
): Promise<{ subscribed: boolean; subscriptionCount: number }> {
  const res = await fetch('/api/push/subscribe', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ ...(endpoint ? { endpoint } : {}) }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || 'Unable to remove device push subscription.');
  }
  return payload;
}

export async function sendServerTestNotification(
  headers: Record<string, string>
): Promise<{ dispatches: NotificationDispatchLog[]; subscriptionCount: number }> {
  const res = await fetch('/api/push/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || 'Unable to dispatch test notification.');
  }
  return payload;
}

export async function syncAlertsAndMarketToServer(
  headers: Record<string, string>,
  params: {
    alerts?: PriceAlertRule[];
    lots?: HarvestListing[];
  }
): Promise<{ synced: number }> {
  const res = await fetch('/api/alerts/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      ...(params.alerts
        ? {
            alerts: params.alerts.map((a) => ({
              id: a.id,
              cropQuery: a.cropQuery,
              category: a.category,
              condition: a.condition,
              targetPricePi: a.targetPricePi,
              region: a.region,
              rainAlertEnabled: a.rainAlertEnabled,
              active: a.active,
            })),
          }
        : {}),
      ...(params.lots
        ? {
            lots: params.lots.slice(0, 100).map((l) => ({
              id: l.id,
              cropName: l.cropName,
              category: l.category,
              farmName: l.farmName,
              region: l.region,
              pricePerKgPi: l.pricePerKgPi,
              availableKg: l.availableKg,
              status: l.status,
            })),
          }
        : {}),
    }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || 'Unable to sync alert rules for background monitoring.');
  }
  return payload;
}

export async function evaluateAlertsNowOnServer(headers: Record<string, string>): Promise<{
  evaluatedRules: number;
  triggeredCount: number;
  dispatches: NotificationDispatchLog[];
}> {
  const res = await fetch('/api/alerts/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || 'Unable to run background alert check.');
  }
  return payload;
}

export async function fetchNotificationHistory(
  headers: Record<string, string>
): Promise<NotificationDispatchLog[]> {
  const res = await fetch('/api/notifications', { headers });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(payload?.notifications)) {
    throw new Error(payload?.error || 'Unable to load notification dispatch history.');
  }
  return payload.notifications;
}

export async function clearNotificationHistory(
  headers: Record<string, string>
): Promise<void> {
  const res = await fetch('/api/notifications', {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload?.error || 'Unable to clear notification history.');
  }
}

export type TradeLifecycleTriggerType =
  | 'chat_message'
  | 'rfq_update'
  | 'order_escrow'
  | 'shipment_tracking'
  | 'dispute_alert';

export interface TradeLifecycleEventPayload {
  recipientIds: string[];
  notifyAdmins?: boolean;
  triggerType: TradeLifecycleTriggerType;
  triggerKey: string;
  alertId?: string;
  title: string;
  body: string;
  url: '/#trade' | '/#network' | '/#orders' | '/#news' | '/#admin';
  metadata?: Record<string, string | number | boolean | undefined>;
}

export async function dispatchTradeLifecycleNotification(
  headers: Record<string, string>,
  payload: TradeLifecycleEventPayload
): Promise<void> {
  try {
    await fetch('/api/notifications/trade-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking best-effort lifecycle notification dispatch
  }
}

