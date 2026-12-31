export type PiScope = 'username' | 'payments' | 'wallet_address' | 'in_app_notifications';
export type PiDirection = 'user_to_app' | 'app_to_user';
export type PiAppNetwork = 'Pi Network' | 'Pi Testnet';
export type PiNativeFeature = 'inline_media' | 'request_permission' | 'ad_network';
export type PiAdType = 'interstitial' | 'rewarded';

export type PiIsAdReadyResponse = {
  type: PiAdType;
  ready: boolean;
};

export type PiRequestAdResponse = {
  type: PiAdType;
  result: 'AD_LOADED' | 'AD_FAILED_TO_LOAD' | 'AD_NOT_AVAILABLE' | 'ADS_NOT_SUPPORTED';
};

export type PiShowAdResponse =
  | {
      type: 'interstitial';
      result: 'AD_CLOSED' | 'AD_DISPLAY_ERROR' | 'AD_NETWORK_ERROR' | 'AD_NOT_AVAILABLE';
    }
  | {
      type: 'rewarded';
      result:
        | 'AD_REWARDED'
        | 'AD_CLOSED'
        | 'AD_DISPLAY_ERROR'
        | 'AD_NETWORK_ERROR'
        | 'AD_NOT_AVAILABLE'
        | 'ADS_NOT_SUPPORTED'
        | 'USER_UNAUTHENTICATED';
      adId?: string;
    };

export interface PiPaymentDTO {
  identifier: string;
  user_uid: string;
  amount: number;
  memo: string;
  metadata: Record<string, unknown>;
  from_address: string;
  to_address: string;
  direction: PiDirection;
  created_at: string;
  network: PiAppNetwork;
  status: {
    developer_approved: boolean;
    transaction_verified: boolean;
    developer_completed: boolean;
    cancelled: boolean;
    user_cancelled: boolean;
  };
  transaction: null | {
    txid: string;
    verified: boolean;
    _link: string;
  };
}

export interface PiPaymentData {
  amount: number;
  memo: string;
  metadata: Record<string, unknown>;
}

export interface PiAuthResult {
  accessToken: string;
  user: {
    uid: string;
    username: string;
    wallet_address?: string;
  };
}

export interface PiPaymentCallbacks {
  onReadyForServerApproval: (paymentId: string) => void;
  onReadyForServerCompletion: (paymentId: string, txid: string) => void;
  onCancel: (paymentId: string) => void;
  onError: (error: Error, payment?: PiPaymentDTO | unknown) => void;
}

export interface PiAdsModule {
  isAdReady: (adType: PiAdType) => Promise<PiIsAdReadyResponse>;
  requestAd: (adType: PiAdType) => Promise<PiRequestAdResponse>;
  showAd: (adType: PiAdType) => Promise<PiShowAdResponse>;
}

export interface PiSdkInstance {
  init: (config: { version: string; sandbox?: boolean }) => Promise<void> | void;
  authenticate: (
    scopes: string[],
    onIncompletePaymentFound: (payment: PiPaymentDTO | unknown) => void
  ) => Promise<PiAuthResult>;
  createPayment: (
    paymentData: PiPaymentData,
    callbacks: PiPaymentCallbacks
  ) => void;
  openShareDialog?: (title: string, message: string) => Promise<void> | void;
  nativeFeaturesList?: () => Promise<Array<PiNativeFeature | string>>;
  openUrlInSystemBrowser?: (url: string) => Promise<void>;
  Ads?: PiAdsModule;
}

declare global {
  interface Window {
    Pi?: PiSdkInstance;
  }
}

const PI_SDK_SCRIPT_URL = 'https://sdk.minepi.com/pi-sdk.js';

export interface PiInitResult {
  ok: boolean;
  reason?: 'sdk_missing' | 'init_failed' | 'init_timeout';
  message?: string;
}

let piInitPromise: Promise<PiInitResult> | null = null;
let piScriptLoadPromise: Promise<boolean> | null = null;
let piHostInitialized = false;
let piWalletAuthenticated = false;
let piPaymentsScopeGranted = false;
let cachedPiUsername = '';
let latestPiAuthToken: string | null = null;
let latestPiSdkToken: string | null = null;

export interface PiClientAuthTokens {
  authToken: string;
  piToken?: string;
}

export function clearPiAuthState(): void {
  piWalletAuthenticated = false;
  piPaymentsScopeGranted = false;
  cachedPiUsername = '';
  latestPiAuthToken = null;
  latestPiSdkToken = null;
  piService?.clearSession();
}

function isSignedChatToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  return parts.length === 2 && parts[0].length > 8 && parts[1].length > 20;
}

function buildAuthHeaders(authTokens?: PiClientAuthTokens | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const bearer = authTokens?.authToken || latestPiSdkToken || latestPiAuthToken;
  const candidatePiToken =
    authTokens?.piToken && !isSignedChatToken(authTokens.piToken)
      ? authTokens.piToken
      : latestPiSdkToken || authTokens?.piToken;
  const piToken = candidatePiToken && candidatePiToken !== bearer ? candidatePiToken : undefined;
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }
  if (piToken) {
    headers['X-Pi-Token'] = piToken;
  }
  return headers;
}

function isPiReferrer(): boolean {
  if (typeof document === 'undefined') return false;
  const ref = (document.referrer || '').toLowerCase();
  return ref.includes('minepi.com') || ref.includes('pinet.com');
}

export function isPiSdkScriptLoaded(): boolean {
  return typeof window !== 'undefined' && typeof window.Pi !== 'undefined';
}

export function isPiHostReady(): boolean {
  return piHostInitialized && isPiSdkScriptLoaded();
}

export function isPiBrowserAvailable(): boolean {
  // Do NOT treat window.Pi alone as Pi Browser: sdk.minepi.com/pi-sdk.js loads in every browser.
  return isPiHostReady() || isPiBrowserUserAgent() || isPiReferrer();
}

export function isPiBrowserUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /PiBrowser|minepi/i.test(ua);
}

export function isInsidePiEnvironment(): boolean {
  return piHostInitialized || isPiBrowserUserAgent() || isPiReferrer();
}

export function detectPiSandboxMode(_serverSandbox?: boolean): boolean {
  return false;
}

export function hasExplicitSandboxQueryParam(): boolean {
  return false;
}

export function getPiBrowserOpenUrl(_sandboxMode = false): string {
  if (typeof window === 'undefined') return '';
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('sandbox');
    url.searchParams.delete('pi_sandbox');
    return url.toString();
  } catch {
    return window.location.href;
  }
}

export async function ensurePiSdkLoaded(timeoutMs = 4500): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  if (window.Pi) {
    return true;
  }
  if (piScriptLoadPromise) {
    return piScriptLoadPromise;
  }

  piScriptLoadPromise = new Promise<boolean>((resolve) => {
    let finished = false;
    let pollTimer: number | null = null;
    let timeoutTimer: number | null = null;

    const finish = (loaded: boolean) => {
      if (finished) return;
      finished = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (timeoutTimer !== null) window.clearTimeout(timeoutTimer);
      if (!loaded) {
        piScriptLoadPromise = null;
      }
      resolve(loaded);
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${PI_SDK_SCRIPT_URL}"], script[src^="https://sdk.minepi.com/pi-sdk.js"]`
    );

    const scriptEl = existingScript && existingScript.dataset.piRetry !== 'failed'
      ? existingScript
      : (() => {
          const el = document.createElement('script');
          el.src = PI_SDK_SCRIPT_URL;
          el.async = true;
          el.dataset.piInjected = 'true';
          document.head.appendChild(el);
          return el;
        })();

    const onLoad = () => finish(Boolean(window.Pi));
    const onError = () => {
      scriptEl.dataset.piRetry = 'failed';
      finish(false);
    };

    scriptEl.addEventListener('load', onLoad, { once: true });
    scriptEl.addEventListener('error', onError, { once: true });

    // Poll briefly in case the script already finished loading before listeners attached.
    pollTimer = window.setInterval(() => {
      if (window.Pi) {
        finish(true);
      }
    }, 150);

    timeoutTimer = window.setTimeout(() => {
      finish(Boolean(window.Pi));
    }, timeoutMs);
  });

  return piScriptLoadPromise;
}

export async function initPiSdkWithStatus(forceRetry = false): Promise<PiInitResult> {
  if (piHostInitialized && window.Pi) {
    return { ok: true };
  }
  if (forceRetry && !piHostInitialized) {
    piInitPromise = null;
    if (typeof window !== 'undefined' && !window.Pi) {
      piScriptLoadPromise = null;
    }
  }

  const loaded = await ensurePiSdkLoaded();
  if (!loaded || !window.Pi) {
    return {
      ok: false,
      reason: 'sdk_missing',
      message:
        'Could not load the Pi SDK (sdk.minepi.com/pi-sdk.js). Check your connection or ad blocker, or open this app URL inside Pi Browser.',
    };
  }

  if (!piInitPromise) {
    piInitPromise = new Promise<PiInitResult>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({
          ok: false,
          reason: 'init_timeout',
          message:
            'No Pi Browser host responded. Open this app URL inside Pi Browser to sign in with Pi Mainnet, or use Google sign-in below.',
        });
      }, 4500);

      // Keep a single Pi.init({ version: '2.0' }) call in flight and swallow late SDK bridge timeouts.
      Promise.resolve()
        .then(() => window.Pi!.init({ version: '2.0' }))
        .then(() => {
          piHostInitialized = true;
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve({ ok: true });
        })
        .catch((err) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          const rawMsg = err instanceof Error ? err.message : String(err || '');
          const isBridgeTimeout = /messaging promise.*timed out/i.test(rawMsg);
          if (isBridgeTimeout) {
            resolve({
              ok: false,
              reason: 'init_timeout',
              message:
                'No Pi Browser host responded. Open this app URL inside Pi Browser to sign in with Pi Mainnet, or use Google sign-in below.',
            });
            return;
          }
          const detail = rawMsg ? ` (${rawMsg})` : '';
          resolve({
            ok: false,
            reason: 'init_failed',
            message: `Pi SDK failed to initialize${detail}. Open this app URL inside Pi Browser.`,
          });
        });
    });
  }

  return piInitPromise;
}

export async function initPiSdk(): Promise<boolean> {
  if (!isInsidePiEnvironment()) {
    return false;
  }
  const result = await initPiSdkWithStatus(false);
  return result.ok;
}

export async function getPiNativeFeatures(): Promise<string[]> {
  if (!isPiBrowserAvailable() || !window.Pi?.nativeFeaturesList) {
    return [];
  }
  try {
    const features = await window.Pi.nativeFeaturesList();
    return Array.isArray(features) ? features : [];
  } catch {
    return [];
  }
}

export async function shareWithPiNetwork(
  title: string,
  message: string
): Promise<'pi_share' | 'web_share' | 'clipboard'> {
  if (isPiBrowserAvailable() && window.Pi?.openShareDialog) {
    try {
      await window.Pi.openShareDialog(title, message);
      return 'pi_share';
    } catch {
      // Fall back cleanly if native share dialog is unavailable
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title,
        text: message,
        url: typeof window !== 'undefined' ? window.location.href : undefined,
      });
      return 'web_share';
    } catch {
      // Fall through to clipboard fallback
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(`${title}\n${message}`);
  }
  return 'clipboard';
}

export interface OpenSystemBrowserResult {
  ok: boolean;
  error?: string;
  updateRequired?: boolean;
}

/**
 * Opens an http/https URL in the device's system browser via Pi.openUrlInSystemBrowser().
 * Rejects non-http(s) URLs (such as javascript: or data:) and handles older Pi Browser errors.
 */
export async function openUrlInSystemBrowser(url: string): Promise<OpenSystemBrowserResult> {
  const raw = typeof url === 'string' ? url.trim() : '';
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: 'Invalid URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http and https URLs are permitted.' };
  }

  const initResult = await initPiSdkWithStatus(false);
  if (!initResult.ok || !window.Pi?.openUrlInSystemBrowser) {
    return {
      ok: false,
      updateRequired: Boolean(initResult.ok && window.Pi && !window.Pi.openUrlInSystemBrowser),
      error: initResult.ok
        ? 'Please update Pi Browser to open links in the system browser.'
        : initResult.message || 'Pi Browser host is not available.',
    };
  }

  try {
    await window.Pi.openUrlInSystemBrowser(parsed.toString());
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err || 'Unexpected error');
    const updateRequired = /no minimal requirements/i.test(message);
    return {
      ok: false,
      updateRequired,
      error: updateRequired
        ? 'Please update Pi Browser to support opening links in the system browser.'
        : /failed to open url/i.test(message)
          ? 'Failed to open URL in system browser.'
          : message || 'Unexpected error',
    };
  }
}

export async function isPiAdReady(adType: PiAdType): Promise<PiIsAdReadyResponse> {
  const initResult = await initPiSdkWithStatus(false);
  if (!initResult.ok || !window.Pi?.Ads?.isAdReady) {
    return { type: adType, ready: false };
  }
  try {
    return await window.Pi.Ads.isAdReady(adType);
  } catch {
    return { type: adType, ready: false };
  }
}

export async function requestPiAd(adType: PiAdType): Promise<PiRequestAdResponse> {
  const initResult = await initPiSdkWithStatus(false);
  if (!initResult.ok || !window.Pi?.Ads?.requestAd) {
    return { type: adType, result: 'AD_NOT_AVAILABLE' };
  }
  try {
    return await window.Pi.Ads.requestAd(adType);
  } catch {
    return { type: adType, result: 'AD_FAILED_TO_LOAD' };
  }
}

/**
 * Displays a Pi Ad Network interstitial or rewarded ad when supported.
 * Never grant rewards client-side unless adId is verified server-side via Pi Platform API.
 */
export async function showPiAd(adType: PiAdType): Promise<PiShowAdResponse> {
  const initResult = await initPiSdkWithStatus(false);
  if (!initResult.ok || !window.Pi?.Ads?.showAd) {
    return adType === 'rewarded'
      ? { type: 'rewarded', result: 'ADS_NOT_SUPPORTED' }
      : { type: 'interstitial', result: 'AD_NOT_AVAILABLE' };
  }
  try {
    return await window.Pi.Ads.showAd(adType);
  } catch {
    return adType === 'rewarded'
      ? { type: 'rewarded', result: 'AD_DISPLAY_ERROR' }
      : { type: 'interstitial', result: 'AD_DISPLAY_ERROR' };
  }
}

export interface PiAdVerificationResult {
  verified: boolean;
  rewarded: boolean;
  adId: string;
  mediator_ack_status?: string;
  error?: string;
}

export interface PiAdNetworkSupportResult {
  checked: boolean;
  supported: boolean;
  features: string[];
  message?: string;
}

export interface PiInterstitialAdFlowResult {
  ok: boolean;
  status:
    | 'AD_CLOSED'
    | 'ADS_NOT_SUPPORTED'
    | 'AD_NOT_AVAILABLE'
    | 'AD_FAILED_TO_LOAD'
    | 'AD_DISPLAY_ERROR'
    | 'AD_NETWORK_ERROR'
    | 'ERROR';
  message: string;
}

export interface PiRewardedAdFlowResult {
  ok: boolean;
  rewarded: boolean;
  status:
    | 'REWARD_GRANTED'
    | 'REWARD_NOT_GRANTED'
    | 'ADS_NOT_SUPPORTED'
    | 'USER_UNAUTHENTICATED'
    | 'AD_NOT_AVAILABLE'
    | 'AD_FAILED_TO_LOAD'
    | 'AD_CLOSED'
    | 'AD_DISPLAY_ERROR'
    | 'AD_NETWORK_ERROR'
    | 'VERIFICATION_FAILED'
    | 'ERROR';
  adId?: string;
  mediator_ack_status?: string;
  alreadyClaimed?: boolean;
  message: string;
}

let cachedAdNetworkSupport: PiAdNetworkSupportResult | null = null;

/**
 * Checks Pi.nativeFeaturesList() ahead of time for the "ad_network" capability
 * and caches the result for subsequent ad calls.
 */
export async function checkPiAdNetworkSupport(
  forceRefresh = false
): Promise<PiAdNetworkSupportResult> {
  if (cachedAdNetworkSupport && !forceRefresh) {
    return cachedAdNetworkSupport;
  }

  const initResult = await initPiSdkWithStatus(false);
  if (!initResult.ok || !window.Pi) {
    return {
      checked: false,
      supported: false,
      features: [],
      message:
        initResult.message ||
        'Open this app inside Pi Browser to check Pi Ad Network support.',
    };
  }

  if (typeof window.Pi.nativeFeaturesList !== 'function') {
    const result: PiAdNetworkSupportResult = {
      checked: true,
      supported: false,
      features: [],
      message: 'Please update Pi Browser to support the Pi Developer Ad Network.',
    };
    cachedAdNetworkSupport = result;
    return result;
  }

  try {
    const rawFeatures = await window.Pi.nativeFeaturesList();
    const features = Array.isArray(rawFeatures) ? rawFeatures.map(String) : [];
    const supported = features.includes('ad_network');
    const result: PiAdNetworkSupportResult = {
      checked: true,
      supported,
      features,
      message: supported
        ? 'Pi Ad Network (ad_network) is supported on this Pi Browser.'
        : 'Please update Pi Browser — this build does not include ad_network support.',
    };
    cachedAdNetworkSupport = result;
    return result;
  } catch (err) {
    return {
      checked: false,
      supported: false,
      features: [],
      message:
        err instanceof Error
          ? `Could not check Pi native features: ${err.message}`
          : 'Could not check Pi native features.',
    };
  }
}

/**
 * Verifies a rewarded ad's adId against the server-side Pi Platform API
 * (/api/ads_network/status/:adId -> GET /v2/ads_network/status/:adId).
 * Only grant rewards when rewarded === true (mediator_ack_status === 'granted').
 */
export async function verifyRewardedAdOnServer(
  adId: string,
  authTokens?: PiClientAuthTokens | null
): Promise<PiAdVerificationResult> {
  const cleanAdId = typeof adId === 'string' ? adId.trim() : '';
  if (!cleanAdId) {
    return { verified: false, rewarded: false, adId: '', error: 'Missing adId.' };
  }
  try {
    const res = await fetch(`/api/ads_network/status/${encodeURIComponent(cleanAdId)}`, {
      method: 'GET',
      headers: buildAuthHeaders(authTokens),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      verified?: boolean;
      rewarded?: boolean;
      adId?: string;
      mediator_ack_status?: string;
      error?: string;
    };
    if (!res.ok) {
      return {
        verified: false,
        rewarded: false,
        adId: cleanAdId,
        error: payload?.error || 'Could not verify rewarded ad status.',
      };
    }
    return {
      verified: Boolean(payload?.verified),
      rewarded: payload?.rewarded === true && payload?.mediator_ack_status === 'granted',
      adId: payload?.adId || cleanAdId,
      ...(payload?.mediator_ack_status
        ? { mediator_ack_status: payload.mediator_ack_status }
        : {}),
    };
  } catch (err) {
    return {
      verified: false,
      rewarded: false,
      adId: cleanAdId,
      error: err instanceof Error ? err.message : 'Unable to reach ad verification server.',
    };
  }
}

/**
 * Claims a verified rewarded ad on the server so the same adId cannot be replayed.
 * Server independently verifies mediator_ack_status === 'granted' via Pi Platform API.
 */
export async function claimRewardedAdOnServer(
  adId: string,
  authTokens?: PiClientAuthTokens | null
): Promise<{
  verified: boolean;
  rewarded: boolean;
  alreadyClaimed?: boolean;
  adId: string;
  mediator_ack_status?: string;
  error?: string;
}> {
  const cleanAdId = typeof adId === 'string' ? adId.trim() : '';
  if (!cleanAdId) {
    return { verified: false, rewarded: false, adId: '', error: 'Missing adId.' };
  }
  try {
    const res = await fetch('/api/pi/ads/claim', {
      method: 'POST',
      headers: buildAuthHeaders(authTokens),
      body: JSON.stringify({ adId: cleanAdId }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      verified?: boolean;
      rewarded?: boolean;
      alreadyClaimed?: boolean;
      adId?: string;
      mediator_ack_status?: string;
      error?: string;
    };
    if (!res.ok) {
      return {
        verified: false,
        rewarded: false,
        alreadyClaimed: Boolean(payload?.alreadyClaimed),
        adId: cleanAdId,
        ...(payload?.mediator_ack_status
          ? { mediator_ack_status: payload.mediator_ack_status }
          : {}),
        error: payload?.error || 'Could not claim rewarded ad.',
      };
    }
    return {
      verified: Boolean(payload?.verified),
      rewarded: payload?.rewarded === true && payload?.mediator_ack_status === 'granted',
      alreadyClaimed: Boolean(payload?.alreadyClaimed),
      adId: payload?.adId || cleanAdId,
      ...(payload?.mediator_ack_status
        ? { mediator_ack_status: payload.mediator_ack_status }
        : {}),
    };
  } catch (err) {
    return {
      verified: false,
      rewarded: false,
      adId: cleanAdId,
      error: err instanceof Error ? err.message : 'Unable to reach ad claim server.',
    };
  }
}

/**
 * Full Interstitial Ad flow:
 * nativeFeaturesList("ad_network") -> isAdReady("interstitial") -> requestAd("interstitial") -> showAd("interstitial").
 */
export async function showInterstitialAdWithChecks(): Promise<PiInterstitialAdFlowResult> {
  try {
    const support = await checkPiAdNetworkSupport(false);
    if (!support.supported) {
      return {
        ok: false,
        status: 'ADS_NOT_SUPPORTED',
        message:
          support.message ||
          'Please update Pi Browser to view Pi Developer Ad Network interstitial ads.',
      };
    }

    const readyRes = await isPiAdReady('interstitial');
    if (readyRes.ready !== true) {
      const requestRes = await requestPiAd('interstitial');
      if (requestRes.result === 'ADS_NOT_SUPPORTED') {
        cachedAdNetworkSupport = {
          checked: true,
          supported: false,
          features: support.features.filter((f) => f !== 'ad_network'),
          message: 'Please update Pi Browser to view ads.',
        };
        return {
          ok: false,
          status: 'ADS_NOT_SUPPORTED',
          message: 'Please update Pi Browser to view ads.',
        };
      }
      if (requestRes.result !== 'AD_LOADED') {
        return {
          ok: false,
          status: requestRes.result,
          message: 'Interstitial ads are temporarily unavailable. Please try again later.',
        };
      }
    }

    const showRes = await showPiAd('interstitial');
    if (showRes.type !== 'interstitial') {
      return {
        ok: false,
        status: 'AD_DISPLAY_ERROR',
        message: 'Unexpected ad response type.',
      };
    }
    if (showRes.result === 'AD_CLOSED') {
      return {
        ok: true,
        status: 'AD_CLOSED',
        message: 'Interstitial ad displayed and closed.',
      };
    }
    return {
      ok: false,
      status: showRes.result,
      message: `Interstitial ad could not be displayed (${showRes.result}).`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'ERROR',
      message: err instanceof Error ? err.message : 'Unexpected interstitial ad error.',
    };
  }
}

/**
 * Full Rewarded Ad flow with strict server-side verification:
 * nativeFeaturesList("ad_network") -> isAdReady("rewarded") -> requestAd("rewarded")
 * -> showAd("rewarded") -> POST /api/pi/ads/claim (GET /v2/ads_network/status/:adId).
 * Never grants rewards based on client response alone.
 */
export async function showRewardedAdAndVerify(
  authTokens?: PiClientAuthTokens | null
): Promise<PiRewardedAdFlowResult> {
  try {
    const support = await checkPiAdNetworkSupport(false);
    if (!support.supported) {
      return {
        ok: false,
        rewarded: false,
        status: 'ADS_NOT_SUPPORTED',
        message:
          support.message ||
          'Please update Pi Browser to watch rewarded ads.',
      };
    }

    const readyRes = await isPiAdReady('rewarded');
    if (readyRes.ready !== true) {
      const requestRes = await requestPiAd('rewarded');
      if (requestRes.result === 'ADS_NOT_SUPPORTED') {
        cachedAdNetworkSupport = {
          checked: true,
          supported: false,
          features: support.features.filter((f) => f !== 'ad_network'),
          message: 'Please update Pi Browser to watch rewarded ads.',
        };
        return {
          ok: false,
          rewarded: false,
          status: 'ADS_NOT_SUPPORTED',
          message: 'Please update Pi Browser to watch rewarded ads.',
        };
      }
      if (requestRes.result !== 'AD_LOADED') {
        return {
          ok: false,
          rewarded: false,
          status: requestRes.result,
          message: 'Ads are temporarily unavailable. Please try again later.',
        };
      }
    }

    const showRes = await showPiAd('rewarded');
    if (showRes.type !== 'rewarded') {
      return {
        ok: false,
        rewarded: false,
        status: 'AD_DISPLAY_ERROR',
        message: 'Unexpected ad response type.',
      };
    }

    if (showRes.result === 'ADS_NOT_SUPPORTED') {
      return {
        ok: false,
        rewarded: false,
        status: 'ADS_NOT_SUPPORTED',
        message: 'Please update Pi Browser to watch rewarded ads.',
      };
    }
    if (showRes.result === 'USER_UNAUTHENTICATED') {
      return {
        ok: false,
        rewarded: false,
        status: 'USER_UNAUTHENTICATED',
        message: 'Sign in with Pi Network before watching a rewarded ad.',
      };
    }
    if (showRes.result !== 'AD_REWARDED') {
      return {
        ok: false,
        rewarded: false,
        status: showRes.result,
        message:
          showRes.result === 'AD_CLOSED'
            ? 'Ad was closed before completing the reward.'
            : showRes.result === 'AD_NOT_AVAILABLE'
              ? 'Ads are temporarily unavailable. Please try again later.'
              : `Rewarded ad could not be completed (${showRes.result}).`,
      };
    }

    const adId = typeof showRes.adId === 'string' ? showRes.adId.trim() : '';
    if (!adId) {
      return {
        ok: false,
        rewarded: false,
        status: 'VERIFICATION_FAILED',
        message: 'Pi did not return an adId to verify this reward server-side.',
      };
    }

    // Verify and atomically claim against the server using PI_API_KEY (never trust client alone).
    const verification = await claimRewardedAdOnServer(adId, authTokens);
    if (verification.alreadyClaimed) {
      return {
        ok: false,
        rewarded: false,
        alreadyClaimed: true,
        status: 'REWARD_NOT_GRANTED',
        adId,
        ...(verification.mediator_ack_status
          ? { mediator_ack_status: verification.mediator_ack_status }
          : {}),
        message: 'This rewarded ad has already been claimed.',
      };
    }
    if (!verification.verified) {
      return {
        ok: false,
        rewarded: false,
        status: 'VERIFICATION_FAILED',
        adId,
        message: verification.error || 'Server could not verify rewarded ad status.',
      };
    }
    if (!verification.rewarded || verification.mediator_ack_status !== 'granted') {
      return {
        ok: false,
        rewarded: false,
        status: 'REWARD_NOT_GRANTED',
        adId,
        ...(verification.mediator_ack_status
          ? { mediator_ack_status: verification.mediator_ack_status }
          : {}),
        message: `Reward not granted (mediator_ack_status: ${
          verification.mediator_ack_status || 'unknown'
        }).`,
      };
    }

    return {
      ok: true,
      rewarded: true,
      status: 'REWARD_GRANTED',
      adId,
      mediator_ack_status: verification.mediator_ack_status,
      message: 'Rewarded ad verified by Pi Platform API (mediator_ack_status: granted).',
    };
  } catch (err) {
    return {
      ok: false,
      rewarded: false,
      status: 'ERROR',
      message: err instanceof Error ? err.message : 'Unexpected rewarded ad error.',
    };
  }
}

export async function fetchPiServerConfig(): Promise<{
  network: string;
  sandbox: boolean;
  serverKeyConfigured: boolean;
  a2uWalletConfigured?: boolean;
  validationKeyConfigured?: boolean;
  appStudioAuthConfigured?: boolean;
  appStudioValidationConfigured?: boolean;
  dataDirExplicit?: boolean;
  sdkVersion?: string;
  piApiBase?: string;
}> {
  try {
    const res = await fetch('/api/pi/config');
    if (!res.ok) {
      return {
        network: 'Pi Mainnet',
        sandbox: false,
        serverKeyConfigured: false,
        a2uWalletConfigured: false,
        validationKeyConfigured: false,
        appStudioValidationConfigured: false,
        dataDirExplicit: false,
      };
    }
    const cfg = await res.json();
    return {
      ...cfg,
      network: 'Pi Mainnet',
      sandbox: false,
    };
  } catch {
    return {
      network: 'Pi Mainnet',
      sandbox: false,
      serverKeyConfigured: false,
      a2uWalletConfigured: false,
      validationKeyConfigured: false,
      appStudioValidationConfigured: false,
      dataDirExplicit: false,
    };
  }
}

export async function verifyPiAccessToken(accessToken: string): Promise<{
  verified: boolean;
  user: { uid: string; username: string };
  chatToken?: string;
  sessionToken?: string;
}> {
  const res = await fetch('/api/pi/me', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessToken, sandbox: false }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    verified?: boolean;
    user?: { uid?: string; username?: string };
    chatToken?: string;
    sessionToken?: string;
    error?: string;
    code?: string;
  };
  if (!res.ok || !payload?.verified || !payload?.user?.uid) {
    const rawError =
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : '';
    if (res.status === 404 || /resource not found/i.test(rawError)) {
      throw new Error(
        rawError && rawError.length > 30
          ? rawError
          : `Pi App Studio could not match your Pi session (404: ${
              rawError || 'Resource not found.'
            }). Confirm this app URL is verified with /pi-app-validation.txt in Pi App Studio.`
      );
    }
    throw new Error(rawError || 'Could not verify Pi Network session with server.');
  }
  if (typeof payload.chatToken === 'string' && payload.chatToken.trim()) {
    latestPiAuthToken = payload.chatToken.trim();
  }
  latestPiSdkToken = accessToken;
  return payload as {
    verified: boolean;
    user: { uid: string; username: string };
    chatToken?: string;
    sessionToken?: string;
  };
}

function extractIncompletePaymentIds(incompletePayment: unknown): {
  paymentId: string;
  txid: string;
} {
  const paymentObj =
    incompletePayment && typeof incompletePayment === 'object'
      ? (incompletePayment as {
          identifier?: unknown;
          transaction?: { txid?: unknown } | null;
        })
      : null;
  const paymentId = typeof paymentObj?.identifier === 'string' ? paymentObj.identifier.trim() : '';
  const txid =
    typeof paymentObj?.transaction?.txid === 'string' ? paymentObj.transaction.txid.trim() : '';
  return { paymentId, txid };
}

async function handleIncompletePayment(
  incompletePayment: unknown,
  authTokens?: PiClientAuthTokens | null,
  options?: { allowUnauthenticated?: boolean }
): Promise<void> {
  const { paymentId, txid } = extractIncompletePaymentIds(incompletePayment);
  if (!paymentId) return;

  const hasToken =
    !options?.allowUnauthenticated &&
    Boolean(authTokens?.authToken || latestPiAuthToken || latestPiSdkToken);
  try {
    if (!hasToken && txid) {
      // Matches Pi SDK contract: onIncompletePayment fires before accessToken resolves.
      // Server verifies payment ownership against this app and on-chain txid using PI_API_KEY.
      await fetch('/api/payments/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId, txid }),
      });
      return;
    }

    await fetch('/api/pi/incomplete', {
      method: 'POST',
      headers: buildAuthHeaders(authTokens),
      body: JSON.stringify({
        paymentId,
        ...(txid ? { txid } : {}),
      }),
    });
  } catch {
    // Non-blocking recovery attempt
  }
}

async function cancelPendingPiPayment(
  paymentId: string,
  authTokens?: PiClientAuthTokens | null
): Promise<void> {
  if (!paymentId) return;
  try {
    await fetch('/api/pi/cancel', {
      method: 'POST',
      headers: buildAuthHeaders(authTokens),
      body: JSON.stringify({ paymentId }),
    });
  } catch {
    // Non-blocking cleanup attempt
  }
}

export type PiVerifiedUser = {
  uid: string;
  username: string;
};

export type PiLoginResult =
  | {
      success: true;
      accessToken: string;
      chatToken?: string;
      user: PiVerifiedUser;
      verifiedByServer: true;
    }
  | {
      success: false;
      error: string;
    };

/**
 * PiService centralizes Pi Network authentication, scope handling, server
 * token verification, and interrupted-payment recovery.
 */
export class PiService {
  private user: PiVerifiedUser | null = null;
  private queuedIncompletePayments: unknown[] = [];
  private postAuthFlushReady = false;

  getUser(): PiVerifiedUser | null {
    return this.user;
  }

  clearSession(): void {
    this.user = null;
    this.queuedIncompletePayments = [];
    this.postAuthFlushReady = false;
  }

  /**
   * Authenticates the Pioneer with requested scopes (defaults to ['username'])
   * and verifies the returned accessToken strictly on the backend.
   */
  async login(scopes: string[] = ['username']): Promise<PiLoginResult> {
    try {
      const requestedScopes =
        Array.isArray(scopes) && scopes.length > 0 ? [...new Set(scopes)] : ['username'];

      const initResult = await initPiSdkWithStatus(false);
      if (!initResult.ok || !window.Pi) {
        return {
          success: false,
          error:
            initResult.message ||
            'No Pi Browser host responded. Open this app URL inside Pi Browser to authenticate directly with Pi Mainnet.',
        };
      }

      this.queuedIncompletePayments = [];
      this.postAuthFlushReady = false;

      let authResult: PiAuthResult;
      let grantedPaymentsScope = false;
      const requestedPayments = requestedScopes.includes('payments');

      try {
        authResult = await window.Pi.authenticate(requestedScopes, this.onIncompletePaymentFound);
        grantedPaymentsScope = requestedPayments;
      } catch (firstErr) {
        const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr || '');
        // Do not retry if the user explicitly cancelled the consent modal.
        if (/user consent cancelled/i.test(firstMsg)) {
          return {
            success: false,
            error: firstMsg || 'Pi sign-in was cancelled.',
          };
        }
        if (requestedPayments && /invalid scopes|payments|unsupported/i.test(firstMsg)) {
          const fallbackScopes = requestedScopes.filter((scope) => scope !== 'payments');
          authResult = await window.Pi.authenticate(
            fallbackScopes.length > 0 ? fallbackScopes : ['username'],
            this.onIncompletePaymentFound
          );
        } else {
          return {
            success: false,
            error: firstMsg ? `Pi SDK sign-in failed: ${firstMsg}` : 'Pi SDK sign-in failed.',
          };
        }
      }

      // Keep only accessToken; ignore browser-returned uid and username completely.
      const accessToken =
        typeof authResult?.accessToken === 'string' ? authResult.accessToken.trim() : '';
      if (!accessToken) {
        return {
          success: false,
          error: 'Pi Network did not return a valid access token.',
        };
      }

      const verified = await verifyPiAccessToken(accessToken);
      const verifiedUser: PiVerifiedUser = {
        uid: verified.user.uid,
        username: verified.user.username,
      };

      this.user = verifiedUser;
      piWalletAuthenticated = true;
      piPaymentsScopeGranted = grantedPaymentsScope;
      cachedPiUsername = verifiedUser.username || '';
      latestPiSdkToken = accessToken;
      latestPiAuthToken = verified.chatToken || verified.sessionToken || accessToken;

      this.postAuthFlushReady = true;
      if (this.queuedIncompletePayments.length > 0) {
        const queued = this.queuedIncompletePayments;
        this.queuedIncompletePayments = [];
        const authTokens: PiClientAuthTokens = {
          authToken: verified.chatToken || accessToken,
          piToken: accessToken,
        };
        for (const incomplete of queued) {
          void handleIncompletePayment(incomplete, authTokens);
        }
      }

      return {
        success: true,
        accessToken,
        chatToken: verified.chatToken,
        user: verifiedUser,
        verifiedByServer: true,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Pi authentication failed.',
      };
    }
  }

  /**
   * Required callback for Pi SDK.
   * Completes interrupted payments with an on-chain txid immediately via the
   * backend, and queues payments without a txid for authenticated recovery.
   */
  onIncompletePaymentFound = (incompletePayment: PiPaymentDTO | unknown): void => {
    if (this.postAuthFlushReady) {
      void handleIncompletePayment(incompletePayment);
      return;
    }
    const { paymentId, txid } = extractIncompletePaymentIds(incompletePayment);
    if (paymentId && txid) {
      void handleIncompletePayment(incompletePayment, null, { allowUnauthenticated: true });
    } else {
      this.queuedIncompletePayments.push(incompletePayment);
    }
  };

  getNativeFeatures(): Promise<string[]> {
    return getPiNativeFeatures();
  }

  share(title: string, message: string): Promise<'pi_share' | 'web_share' | 'clipboard'> {
    return shareWithPiNetwork(title, message);
  }

  openUrlInSystemBrowser(url: string): Promise<OpenSystemBrowserResult> {
    return openUrlInSystemBrowser(url);
  }

  isAdReady(adType: PiAdType): Promise<PiIsAdReadyResponse> {
    return isPiAdReady(adType);
  }

  requestAd(adType: PiAdType): Promise<PiRequestAdResponse> {
    return requestPiAd(adType);
  }

  showAd(adType: PiAdType): Promise<PiShowAdResponse> {
    return showPiAd(adType);
  }

  verifyRewardedAd(
    adId: string,
    authTokens?: PiClientAuthTokens | null
  ): Promise<PiAdVerificationResult> {
    return verifyRewardedAdOnServer(adId, authTokens);
  }

  isAdNetworkSupported(forceRefresh = false): Promise<PiAdNetworkSupportResult> {
    return checkPiAdNetworkSupport(forceRefresh);
  }

  showInterstitialAdFlow(): Promise<PiInterstitialAdFlowResult> {
    return showInterstitialAdWithChecks();
  }

  showRewardedAdFlow(authTokens?: PiClientAuthTokens | null): Promise<PiRewardedAdFlowResult> {
    return showRewardedAdAndVerify(authTokens);
  }
}

export const piService = new PiService();

export async function authenticateWithPi(
  scopes: string[] = ['username', 'payments']
): Promise<{
  accessToken: string;
  chatToken?: string;
  user: PiVerifiedUser;
  verifiedByServer: boolean;
}> {
  const result = await piService.login(scopes);
  if (!result.success) {
    throw new Error(result.error);
  }
  return {
    accessToken: result.accessToken,
    chatToken: result.chatToken,
    user: result.user,
    verifiedByServer: result.verifiedByServer,
  };
}

export type PiCheckoutStage =
  | 'authenticating'
  | 'creating_payment'
  | 'server_approval'
  | 'awaiting_wallet'
  | 'server_completion'
  | 'confirmed';

export interface SettlementResult {
  mode: 'mainnet' | 'sandbox';
  paymentId: string;
  txid: string;
  buyerPiUsername?: string;
  userUid?: string;
}

export type PiA2uDirection = 'producer_release' | 'buyer_refund' | 'distributor_fee';

export type PiA2uTrancheKey =
  | 'dispatch_milestone'
  | 'producer_final'
  | 'distributor_fee'
  | 'buyer_refund'
  | 'partial_refund'
  | 'partial_producer_release';

export interface PiA2uSettlementResponse {
  settled: boolean;
  payout: {
    paymentId: string;
    txid: string;
    direction: PiA2uDirection;
    trancheKey?: PiA2uTrancheKey;
    recipientUid: string;
    amountPi: number;
    status: 'completed';
    settledAtMs: number;
  };
  order?: unknown;
  listing?: unknown;
}

export async function verifyOrderEscrowFunding(params: {
  orderId: string;
  paymentId: string;
  txid: string;
  amountPi: number;
  authTokens?: PiClientAuthTokens | null;
}): Promise<{
  verified: boolean;
  network: 'mainnet' | 'sandbox';
  userUid?: string;
}> {
  const res = await fetch('/api/pi/verify-order-funding', {
    method: 'POST',
    headers: buildAuthHeaders(params.authTokens),
    body: JSON.stringify({
      orderId: params.orderId,
      paymentId: params.paymentId,
      txid: params.txid,
      amountPi: Number(params.amountPi.toFixed(4)),
    }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.verified) {
    throw new Error(
      payload?.error || 'Server could not verify Pi escrow payment completion.'
    );
  }
  return payload as { verified: boolean; network: 'mainnet' | 'sandbox'; userUid?: string };
}

export async function executePiA2uSettlement(params: {
  orderId: string;
  orderNumber: string;
  sourcePaymentId: string;
  direction: PiA2uDirection;
  trancheKey?: PiA2uTrancheKey;
  amountPi: number;
  recipientUid?: string;
  memo?: string;
  bearerToken: string;
  piToken?: string;
}): Promise<PiA2uSettlementResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.bearerToken}`,
  };
  if (params.piToken) {
    headers['X-Pi-Token'] = params.piToken;
  }

  const res = await fetch('/api/pi/a2u/settle', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      sourcePaymentId: params.sourcePaymentId,
      direction: params.direction,
      ...(params.trancheKey ? { trancheKey: params.trancheKey } : {}),
      amountPi: Number(params.amountPi.toFixed(4)),
      ...(params.recipientUid ? { recipientUid: params.recipientUid } : {}),
      ...(params.memo ? { memo: params.memo } : {}),
    }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.settled || !payload?.payout) {
    throw new Error(
      payload?.error || 'Unable to execute Pi App-to-User payout settlement.'
    );
  }
  return payload as PiA2uSettlementResponse;
}

export async function settleOrderWithPi(params: {
  orderId: string;
  orderNumber: string;
  amountPi: number;
  memo: string;
  metadata: Record<string, unknown>;
  serverKeyConfigured: boolean;
  sandbox?: boolean;
  authTokens?: PiClientAuthTokens | null;
  onStageChange?: (stage: PiCheckoutStage, detail?: string) => void;
}): Promise<SettlementResult> {
  const {
    orderId,
    amountPi,
    memo,
    metadata,
    serverKeyConfigured,
    sandbox,
    authTokens,
    onStageChange,
  } = params;

  const networkName = 'Pi Mainnet';
  const initResult = await initPiSdkWithStatus();
  if (!initResult.ok || !window.Pi) {
    throw new Error(
      initResult.message ||
        'Direct Pi payment requires Pi Browser on Pi Mainnet. Open this URL inside Pi Browser to fund escrow.'
    );
  }
  if (!serverKeyConfigured) {
    throw new Error(
      'Server PI_API_KEY is not configured yet. Add your Pi Mainnet App PI_API_KEY in Secrets for live Pi settlement.'
    );
  }

  let effectiveAuthTokens = authTokens;
  if (!piWalletAuthenticated || !piPaymentsScopeGranted || !latestPiAuthToken) {
    onStageChange?.('authenticating', `Authorizing ${networkName} Wallet payment scope...`);
    const freshAuth = await authenticateWithPi();
    if (!piPaymentsScopeGranted) {
      throw new Error(
        `The Pi "payments" scope is required to create a ${networkName} payment. Please approve payment permissions in Pi Browser.`
      );
    }
    effectiveAuthTokens = effectiveAuthTokens
      ? { ...effectiveAuthTokens, piToken: freshAuth.accessToken }
      : {
          authToken: freshAuth.accessToken,
          piToken: freshAuth.accessToken,
        };
  }

  onStageChange?.('creating_payment', `Opening ${networkName} payment dialog...`);

  return new Promise<SettlementResult>((resolve, reject) => {
    let resolvedPaymentId = '';
    let settled = false;

    const failOnce = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const isFirebaseJwt = (token: string | undefined): boolean =>
      Boolean(token && token.startsWith('eyJ') && token.split('.').length === 3);

    const buildSettlementHeaders = (): Record<string, string> => {
      const base = buildAuthHeaders(effectiveAuthTokens);
      const existingBearer = base.Authorization?.replace(/^Bearer\s+/i, '').trim();
      if (latestPiSdkToken && !isFirebaseJwt(existingBearer)) {
        return {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${latestPiSdkToken}`,
          'X-Pi-Token': latestPiSdkToken,
        };
      }
      return base;
    };

    const fetchWithTimeout = async (
      url: string,
      init: RequestInit,
      actionLabel: string,
      timeoutMs = 8000
    ): Promise<Response> => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(url, { ...init, signal: controller.signal });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw new Error(
            `Payment ${actionLabel} request timed out before the server responded. Please retry.`
          );
        }
        throw err;
      } finally {
        window.clearTimeout(timer);
      }
    };

    const callApproveEndpoint = async (
      paymentId: string,
      headers: Record<string, string>
    ): Promise<{ res: Response; body: { approved?: boolean; error?: string; step?: string; upstreamStatus?: number } }> => {
      const res = await fetchWithTimeout(
        '/api/payments/approve',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            paymentId,
            expectedOrderId: orderId,
            expectedAmountPi: Number(amountPi.toFixed(4)),
          }),
        },
        'approval'
      );
      const body = (await res.json().catch(() => ({}))) as {
        approved?: boolean;
        error?: string;
        step?: string;
        upstreamStatus?: number;
      };
      return { res, body };
    };

    window.Pi!.createPayment(
      {
        amount: Number(amountPi.toFixed(4)),
        memo,
        metadata,
      },
      {
        onReadyForServerApproval: async (paymentId: string) => {
          resolvedPaymentId = paymentId;
          onStageChange?.('server_approval', `Approving ${networkName} payment ${paymentId}...`);
          try {
            const initialHeaders = buildSettlementHeaders();
            let attempt = await callApproveEndpoint(paymentId, initialHeaders);

            // Recover from stale chatToken/JWT across server restarts by retrying once with the raw Pi accessToken
            if (attempt.res.status === 401 && latestPiSdkToken) {
              const rawHeaders = {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${latestPiSdkToken}`,
                'X-Pi-Token': latestPiSdkToken,
              };
              if (initialHeaders.Authorization !== rawHeaders.Authorization) {
                onStageChange?.(
                  'server_approval',
                  `Retrying ${networkName} payment approval ${paymentId}...`
                );
                attempt = await callApproveEndpoint(paymentId, rawHeaders);
              }
            } else if (attempt.res.status === 429 || attempt.res.status === 502 || attempt.res.status === 503) {
              onStageChange?.(
                'server_approval',
                `Retrying ${networkName} payment approval ${paymentId}...`
              );
              await new Promise((r) => window.setTimeout(r, 400));
              attempt = await callApproveEndpoint(paymentId, initialHeaders);
            }

            if (!attempt.res.ok || attempt.body?.approved !== true) {
              const detailParts: string[] = [];
              if (attempt.body?.step) detailParts.push(attempt.body.step);
              if (attempt.body?.upstreamStatus) detailParts.push(`Pi HTTP ${attempt.body.upstreamStatus}`);
              const suffix = detailParts.length > 0 ? ` (${detailParts.join(', ')})` : '';
              const msg = `${attempt.body?.error || 'Pi server approval failed.'}${suffix}`;
              console.error('[pi-sdk] Server approval failed', {
                status: attempt.res.status,
                step: attempt.body?.step,
                upstreamStatus: attempt.body?.upstreamStatus,
                error: attempt.body?.error,
              });
              failOnce(new Error(msg));
              return;
            }
            onStageChange?.('awaiting_wallet', `Sign transaction in ${networkName} Wallet to lock escrow...`);
          } catch (err) {
            console.error('[pi-sdk] Approval request error', err);
            failOnce(err instanceof Error ? err : new Error('Failed to reach approval server.'));
          }
        },
        onReadyForServerCompletion: async (paymentId: string, txid: string) => {
          onStageChange?.('server_completion', `Verifying blockchain tx ${txid}...`);
          try {
            const callComplete = async (headers: Record<string, string>) => {
              const res = await fetchWithTimeout(
                '/api/payments/complete',
                {
                  method: 'POST',
                  headers,
                  body: JSON.stringify({ paymentId, txid }),
                },
                'completion'
              );
              const payload = (await res.json().catch(() => ({}))) as {
                completed?: boolean;
                error?: string;
                step?: string;
                userUid?: string;
              };
              return { res, payload };
            };

            const initialHeaders = buildSettlementHeaders();
            let attempt = await callComplete(initialHeaders);
            if (attempt.res.status === 401 && latestPiSdkToken) {
              const rawHeaders = {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${latestPiSdkToken}`,
                'X-Pi-Token': latestPiSdkToken,
              };
              if (initialHeaders.Authorization !== rawHeaders.Authorization) {
                attempt = await callComplete(rawHeaders);
              }
            } else if (attempt.res.status === 429 || attempt.res.status === 502 || attempt.res.status === 503) {
              await new Promise((r) => window.setTimeout(r, 400));
              attempt = await callComplete(initialHeaders);
            }

            if (!attempt.res.ok || attempt.payload?.completed !== true) {
              console.error('[pi-sdk] Server completion failed', {
                status: attempt.res.status,
                step: attempt.payload?.step,
                error: attempt.payload?.error,
              });
              failOnce(new Error(attempt.payload?.error || 'Pi server completion failed.'));
              return;
            }
            if (!settled) {
              settled = true;
              onStageChange?.('confirmed', `${networkName} transaction confirmed (${txid}).`);
              resolve({
                mode: 'mainnet',
                paymentId,
                txid,
                buyerPiUsername: cachedPiUsername || undefined,
                userUid:
                  typeof attempt.payload?.userUid === 'string' && attempt.payload.userUid.trim()
                    ? attempt.payload.userUid.trim()
                    : undefined,
              });
            }
          } catch (err) {
            console.error('[pi-sdk] Completion request error', err);
            failOnce(err instanceof Error ? err : new Error('Failed to reach completion server.'));
          }
        },
        onCancel: (paymentId: string) => {
          const targetId = paymentId || resolvedPaymentId;
          void cancelPendingPiPayment(targetId, effectiveAuthTokens);
          failOnce(
            new Error(`Pi payment ${targetId} was cancelled before locking escrow.`)
          );
        },
        onError: (error: Error, payment?: unknown) => {
          if (payment && typeof payment === 'object') {
            void handleIncompletePayment(payment, effectiveAuthTokens);
          } else if (resolvedPaymentId) {
            void handleIncompletePayment({ identifier: resolvedPaymentId }, effectiveAuthTokens);
          }
          failOnce(error);
        },
      }
    );
  });
}

export const settleOrderWithPiMainnet = settleOrderWithPi;

