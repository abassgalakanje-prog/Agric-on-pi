import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  FileCheck2,
  Globe,
  Info,
  Layers,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  PlayCircle,
  Share,
  ShieldAlert,
  ShieldCheck,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { AppLocale, SUPPORTED_LOCALES, useI18n } from '../lib/i18n';
import { LEGAL_PAGE_TABS, LegalComplianceTab } from '../lib/legalContent';
import { buildMapDirectionsHref } from '../lib/locators';
import {
  PiAdNetworkSupportResult,
  PiClientAuthTokens,
  piService,
} from '../lib/piSdk';
import { usePWAInstall } from '../lib/usePWAInstall';
import {
  formatRoleLabel,
  PiUserSession,
  Producer,
  REGISTRATION_ROLES,
  RegistrationRole,
  UserProfile,
} from '../types';

const APP_VERSION = '1.0.0';

interface AccountsSectionProps {
  user: User | null;
  profile: UserProfile | null;
  piSession: PiUserSession | null;
  myPartner: Producer | null;
  isAdmin: boolean;
  adminQueueCount: number;
  myListingsCount: number;
  ordersCount: number;
  activeLotsCount: number;
  partnersCount: number;
  piSandboxMode?: boolean;
  piBrowserDetected: boolean;
  piServerConfigured: boolean;
  piA2uWalletConfigured: boolean;
  piValidationKeyConfigured: boolean;
  piAppValidationConfigured?: boolean;
  piDataDirExplicit?: boolean;
  supportEmail: string;
  onTogglePiSandbox?: (sandbox: boolean) => void;
  onOpenAccountModal: (role?: RegistrationRole) => void;
  onOpenMyListings: () => void;
  onOpenOrders: () => void;
  onOpenAdminQueue: () => void;
  onOpenLegalPage: (tab: LegalComplianceTab) => void;
  onAdminSignIn?: () => void;
  onSignOut: () => Promise<void>;
  getAuthTokens?: () => Promise<PiClientAuthTokens | null>;
}

export const AccountsSection: React.FC<AccountsSectionProps> = ({
  user,
  profile,
  piSession,
  myPartner,
  isAdmin,
  adminQueueCount,
  myListingsCount,
  ordersCount,
  activeLotsCount,
  partnersCount,
  piBrowserDetected,
  piServerConfigured,
  piA2uWalletConfigured,
  piValidationKeyConfigured,
  piAppValidationConfigured = false,
  piDataDirExplicit = false,
  supportEmail,
  onOpenAccountModal,
  onOpenMyListings,
  onOpenOrders,
  onOpenAdminQueue,
  onOpenLegalPage,
  onAdminSignIn,
  onSignOut,
  getAuthTokens,
}) => {
  const { locale, setLocale, t } = useI18n();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [adBusy, setAdBusy] = useState<'check' | 'interstitial' | 'rewarded' | null>(null);
  const [adSupport, setAdSupport] = useState<PiAdNetworkSupportResult | null>(null);
  const [adStatus, setAdStatus] = useState<{
    tone: 'ok' | 'warn' | 'err';
    message: string;
    adId?: string;
    ackStatus?: string;
  } | null>(null);

  const isSignedIn = Boolean(user || piSession);
  const displayName =
    profile?.displayName ||
    user?.displayName ||
    (piSession ? `@${piSession.username}` : 'Guest Visitor');
  const rawRole = profile?.role || piSession?.role || null;
  const roleLabel = rawRole ? formatRoleLabel(rawRole) : 'Not Assigned';
  const organization = profile?.organization || myPartner?.businessName || '';
  const region = profile?.region || myPartner?.region || '';
  const phone = profile?.phone || '';
  const piUsername = profile?.piUsername || piSession?.username || '';
  const piUid = piSession?.uid || profile?.piUid || '';
  const piWalletAddress = profile?.piWalletAddress || '';
  const postalCode = profile?.ghanaPostGps || myPartner?.ghanaPostGps || '';
  const plusCode = profile?.plusCode || myPartner?.plusCode || '';
  const what3words = profile?.what3words || myPartner?.what3words || '';
  const landmark = profile?.landmark || myPartner?.landmark || '';
  const lat =
    typeof profile?.latitude === 'number'
      ? profile.latitude
      : typeof myPartner?.latitude === 'number'
      ? myPartner.latitude
      : undefined;
  const lng =
    typeof profile?.longitude === 'number'
      ? profile.longitude
      : typeof myPartner?.longitude === 'number'
      ? myPartner.longitude
      : undefined;
  const hasLocation = Boolean(
    postalCode || plusCode || what3words || landmark || (lat !== undefined && lng !== undefined)
  );

  const kycStatus = myPartner?.verificationStatus || null;
  const mapDirectionsHref = hasLocation
    ? buildMapDirectionsHref({
        latitude: lat,
        longitude: lng,
        plusCode,
        ghanaPostGps: postalCode,
        landmark,
        region,
      })
    : '';

  return (
    <section className="py-8 md:py-10">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-8">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E5DF] pb-5">
          <div>
            <p className="text-xs font-medium tracking-wide uppercase text-[#1B4332] mb-1">
              User Profiles &amp; App Information
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#18221D]">
              {t('nav.accounts')}
            </h1>
            <p className="text-sm text-[#4A5A52] mt-1 max-w-[62ch]">
              Manage your Agric on Pi profile, linked Pi Network and Google identities, KYC verification,
              language preferences, and platform information.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAccountModal()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors whitespace-nowrap"
            >
              {isSignedIn ? <Pencil className="w-3.5 h-3.5" /> : <UserIcon className="w-3.5 h-3.5" />}
              <span>{isSignedIn ? 'Edit Profile & Locator' : t('nav.signInRegister')}</span>
            </button>
            {isSignedIn && (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2] transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t('nav.signOut')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: User Profile */}
          <div className="lg:col-span-7 space-y-6">
            {!isSignedIn ? (
              <div className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-5">
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-[#18221D]">Sign in to view your profile</h2>
                  <p className="text-sm text-[#4A5A52] leading-relaxed">
                    Connect with Pi Network or Google to register your farm, trading desk,
                    cold-chain distribution fleet, or consumer buyer profile.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {REGISTRATION_ROLES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenAccountModal(item.id)}
                      className="text-left p-4 rounded-xl border border-[#E2E5DF] bg-[#F8F8F6] hover:border-[#1B4332] hover:bg-white transition-colors space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#18221D]">{item.label}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                      </div>
                      <p className="text-xs text-[#4A5A52] leading-relaxed">{item.summary}</p>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E5DF]">
                  <button
                    type="button"
                    onClick={() => onOpenAccountModal('farmer')}
                    className="px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
                  >
                    {t('nav.signInRegister')}
                  </button>
                  {onAdminSignIn && (
                    <button
                      type="button"
                      onClick={onAdminSignIn}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B]/40 rounded-lg hover:bg-[#FDE68A]"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[#B45309]" />
                      <span>{t('nav.adminSignIn')}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white border border-[#E2E5DF] rounded-2xl overflow-hidden">
                <div className="p-6 border-b border-[#E2E5DF] bg-gradient-to-b from-[#F4F6F2] to-white flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[#1B4332] text-white flex items-center justify-center font-display font-bold text-lg shrink-0">
                      {displayName.replace(/^@/, '').slice(0, 1).toUpperCase() || 'A'}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-lg font-bold text-[#18221D] truncate">{displayName}</h2>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4A5A52]">
                        <span className="font-semibold text-[#1B4332]">{roleLabel}</span>
                        {organization && <span>· {organization}</span>}
                        {region && <span>· {region}</span>}
                      </div>
                      {user?.email && (
                        <p className="text-xs text-[#6B7280] truncate">{user.email}</p>
                      )}
                    </div>
                  </div>

                  {kycStatus && (
                    <div
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                        kycStatus === 'verified'
                          ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                          : kycStatus === 'rejected'
                          ? 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                          : 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]'
                      }`}
                    >
                      {kycStatus === 'verified' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {kycStatus === 'verified'
                          ? 'Verified Partner'
                          : kycStatus === 'rejected'
                          ? 'KYC Needs Update'
                          : 'KYC Pending Review'}
                      </span>
                    </div>
                  )}
                </div>

                {/* User Activity Stats */}
                <div className="grid grid-cols-3 divide-x divide-[#E2E5DF] border-b border-[#E2E5DF] bg-[#F8F8F6]/60">
                  <button
                    type="button"
                    onClick={onOpenMyListings}
                    className="p-4 text-left hover:bg-[#ECEEE8]/60 transition-colors"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-[#4A5A52]">
                      <Layers className="w-3.5 h-3.5 text-[#1B4332]" />
                      <span>{t('nav.myListings')}</span>
                    </div>
                    <div className="font-mono text-xl font-semibold text-[#18221D] tabular-nums mt-0.5">
                      {myListingsCount}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenOrders}
                    className="p-4 text-left hover:bg-[#ECEEE8]/60 transition-colors"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-[#4A5A52]">
                      <ClipboardList className="w-3.5 h-3.5 text-[#1B4332]" />
                      <span>{t('nav.orders')}</span>
                    </div>
                    <div className="font-mono text-xl font-semibold text-[#18221D] tabular-nums mt-0.5">
                      {ordersCount}
                    </div>
                  </button>
                  <div className="p-4 text-left">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#4A5A52]">
                      <Wallet className="w-3.5 h-3.5 text-[#B45309]" />
                      <span>Pi Payout</span>
                    </div>
                    <div className="text-sm font-semibold text-[#18221D] mt-1">
                      {piUid ? 'Linked' : 'Not Linked'}
                    </div>
                  </div>
                </div>

                {/* Profile Details Grid */}
                <div className="p-6 space-y-5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-xl border border-[#E2E5DF] bg-[#F8F8F6] space-y-1.5">
                      <div className="text-[11px] font-medium uppercase tracking-wide text-[#6B7280]">
                        Pi Network Identity
                      </div>
                      <div className="font-medium text-[#18221D]">
                        {piUsername ? `@${piUsername.replace(/^@/, '')}` : 'Not connected'}
                      </div>
                      <div className="font-mono text-[11px] text-[#4A5A52] break-all">
                        UID: {piUid || 'Connect Pi inside Edit Profile to receive A2U payouts'}
                      </div>
                      {piWalletAddress && (
                        <div className="font-mono text-[11px] text-[#4A5A52] break-all">
                          Wallet: {piWalletAddress}
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 rounded-xl border border-[#E2E5DF] bg-[#F8F8F6] space-y-1.5">
                      <div className="text-[11px] font-medium uppercase tracking-wide text-[#6B7280]">
                        Contact &amp; Organization
                      </div>
                      <div className="font-medium text-[#18221D]">
                        {organization || 'Add farm, trading desk, or fleet name'}
                      </div>
                      <div className="text-[#4A5A52]">
                        {region || 'Add region / country'}
                      </div>
                      {phone && (
                        <div className="inline-flex items-center gap-1.5 text-[#4A5A52] font-mono">
                          <Phone className="w-3 h-3 text-[#1B4332]" />
                          <span>{phone}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Saved Locator Card */}
                  <div className="p-4 rounded-xl border border-[#E2E5DF] bg-[#F8F8F6] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[#6B7280]">
                        <MapPin className="w-3.5 h-3.5 text-[#1B4332]" />
                        <span>Saved Delivery / Pickup Locator</span>
                      </div>
                      {mapDirectionsHref && (
                        <a
                          href={mapDirectionsHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#1B4332] hover:underline"
                        >
                          <span>Directions</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    {hasLocation ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[#3F4E46]">
                        {postalCode && (
                          <div>
                            <span className="text-[#6B7280]">Postal / Digital Code: </span>
                            <span className="font-mono font-semibold text-[#18221D]">
                              {postalCode}
                            </span>
                          </div>
                        )}
                        {plusCode && (
                          <div>
                            <span className="text-[#6B7280]">Plus Code: </span>
                            <span className="font-mono font-semibold text-[#18221D]">
                              {plusCode}
                            </span>
                          </div>
                        )}
                        {what3words && (
                          <div>
                            <span className="text-[#6B7280]">what3words: </span>
                            <span className="font-mono text-[#18221D]">{what3words}</span>
                          </div>
                        )}
                        {lat !== undefined && lng !== undefined && (
                          <div>
                            <span className="text-[#6B7280]">GPS: </span>
                            <span className="font-mono tabular-nums text-[#18221D]">
                              {lat.toFixed(5)}, {lng.toFixed(5)}
                            </span>
                          </div>
                        )}
                        {landmark && (
                          <div className="sm:col-span-2 text-[#4A5A52]">
                            Landmark: {landmark}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-[#4A5A52]">
                        No digital address or GPS pin saved yet. Add your location inside Edit Profile
                        to streamline pickup, delivery dispatch, and partner discovery.
                      </p>
                    )}
                  </div>

                  {/* Admin Shortcut */}
                  {isAdmin && (
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl">
                      <span className="inline-flex items-center gap-2 font-medium text-[#92400E]">
                        <ShieldCheck className="w-4 h-4 text-[#B45309] shrink-0" />
                        <span>
                          Administrator Access Active
                          {adminQueueCount > 0 ? ` · ${adminQueueCount} pending review item(s)` : ''}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={onOpenAdminQueue}
                        className="px-3 py-1.5 font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
                      >
                        Open Verification Queue
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[#6B7280]">
                      To update KYC licenses, directory visibility, or delete your account, open
                      Edit Profile &amp; Locator.
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenAccountModal()}
                      className="font-semibold text-[#1B4332] hover:underline"
                    >
                      Manage Full Profile &rarr;
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Info About the App */}
          <div className="lg:col-span-5 space-y-6">
            {/* About Agric on Pi Card */}
            <div className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-center shrink-0">
                  <Info className="w-5 h-5 text-[#1B4332]" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#18221D]">About Agric on Pi</h2>
                  <p className="text-xs text-[#4A5A52] mt-0.5 leading-relaxed">
                    Direct farm-to-wholesale agricultural marketplace on Pi Network supporting bulk
                    contracts, split escrow milestones, QR delivery verification, live cold-chain
                    tracking, and offline field sync.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#E2E5DF] border-t border-b border-[#E2E5DF] text-xs">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#4A5A52]">App Version</span>
                  <span className="font-mono font-semibold text-[#18221D]">v{APP_VERSION}</span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#4A5A52]">Marketplace Scale</span>
                  <span className="font-mono font-medium text-[#18221D] tabular-nums">
                    {activeLotsCount} lots · {partnersCount} partners
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#4A5A52]">Pi Browser SDK</span>
                  <span className="font-medium text-[#18221D]">
                    {piBrowserDetected ? 'v2.0 Connected' : 'Standard Web Browser'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#4A5A52]">{t('nav.piNetwork')}</span>
                  <span className="font-mono text-xs font-semibold text-[#15803D]">
                    Pi {t('nav.mainnet')}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <label
                    htmlFor="accounts-locale-select"
                    className="inline-flex items-center gap-1.5 text-[#4A5A52]"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#1B4332]" />
                    <span>{t('nav.language')}</span>
                  </label>
                  <select
                    id="accounts-locale-select"
                    value={locale}
                    onChange={(e) => setLocale(e.target.value as AppLocale)}
                    className="px-2 py-1 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] rounded-md text-[#18221D] focus:outline-none focus:border-[#1B4332]"
                  >
                    {SUPPORTED_LOCALES.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.nativeLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Mainnet Configuration Summary */}
              <div className="p-3.5 rounded-xl bg-[#F8F8F6] border border-[#E2E5DF] space-y-2 text-xs">
                <div className="font-semibold text-[#18221D]">
                  Pi Deployment Configuration
                </div>
                <div className="grid grid-cols-2 gap-y-1.5 gap-x-3 text-[11px]">
                  <span className="text-[#4A5A52]">Active Network</span>
                  <span className="font-mono font-semibold text-right text-[#15803D]">
                    Mainnet
                  </span>
                  <span className="text-[#4A5A52]">Pi Server API Key</span>
                  <span
                    className={`font-semibold text-right ${
                      piServerConfigured ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {piServerConfigured ? 'Configured' : 'Missing'}
                  </span>
                  <span className="text-[#4A5A52]">A2U Payout Wallet</span>
                  <span
                    className={`font-semibold text-right ${
                      piA2uWalletConfigured ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {piA2uWalletConfigured ? 'Configured' : 'Missing'}
                  </span>
                  <span className="text-[#4A5A52]">Domain Validation Key</span>
                  <span
                    className={`font-semibold text-right ${
                      piValidationKeyConfigured ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {piValidationKeyConfigured ? 'Active' : 'Missing'}
                  </span>
                  <span className="text-[#4A5A52]">App Studio Validation</span>
                  <span
                    className={`font-semibold text-right ${
                      piAppValidationConfigured ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {piAppValidationConfigured ? 'Active' : 'Missing'}
                  </span>
                  <span className="text-[#4A5A52]">Ledger Storage</span>
                  <span
                    className={`font-semibold text-right ${
                      piDataDirExplicit ? 'text-[#15803D]' : 'text-[#B45309]'
                    }`}
                  >
                    {piDataDirExplicit ? 'PI_DATA_DIR' : 'Local Disk'}
                  </span>
                </div>

                {/* Pi Developer Ad Network Controls */}
                <div className="pt-3 mt-2 border-t border-[#E2E5DF] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#18221D]">Pi Ad Network</span>
                    <span
                      className={`font-medium ${
                        adSupport?.checked
                          ? adSupport.supported
                            ? 'text-[#15803D]'
                            : 'text-[#B45309]'
                          : 'text-[#4A5A52]'
                      }`}
                    >
                      {adSupport?.checked
                        ? adSupport.supported
                          ? 'Supported'
                          : 'Update Browser'
                        : 'Not Checked'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      disabled={adBusy !== null}
                      onClick={async () => {
                        setAdBusy('check');
                        setAdStatus(null);
                        try {
                          const res = await piService.isAdNetworkSupported(true);
                          setAdSupport(res);
                          setAdStatus({
                            tone: res.supported ? 'ok' : 'warn',
                            message: res.message || (res.supported ? 'ad_network available.' : 'ad_network not supported.'),
                          });
                        } finally {
                          setAdBusy(null);
                        }
                      }}
                      className="w-full py-1.5 px-3 text-[11px] font-semibold bg-white border border-[#D4D8D0] text-[#18221D] rounded-md hover:border-[#1B4332] disabled:opacity-60 transition-colors"
                    >
                      {adBusy === 'check' ? 'Checking Native Features...' : 'Check Ad Network Support'}
                    </button>
                    <button
                      type="button"
                      disabled={adBusy !== null}
                      onClick={async () => {
                        setAdBusy('interstitial');
                        setAdStatus(null);
                        try {
                          const res = await piService.showInterstitialAdFlow();
                          setAdStatus({
                            tone: res.ok
                              ? 'ok'
                              : res.status === 'ADS_NOT_SUPPORTED'
                                ? 'warn'
                                : 'err',
                            message: res.message,
                          });
                        } finally {
                          setAdBusy(null);
                        }
                      }}
                      className="w-full py-1.5 px-3 text-[11px] font-semibold bg-white border border-[#D4D8D0] text-[#18221D] rounded-md hover:border-[#1B4332] disabled:opacity-60 transition-colors"
                    >
                      {adBusy === 'interstitial' ? 'Loading Interstitial Ad...' : 'Show Interstitial Ad'}
                    </button>
                    <button
                      type="button"
                      disabled={adBusy !== null}
                      onClick={async () => {
                        setAdBusy('rewarded');
                        setAdStatus(null);
                        try {
                          const tokens = getAuthTokens
                            ? await getAuthTokens().catch(() => null)
                            : null;
                          const res = await piService.showRewardedAdFlow(tokens);
                          setAdStatus({
                            tone: res.rewarded
                              ? 'ok'
                              : res.status === 'ADS_NOT_SUPPORTED' ||
                                  res.status === 'AD_NOT_AVAILABLE' ||
                                  res.status === 'AD_FAILED_TO_LOAD'
                                ? 'warn'
                                : 'err',
                            message: res.message,
                            ...(res.adId ? { adId: res.adId } : {}),
                            ...(res.mediator_ack_status
                              ? { ackStatus: res.mediator_ack_status }
                              : {}),
                          });
                        } finally {
                          setAdBusy(null);
                        }
                      }}
                      className="w-full py-1.5 px-3 text-[11px] font-semibold bg-[#1B4332] text-white rounded-md hover:bg-[#2D6A4F] disabled:opacity-60 transition-colors"
                    >
                      {adBusy === 'rewarded' ? 'Running & Verifying Ad...' : 'Watch Rewarded Ad & Verify'}
                    </button>
                  </div>
                  {adStatus && (
                    <div
                      className={`text-[10.5px] rounded-md px-2.5 py-1.5 border space-y-0.5 break-all ${
                        adStatus.tone === 'ok'
                          ? 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]'
                          : adStatus.tone === 'warn'
                            ? 'text-[#92400E] bg-[#FFFBEB] border-[#FDE68A]'
                            : 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
                      }`}
                    >
                      <div>{adStatus.message}</div>
                      {adStatus.adId && (
                        <div className="font-mono text-[10px]">
                          adId: {adStatus.adId}
                          {adStatus.ackStatus ? ` · status: ${adStatus.ackStatus}` : ''}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* PWA Install Button */}
              {!isInstalled && (isInstallable || isIOS) && (
                <button
                  type="button"
                  onClick={() => {
                    if (isInstallable) {
                      void install();
                    } else {
                      setIosGuideOpen(true);
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold bg-[#F0FDF4] text-[#1B4332] border border-[#BBF7D0] rounded-lg hover:bg-[#DCFCE7] transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{isIOS ? t('nav.installIos') : t('nav.installApp')}</span>
                </button>
              )}
            </div>

            {/* App Demo Video Card */}
            <div className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#18221D]">
                  <PlayCircle className="w-4 h-4 text-[#1B4332]" />
                  <span>App Usage Demo</span>
                </div>
                <span className="text-[11px] font-mono text-[#4A5A52]">2:34 · Voiceover + Music</span>
              </div>
              <div className="overflow-hidden rounded-xl border border-[#E2E5DF] bg-[#0F241B] aspect-video">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  poster="/agripi-demo-poster.jpg"
                  src="/agripi-demo-narrated.mp4"
                  className="w-full h-full object-cover"
                >
                  Your browser does not support embedded MP4 video playback.
                </video>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#4A5A52]">
                  Narrated walkthrough with voiceover reading and background music.
                </span>
                <a
                  href="/agripi-demo-narrated.mp4"
                  download="agripi-demo-narrated.mp4"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#1B4332] hover:underline shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
              </div>
            </div>

            {/* Policies & Support Card */}
            <div className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#18221D]">
                <FileCheck2 className="w-4 h-4 text-[#1B4332]" />
                <span>{t('nav.policiesSupport')}</span>
              </div>

              <div className="divide-y divide-[#E2E5DF]">
                {LEGAL_PAGE_TABS.map((item) => (
                  <a
                    key={item.id}
                    href={item.route}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        onOpenLegalPage(item.id);
                      }
                    }}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs text-[#18221D] hover:text-[#1B4332] transition-colors"
                  >
                    <span className="font-medium">{item.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#6B7280]" />
                  </a>
                ))}
              </div>

              <a
                href={`mailto:${supportEmail}`}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#1B4332] hover:underline pt-1"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{t('footer.support', { email: supportEmail })}</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {iosGuideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#18221D]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="accounts-ios-install-title"
        >
          <div className="bg-white border border-[#E2E5DF] rounded-xl max-w-sm w-full p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 id="accounts-ios-install-title" className="text-sm font-bold text-[#18221D]">
                {t('nav.installIos')}
              </h3>
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                className="p-1 text-[#4A5A52] hover:text-[#18221D]"
                aria-label={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4A5A52] leading-relaxed">
              Tap the Safari <Share className="inline w-3.5 h-3.5 text-[#1B4332]" /> Share button,
              then choose <strong>Add to Home Screen</strong> to keep Agric on Pi ready for offline QR
              and POD capture in low-connectivity areas.
            </p>
            <button
              type="button"
              onClick={() => setIosGuideOpen(false)}
              className="w-full py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
