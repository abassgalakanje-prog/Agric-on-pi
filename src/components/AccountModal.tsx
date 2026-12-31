import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { Check, CheckCircle2, Copy, LogOut, QrCode, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  MediaAttachment,
  PartnerType,
  PiUserSession,
  Producer,
  REGISTRATION_ROLES,
  RegistrationRole,
  UserProfile,
} from '../types';
import {
  isValidPostalOrDigitalCode,
  normalizeGhanaPostGps,
  normalizeWhat3Words,
} from '../lib/locators';
import { LEGAL_PAGE_TABS, LegalComplianceTab } from '../lib/legalContent';
import {
  ensurePiSdkLoaded,
  getPiBrowserOpenUrl,
  initPiSdkWithStatus,
  isInsidePiEnvironment,
  isPiBrowserAvailable,
} from '../lib/piSdk';
import { ParsedQrLocator } from '../lib/qrPayload';
import { LocatorInputs } from './LocatorInputs';
import { MediaUploader } from './MediaUploader';
import { QrScannerModal } from './QrScannerModal';

interface AccountModalProps {
  open: boolean;
  initialRole: RegistrationRole;
  onClose: () => void;
  user: User | null;
  profile: UserProfile | null;
  piSession: PiUserSession | null;
  partners?: Producer[];
  piSandboxMode?: boolean;
  isAdmin?: boolean;
  getAuthTokens?: () => Promise<{ authToken: string; piToken?: string } | null>;
  onTogglePiSandbox?: (sandbox: boolean) => void;
  onOpenLegalPage?: (tab: LegalComplianceTab) => void;
  onPiSignIn: (role: RegistrationRole) => Promise<PiUserSession>;
  onGoogleSignIn: () => Promise<void>;
  onAdminSignIn?: () => Promise<void>;
  onOpenAdminQueue?: () => void;
  onSignOut: () => Promise<void>;
  onSaveProfile: (data: Omit<UserProfile, 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
  onRegisterPartnerDirectory: (data: {
    businessName: string;
    partnerType: PartnerType;
    region: string;
    specialty: string;
    capacityTonsPerMonth: number;
    deliveryRadiusKm: number;
    deliveryFeePerKgPi?: number;
    coldChainAvailable: boolean;
    piUid?: string;
    ghanaPostGps?: string;
    plusCode?: string;
    what3words?: string;
    landmark?: string;
    latitude?: number;
    longitude?: number;
    businessRegNumber?: string;
    kycDocs?: MediaAttachment[];
  }) => Promise<void>;
}

function normalizeRole(role?: string | null, fallback: RegistrationRole = 'farmer'): RegistrationRole {
  if (role === 'farmer' || role === 'trader' || role === 'distributor' || role === 'consumer') {
    return role;
  }
  if (role === 'buyer') return 'trader';
  return fallback;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  initialRole,
  onClose,
  user,
  profile,
  piSession,
  partners = [],
  isAdmin = false,
  getAuthTokens,
  onOpenLegalPage,
  onPiSignIn,
  onGoogleSignIn,
  onAdminSignIn,
  onOpenAdminQueue,
  onSignOut,
  onSaveProfile,
  onDeleteAccount,
  onRegisterPartnerDirectory,
}) => {
  const [role, setRole] = useState<RegistrationRole>(initialRole);
  const [displayName, setDisplayName] = useState('');
  const [organization, setOrganization] = useState('');
  const [region, setRegion] = useState('');
  const [piUsername, setPiUsername] = useState('');
  const [piWalletAddress, setPiWalletAddress] = useState('');
  const [phone, setPhone] = useState('');

  // GhanaPostGPS & Accepted Locators
  const [ghanaPostGps, setGhanaPostGps] = useState('');
  const [plusCode, setPlusCode] = useState('');
  const [what3words, setWhat3words] = useState('');
  const [landmark, setLandmark] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');

  // Public Locator Directory & KYC Verification fields
  const [publishDirectory, setPublishDirectory] = useState(true);
  const [specialty, setSpecialty] = useState('');
  const [capacityTons, setCapacityTons] = useState('45');
  const [deliveryRadiusKm, setDeliveryRadiusKm] = useState('120');
  const [deliveryFeePerKgPi, setDeliveryFeePerKgPi] = useState('');
  const [coldChain, setColdChain] = useState(false);
  const [businessRegNumber, setBusinessRegNumber] = useState('');
  const [kycDocs, setKycDocs] = useState<MediaAttachment[]>([]);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [deletePanelOpen, setDeletePanelOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const currentUid = user?.uid || piSession?.uid || '';
  const myPartnerRecord = currentUid
    ? partners.find((p) => p.ownerId === currentUid) || null
    : null;

  useEffect(() => {
    if (open) {
      const resolvedRole = initialRole || normalizeRole(profile?.role || piSession?.role, 'farmer');
      setRole(resolvedRole);
      setDisplayName(
        profile?.displayName ||
          user?.displayName ||
          (piSession ? `@${piSession.username}` : '')
      );
      setOrganization(profile?.organization || myPartnerRecord?.businessName || '');
      setRegion(profile?.region || myPartnerRecord?.region || '');
      setPiUsername(profile?.piUsername || piSession?.username || '');
      setPiWalletAddress(profile?.piWalletAddress || '');
      setPhone(profile?.phone || '');
      setGhanaPostGps(profile?.ghanaPostGps || myPartnerRecord?.ghanaPostGps || '');
      setPlusCode(profile?.plusCode || myPartnerRecord?.plusCode || '');
      setWhat3words(profile?.what3words || myPartnerRecord?.what3words || '');
      setLandmark(profile?.landmark || myPartnerRecord?.landmark || '');
      setLatitude(
        typeof profile?.latitude === 'number'
          ? String(profile.latitude)
          : typeof myPartnerRecord?.latitude === 'number'
          ? String(myPartnerRecord.latitude)
          : ''
      );
      setLongitude(
        typeof profile?.longitude === 'number'
          ? String(profile.longitude)
          : typeof myPartnerRecord?.longitude === 'number'
          ? String(myPartnerRecord.longitude)
          : ''
      );
      setPublishDirectory(resolvedRole !== 'consumer');
      setSpecialty(myPartnerRecord?.specialty || '');
      setCapacityTons(
        myPartnerRecord?.capacityTonsPerMonth ? String(myPartnerRecord.capacityTonsPerMonth) : '45'
      );
      setDeliveryRadiusKm(
        myPartnerRecord?.deliveryRadiusKm ? String(myPartnerRecord.deliveryRadiusKm) : '120'
      );
      setDeliveryFeePerKgPi(
        typeof myPartnerRecord?.deliveryFeePerKgPi === 'number'
          ? String(myPartnerRecord.deliveryFeePerKgPi)
          : ''
      );
      setColdChain(Boolean(myPartnerRecord?.coldChainAvailable));
      setBusinessRegNumber(myPartnerRecord?.businessRegNumber || '');
      setKycDocs(myPartnerRecord?.kycDocs || []);
      setErrorMsg(null);
      setFeedback(null);
      setDeletePanelOpen(false);
      setDeleteConfirmText('');
      setDeleteError(null);
    }
  }, [open, initialRole, profile, user, piSession, myPartnerRecord?.id]);

  const [piBrowserActive, setPiBrowserActive] = useState<boolean>(() => isPiBrowserAvailable());
  const [retryingPiSdk, setRetryingPiSdk] = useState<boolean>(false);
  const [copiedPiUrl, setCopiedPiUrl] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPiBrowserActive(isPiBrowserAvailable());
    if (isInsidePiEnvironment()) {
      void initPiSdkWithStatus(false).then((res) => {
        if (!cancelled) {
          setPiBrowserActive(res.ok || isPiBrowserAvailable());
        }
      });
    } else {
      void ensurePiSdkLoaded(2500);
    }
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const isAuthenticated = Boolean(user || piSession);
  const activeRoleMeta =
    REGISTRATION_ROLES.find((r) => r.id === role) || REGISTRATION_ROLES[0];
  const insidePiWebView = isInsidePiEnvironment();

  const handleRetryPiSdk = async () => {
    setErrorMsg(null);
    setFeedback(null);
    setRetryingPiSdk(true);
    try {
      const result = await initPiSdkWithStatus(true);
      const ready = result.ok && isPiBrowserAvailable();
      setPiBrowserActive(ready);
      if (ready) {
        setFeedback('Pi SDK is ready. Tap Continue with Pi to sign in.');
      } else {
        setErrorMsg(
          result.message ||
            'Pi SDK is still unavailable. Open the copied URL inside Pi Browser.'
        );
      }
    } finally {
      setRetryingPiSdk(false);
    }
  };

  const handleCopyPiUrl = async () => {
    const targetUrl = getPiBrowserOpenUrl(false);
    if (!targetUrl) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedPiUrl(true);
      setFeedback('Copied Mainnet URL for Pi Browser.');
      window.setTimeout(() => setCopiedPiUrl(false), 2000);
    } catch {
      setErrorMsg(`Copy this URL manually into Pi Browser: ${targetUrl}`);
    }
  };

  const applyScannedQrToRegistration = (result: ParsedQrLocator) => {
    setErrorMsg(null);
    if (result.ghanaPostGps) setGhanaPostGps(result.ghanaPostGps);
    if (result.plusCode) setPlusCode(result.plusCode);
    if (result.what3words) setWhat3words(result.what3words);
    if (result.landmark) setLandmark(result.landmark);
    if (typeof result.latitude === 'number') setLatitude(String(result.latitude));
    if (typeof result.longitude === 'number') setLongitude(String(result.longitude));
    if (result.region && !region.trim()) setRegion(result.region);
    if (result.businessName && !organization.trim()) {
      setOrganization(result.businessName);
    }
    if (result.matchedPartner?.specialty && !specialty.trim()) {
      setSpecialty(result.matchedPartner.specialty);
    }
    setFeedback(`Scanned QR applied (${result.summary}).`);
  };

  const handlePiLoginClick = async () => {
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      const session = await onPiSignIn(role);
      setPiUsername(session.username);
      if (!displayName.trim()) {
        setDisplayName(`@${session.username}`);
      }
      setPiBrowserActive(isPiBrowserAvailable());
      setFeedback(
        session.verifiedByServer
          ? `Authenticated and verified @${session.username} on Pi Mainnet.`
          : `Authenticated @${session.username} via Pi Browser SDK.`
      );
    } catch (err) {
      setPiBrowserActive(isPiBrowserAvailable());
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to authenticate with Pi Network.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLoginClick = async () => {
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onGoogleSignIn();
      setFeedback('Google account connected. Complete your role registration & locator details below.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminLoginClick = async () => {
    if (!onAdminSignIn) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onAdminSignIn();
      setFeedback('Administrator session verified.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Administrator sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);

    const cleanName = displayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
    const cleanOrg = organization.trim().slice(0, BLUEPRINT_LIMITS.ORG_MAX);
    const cleanRegion = region.trim().slice(0, BLUEPRINT_LIMITS.REGION_MAX);
    const normalizedGp = normalizeGhanaPostGps(ghanaPostGps).slice(0, BLUEPRINT_LIMITS.GHANA_POST_MAX);

    if (!cleanName || !cleanOrg || !cleanRegion) {
      setErrorMsg(`Please enter your contact name, ${activeRoleMeta.orgLabel.toLowerCase()}, and region.`);
      return;
    }

    if (normalizedGp && !isValidPostalOrDigitalCode(normalizedGp)) {
      setErrorMsg('Enter a valid Postal, ZIP, or Digital Address (2–20 characters).');
      return;
    }

    const parsedLat = latitude.trim() ? Number(latitude) : undefined;
    const parsedLng = longitude.trim() ? Number(longitude) : undefined;
    if (
      (parsedLat !== undefined && (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)) ||
      (parsedLng !== undefined && (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180))
    ) {
      setErrorMsg('Latitude must be between -90 and 90, and longitude between -180 and 180.');
      return;
    }

    const cleanPlus = plusCode.trim().toUpperCase().slice(0, BLUEPRINT_LIMITS.PLUS_CODE_MAX);
    const cleanW3w = what3words.trim()
      ? normalizeWhat3Words(what3words).slice(0, BLUEPRINT_LIMITS.W3W_MAX)
      : '';
    const cleanLandmark = landmark.trim().slice(0, BLUEPRINT_LIMITS.LANDMARK_MAX);

    setBusy(true);
    try {
      await onSaveProfile({
        displayName: cleanName,
        role,
        organization: cleanOrg,
        region: cleanRegion,
        piUid: piSession?.uid || profile?.piUid || undefined,
        piUsername: piUsername.trim().slice(0, BLUEPRINT_LIMITS.PI_USERNAME_MAX),
        piWalletAddress: piWalletAddress.trim().slice(0, BLUEPRINT_LIMITS.PI_WALLET_MAX),
        phone: phone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX),
        ghanaPostGps: normalizedGp || undefined,
        plusCode: cleanPlus || undefined,
        what3words: cleanW3w || undefined,
        landmark: cleanLandmark || undefined,
        latitude: parsedLat,
        longitude: parsedLng,
      });

      if (publishDirectory && role !== 'consumer' && (user || piSession)) {
        const partnerType: PartnerType =
          role === 'trader' ? 'buyer' : role;
        const cleanReg = businessRegNumber
          .trim()
          .slice(0, BLUEPRINT_LIMITS.BUSINESS_REG_MAX);
        const parsedFeeRate =
          role === 'distributor' && deliveryFeePerKgPi.trim() !== ''
            ? Math.max(0, Math.min(1000, Math.round(Number(deliveryFeePerKgPi) * 100) / 100))
            : undefined;
        await onRegisterPartnerDirectory({
          businessName: cleanOrg,
          partnerType,
          region: cleanRegion,
          specialty: (
            specialty.trim() ||
            (role === 'distributor'
              ? 'Regional Agricultural Logistics & Haulage'
              : role === 'trader'
              ? 'Bulk Commodity Procurement & Wholesale Trade'
              : 'Direct Farm Produce & Grain Supply')
          ).slice(0, BLUEPRINT_LIMITS.SPECIALTY_MAX),
          capacityTonsPerMonth: Math.max(1, Math.min(100000, Number(capacityTons) || 25)),
          deliveryRadiusKm: Math.max(5, Math.min(5000, Number(deliveryRadiusKm) || 80)),
          ...(typeof parsedFeeRate === 'number' && Number.isFinite(parsedFeeRate)
            ? { deliveryFeePerKgPi: parsedFeeRate }
            : {}),
          coldChainAvailable: coldChain,
          ...(piSession?.uid || profile?.piUid
            ? { piUid: piSession?.uid || profile?.piUid }
            : {}),
          ghanaPostGps: normalizedGp || undefined,
          plusCode: cleanPlus || undefined,
          what3words: cleanW3w || undefined,
          landmark: cleanLandmark || undefined,
          latitude: parsedLat,
          longitude: parsedLng,
          businessRegNumber: cleanReg || undefined,
          kycDocs: kycDocs.slice(0, BLUEPRINT_LIMITS.KYC_DOCS_MAX),
        });
      }

      setFeedback(`${activeRoleMeta.shortLabel} registration and locator details saved.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save registration.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18221D]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="bg-white border border-[#E2E5DF] rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E5DF]">
          <div>
            <h2 id="account-modal-title" className="text-lg font-bold text-[#18221D]">
              {isAuthenticated
                ? `${activeRoleMeta.shortLabel} Account & Locator Profile`
                : `Register as ${activeRoleMeta.shortLabel}`}
            </h2>
            <p className="text-xs text-[#4A5A52] mt-0.5">
              {activeRoleMeta.summary}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* 4-Role Selector Tabs */}
          <div>
            <span className="block text-xs font-medium text-[#3F4E46] mb-2">
              Select Account Role
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#F1F2EE] rounded-lg">
              {REGISTRATION_ROLES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setRole(item.id);
                    setPublishDirectory(item.id !== 'consumer');
                  }}
                  className={`py-2 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    role === item.id
                      ? 'bg-white text-[#18221D] shadow-sm'
                      : 'text-[#4A5A52] hover:text-[#18221D]'
                  }`}
                >
                  {item.shortLabel}
                </button>
              ))}
            </div>
          </div>

          {!isAuthenticated ? (
            <div className="space-y-4">
              <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#18221D]">
                    Pi Network Mainnet Login
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-[#4A5A52]">
                      {piBrowserActive ? 'Pi SDK Ready' : 'Standard Browser'}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[#4A5A52] leading-relaxed">
                  {piBrowserActive
                    ? `Sign in directly with your Pi Mainnet account to register as a ${activeRoleMeta.shortLabel} and trade without popups.`
                    : `Pi Browser is required for live Pi Mainnet login. Retry loading the SDK below, copy the app link for Pi Browser, or sign in with Google.`}
                </p>
                {!piBrowserActive && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || retryingPiSdk}
                      onClick={() => void handleRetryPiSdk()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${retryingPiSdk ? 'animate-spin' : ''}`} />
                      <span>{retryingPiSdk ? 'Checking SDK...' : 'Retry Pi SDK'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCopyPiUrl()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] disabled:opacity-50"
                    >
                      {copiedPiUrl ? (
                        <Check className="w-3.5 h-3.5 text-[#15803D]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedPiUrl
                          ? 'Copied URL'
                          : 'Copy Mainnet URL for Pi Browser'}
                      </span>
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  disabled={busy || retryingPiSdk}
                  onClick={handlePiLoginClick}
                  className="w-full py-2.5 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#2D6A4F] transition-colors disabled:opacity-50"
                >
                  {busy
                    ? 'Connecting to Pi Network...'
                    : `Continue with Pi (Mainnet) as ${activeRoleMeta.shortLabel}`}
                </button>
              </div>

              {!insidePiWebView ? (
                <>
                  <div className="flex items-center gap-3 text-xs text-[#6B7280]">
                    <div className="h-px flex-1 bg-[#E2E5DF]" />
                    <span>or sync with cloud account</span>
                    <div className="h-px flex-1 bg-[#E2E5DF]" />
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleLoginClick}
                    className="w-full py-2.5 px-4 bg-white border border-[#D4D8D0] text-[#18221D] text-sm font-medium rounded-lg hover:border-[#1B4332] transition-colors disabled:opacity-50"
                  >
                    {busy
                      ? 'Connecting...'
                      : `Register as ${activeRoleMeta.shortLabel} with Google`}
                  </button>

                  {onAdminSignIn && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E5DF]">
                      <span className="text-xs text-[#4A5A52]">
                        Platform compliance or arbitration officer?
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleAdminLoginClick}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] text-xs font-semibold rounded-lg hover:bg-[#FDE68A] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-[#B45309]" />
                        <span>Administrator Sign In</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-[#4A5A52] bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg px-3 py-2">
                  Pi Browser WebView detected — sign in with one tap using Continue with Pi above (browser OAuth popups are disabled in Pi WebView).
                </p>
              )}

              {errorMsg && (
                <div className="space-y-2 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2.5">
                  <p>{errorMsg}</p>
                  {/resource not found|404/i.test(errorMsg) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePiLoginClick()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-white border border-[#FECACA] text-[#991B1B] rounded-md hover:bg-[#FEE2E2]"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Retry Pi Sign-In</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const mainnetUrl = getPiBrowserOpenUrl(false);
                          if (!mainnetUrl) return;
                          void navigator.clipboard
                            .writeText(mainnetUrl)
                            .then(() => {
                              setCopiedPiUrl(true);
                              setFeedback('Copied Mainnet URL. Open it inside Pi Browser to test.');
                              window.setTimeout(() => setCopiedPiUrl(false), 2000);
                            })
                            .catch(() => {
                              setFeedback(`Copy this URL manually into Pi Browser: ${mainnetUrl}`);
                            });
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-white border border-[#FECACA] text-[#991B1B] rounded-md hover:bg-[#FEE2E2]"
                      >
                        {copiedPiUrl ? <Check className="w-3 h-3 text-[#15803D]" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedPiUrl ? 'Copied Mainnet URL' : 'Copy Mainnet URL for Pi Browser'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
              {feedback && (
                <p className="flex items-center gap-2 text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{feedback}</span>
                </p>
              )}

              <p className="text-[11px] text-[#4A5A52] leading-relaxed pt-1">
                By signing in or registering, you agree to the{' '}
                {LEGAL_PAGE_TABS.map((item, idx) => (
                  <React.Fragment key={item.id}>
                    {idx > 0 && idx < LEGAL_PAGE_TABS.length - 1 ? ', ' : idx === LEGAL_PAGE_TABS.length - 1 ? ', and ' : ''}
                    <a
                      href={item.route}
                      onClick={(e) => {
                        if (
                          onOpenLegalPage &&
                          !e.metaKey &&
                          !e.ctrlKey &&
                          !e.shiftKey &&
                          !e.altKey
                        ) {
                          e.preventDefault();
                          onOpenLegalPage(item.id);
                          onClose();
                        }
                      }}
                      className="font-medium text-[#1B4332] underline"
                    >
                      {item.label}
                    </a>
                  </React.Fragment>
                ))}
                .
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg px-4 py-3 text-xs">
                <div className="space-y-0.5">
                  {piSession && (
                    <div className="flex flex-wrap items-center gap-1.5 font-medium text-[#18221D]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#1B4332]" />
                      <span>Pi Network: @{piSession.username}</span>
                      <span className="font-mono text-[11px] text-[#4A5A52]">
                        · UID {piSession.uid}
                      </span>
                    </div>
                  )}
                  {user && (
                    <div className="text-[#4A5A52]">
                      Cloud Sync: <span className="font-medium text-[#18221D]">{user.email}</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setQrModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-md hover:border-[#1B4332] whitespace-nowrap shrink-0"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#1B4332]" />
                    <span>Scan Address / Partner QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onSignOut();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 text-[#4A5A52] hover:text-[#B91C1C] font-medium whitespace-nowrap shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>

              {isAdmin && onOpenAdminQueue ? (
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg text-xs">
                  <span className="inline-flex items-center gap-2 font-medium text-[#92400E]">
                    <ShieldCheck className="w-4 h-4 text-[#B45309] shrink-0" />
                    <span>Verified Administrator Access Active</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenAdminQueue();
                      onClose();
                    }}
                    className="px-3 py-1.5 font-semibold bg-[#1B4332] text-white rounded-md hover:bg-[#2D6A4F] whitespace-nowrap shrink-0"
                  >
                    Open Verification Queue
                  </button>
                </div>
              ) : (
                !insidePiWebView &&
                onAdminSignIn && (
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg text-xs">
                    <span className="text-[#4A5A52]">
                      {!user && piSession
                        ? 'Signed in with Pi Network. Switch or connect an authorized administrator Google account:'
                        : 'Compliance officer? Switch to an authorized administrator account:'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {!user && piSession && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleGoogleLoginClick}
                          className="px-3 py-1.5 font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-md hover:border-[#1B4332] whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          Link Google
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleAdminLoginClick}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] rounded-md hover:bg-[#FDE68A] whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-[#B45309]" />
                        <span>Administrator Sign In</span>
                      </button>
                    </div>
                  </div>
                )
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                    Contact Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Elena Rostova / Kwame Mensah"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                    {activeRoleMeta.orgLabel}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.ORG_MAX}
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder={activeRoleMeta.orgPlaceholder}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                    Region / Country
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.REGION_MAX}
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="e.g. Iowa, USA / Ashanti, Ghana"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                    Dispatch / Contact Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 / +44 / +233 ..."
                    className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
              </div>

              <LocatorInputs
                ghanaPostGps={ghanaPostGps}
                plusCode={plusCode}
                what3words={what3words}
                landmark={landmark}
                latitude={latitude}
                longitude={longitude}
                partners={partners}
                onQrApplied={applyScannedQrToRegistration}
                onChange={(next) => {
                  if (next.ghanaPostGps !== undefined) setGhanaPostGps(next.ghanaPostGps);
                  if (next.plusCode !== undefined) setPlusCode(next.plusCode);
                  if (next.what3words !== undefined) setWhat3words(next.what3words);
                  if (next.landmark !== undefined) setLandmark(next.landmark);
                  if (next.latitude !== undefined) setLatitude(next.latitude);
                  if (next.longitude !== undefined) setLongitude(next.longitude);
                  if (next.detectedRegion && !region.trim()) {
                    setRegion(next.detectedRegion);
                  }
                }}
              />

              <div className="pt-2 border-t border-[#E2E5DF]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <span className="text-xs font-semibold text-[#18221D] block">
                      Pi Mainnet Settlement Identity
                    </span>
                    <span className="font-mono text-[11px] text-[#4A5A52]">
                      Linked A2U Payout UID:{' '}
                      {piSession?.uid || profile?.piUid || 'Not linked (connect Pi to receive A2U payouts)'}
                    </span>
                  </div>
                  {!piSession && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handlePiLoginClick}
                      className="text-xs font-medium text-[#1B4332] hover:underline whitespace-nowrap shrink-0"
                    >
                      {piBrowserActive ? 'Authenticate with Pi (Mainnet)' : 'Check Pi SDK'}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                      Pi Username
                    </label>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.PI_USERNAME_MAX}
                      value={piUsername}
                      onChange={(e) => setPiUsername(e.target.value)}
                      placeholder="@pioneer_handle"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                      Pi Wallet Public Address
                    </label>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.PI_WALLET_MAX}
                      value={piWalletAddress}
                      onChange={(e) => setPiWalletAddress(e.target.value)}
                      placeholder="G..."
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                </div>
              </div>

              {role !== 'consumer' && (
                <div className="pt-3 border-t border-[#E2E5DF] space-y-3">
                  <label className="flex items-center gap-2.5 text-sm font-medium text-[#18221D] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={publishDirectory}
                      onChange={(e) => setPublishDirectory(e.target.checked)}
                      className="rounded border-[#D4D8D0] text-[#1B4332] focus:ring-[#1B4332]"
                    />
                    <span>Make my Postal / Digital Address &amp; locators discoverable in the Partner Locator Directory</span>
                  </label>

                  {publishDirectory && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F8F8F6] p-3.5 rounded-lg border border-[#E2E5DF]">
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-medium text-[#3F4E46] mb-1">
                          Primary Crops, Trade Focus, or Fleet Capability
                        </label>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.SPECIALTY_MAX}
                          value={specialty}
                          onChange={(e) => setSpecialty(e.target.value)}
                          placeholder={
                            role === 'distributor'
                              ? 'Refrigerated produce trucks & regional depot'
                              : role === 'trader'
                              ? 'Bulk maize, yam & fresh vegetable procurement'
                              : 'Organic tomatoes, maize, and root tubers'
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-[#D4D8D0] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#3F4E46] mb-1">
                          Monthly Tons
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          value={capacityTons}
                          onChange={(e) => setCapacityTons(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#3F4E46] mb-1">
                          Radius (km)
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={5000}
                          value={deliveryRadiusKm}
                          onChange={(e) => setDeliveryRadiusKm(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg"
                        />
                      </div>
                      <div className="flex items-end pb-1">
                        <label className="flex items-center gap-2 text-xs text-[#18221D] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={coldChain}
                            onChange={(e) => setColdChain(e.target.checked)}
                            className="rounded border-[#D4D8D0] text-[#1B4332]"
                          />
                          Cold chain
                        </label>
                      </div>
                      {role === 'distributor' && (
                        <div className="sm:col-span-3">
                          <label className="block text-xs font-medium text-[#3F4E46] mb-1">
                            Default Freight Rate (π/kg · optional Pi A2U payout schedule)
                          </label>
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              max="1000"
                              step="0.01"
                              value={deliveryFeePerKgPi}
                              onChange={(e) => setDeliveryFeePerKgPi(e.target.value)}
                              placeholder="e.g. 0.08"
                              className="w-full sm:w-44 px-3 py-1.5 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg"
                            />
                            <span className="text-[11px] text-[#4A5A52]">
                              Buyers see this freight rate and fund your separate Pi A2U delivery fee tranche in escrow.
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Partner KYC Verification Status & License Uploads */}
                      <div className="sm:col-span-3 pt-3 mt-1 border-t border-[#E2E5DF] space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-semibold text-[#18221D] block">
                              Business KYC &amp; Export License Verification
                            </span>
                            <span className="text-[11px] text-[#4A5A52]">
                              Submit your registration ID and license certificates for Agric on Pi compliance verification.
                            </span>
                          </div>
                          {myPartnerRecord && (
                            <span
                              className={`text-xs font-semibold ${
                                myPartnerRecord.verificationStatus === 'verified'
                                  ? 'text-[#15803D]'
                                  : myPartnerRecord.verificationStatus === 'rejected'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#B45309]'
                              }`}
                            >
                              {myPartnerRecord.verificationStatus === 'verified'
                                ? 'Verified Partner'
                                : myPartnerRecord.verificationStatus === 'rejected'
                                ? 'KYC Rejected — Update & Resubmit'
                                : 'KYC Pending Admin Review'}
                            </span>
                          )}
                        </div>

                        {myPartnerRecord?.verificationStatus === 'rejected' &&
                          myPartnerRecord.verificationNotes && (
                            <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                              <strong className="font-semibold">Admin Review Note:</strong>{' '}
                              {myPartnerRecord.verificationNotes}
                            </p>
                          )}

                        {myPartnerRecord?.verificationStatus === 'verified' && (
                          <p className="text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2">
                            Approved for public verified partner badge
                            {myPartnerRecord.reviewedByName
                              ? ` by ${myPartnerRecord.reviewedByName}`
                              : ''}
                            {myPartnerRecord.verificationNotes
                              ? ` — ${myPartnerRecord.verificationNotes}`
                              : '.'}
                          </p>
                        )}

                        <div>
                          <label className="block text-xs font-medium text-[#3F4E46] mb-1">
                            Business Registration / Tax / Export License ID
                          </label>
                          <input
                            type="text"
                            maxLength={BLUEPRINT_LIMITS.BUSINESS_REG_MAX}
                            value={businessRegNumber}
                            onChange={(e) => setBusinessRegNumber(e.target.value)}
                            placeholder="e.g. GH-BN-449821 or USDA-EXP-9921"
                            className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                          />
                        </div>

                        {getAuthTokens && (
                          <MediaUploader
                            label="Business Registration, Tax, or Export License Files"
                            helperText="Attach up to 3 JPG, PNG, WEBP, or PDF documents for compliance verification."
                            purpose="kyc_license"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            maxFiles={BLUEPRINT_LIMITS.KYC_DOCS_MAX}
                            items={kycDocs}
                            disabled={busy}
                            getAuthTokens={getAuthTokens}
                            onChange={setKycDocs}
                            compact
                          />
                        )}
                        <p className="text-[11px] text-[#4A5A52]">
                          Uploaded KYC files are hidden from public profiles and restricted to your account and verified compliance administrators under our{' '}
                          <a
                            href="/privacy"
                            onClick={(e) => {
                              if (
                                onOpenLegalPage &&
                                !e.metaKey &&
                                !e.ctrlKey &&
                                !e.shiftKey &&
                                !e.altKey
                              ) {
                                e.preventDefault();
                                onOpenLegalPage('privacy');
                                onClose();
                              }
                            }}
                            className="font-medium text-[#1B4332] underline"
                          >
                            Privacy Policy
                          </a>
                          .
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {errorMsg && (
                <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                  {errorMsg}
                </p>
              )}
              {feedback && (
                <p className="flex items-center gap-2 text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{feedback}</span>
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-[#4A5A52] hover:text-[#18221D] rounded-lg"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={busy || deleteBusy}
                  className="px-5 py-2 text-sm font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors disabled:opacity-50"
                >
                  {busy ? 'Saving...' : `Complete ${activeRoleMeta.shortLabel} Registration`}
                </button>
              </div>

              {onDeleteAccount && (
                <div className="pt-4 mt-2 border-t border-[#E2E5DF]">
                  {!deletePanelOpen ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#4A5A52]">
                        Privacy &amp; Data Control: Remove your personal profile, alerts, and push settings.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDeletePanelOpen(true);
                          setDeleteConfirmText('');
                          setDeleteError(null);
                        }}
                        className="font-medium text-[#B91C1C] hover:underline"
                      >
                        Delete Account &amp; Personal Data
                      </button>
                    </div>
                  ) : (
                    <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl space-y-3 text-xs">
                      <div className="font-semibold text-[#991B1B]">
                        Confirm Permanent Account &amp; Data Deletion
                      </div>
                      <p className="text-[#7F1D1D] leading-relaxed">
                        This permanently deletes your profile, saved price/weather alerts, Web Push preferences, partner directory record, and uncontracted listings. Active escrow orders must be completed, refunded, or cancelled first (completed Pi receipts are retained solely for contract audit compliance).
                      </p>
                      <div className="space-y-1.5">
                        <label className="block font-medium text-[#991B1B]">
                          Type <span className="font-mono font-bold">DELETE</span> to confirm
                        </label>
                        <input
                          type="text"
                          value={deleteConfirmText}
                          onChange={(e) => setDeleteConfirmText(e.target.value)}
                          placeholder="DELETE"
                          disabled={deleteBusy}
                          className="w-full sm:w-56 px-3 py-1.5 font-mono text-xs bg-white border border-[#FCA5A5] rounded-lg focus:outline-none focus:border-[#B91C1C]"
                        />
                      </div>
                      {deleteError && (
                        <p className="text-[#B91C1C] font-medium">{deleteError}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={deleteBusy || deleteConfirmText.trim() !== 'DELETE'}
                          onClick={async () => {
                            setDeleteError(null);
                            setDeleteBusy(true);
                            try {
                              await onDeleteAccount();
                              setDeletePanelOpen(false);
                              onClose();
                            } catch (err) {
                              setDeleteError(
                                err instanceof Error
                                  ? err.message
                                  : 'Unable to delete account right now.'
                              );
                            } finally {
                              setDeleteBusy(false);
                            }
                          }}
                          className="px-3.5 py-2 font-semibold bg-[#B91C1C] text-white rounded-lg hover:bg-[#991B1B] disabled:opacity-40"
                        >
                          {deleteBusy ? 'Deleting Data...' : 'Permanently Delete Account'}
                        </button>
                        <button
                          type="button"
                          disabled={deleteBusy}
                          onClick={() => {
                            setDeletePanelOpen(false);
                            setDeleteConfirmText('');
                            setDeleteError(null);
                          }}
                          className="px-3 py-2 text-[#4A5A52] hover:text-[#18221D]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      </div>

      <QrScannerModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Scan Postal / Digital Address or Partner QR"
        subtitle="Auto-fill your postal/digital address, Plus Code, landmark, or Partner ID details."
        partners={partners}
        onDetected={applyScannedQrToRegistration}
      />
    </div>
  );
};
