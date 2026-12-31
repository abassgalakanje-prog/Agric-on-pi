import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ChevronDown,
  ClipboardList,
  Download,
  FileCheck2,
  Globe,
  Layers,
  LogOut,
  MessageSquare,
  Newspaper,
  Plus,
  QrCode,
  Share,
  ShieldCheck,
  ShoppingBag,
  Store,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AppLocale, SUPPORTED_LOCALES, useI18n } from '../lib/i18n';
import { LEGAL_PAGE_TABS, LegalComplianceTab } from '../lib/legalContent';
import { usePWAInstall } from '../lib/usePWAInstall';
import { PiUserSession, UserProfile, WorkspaceTab } from '../types';

interface HeaderProps {
  user: User | null;
  profile: UserProfile | null;
  piSession: PiUserSession | null;
  activeTab: WorkspaceTab;
  manifestCount: number;
  myListingsCount?: number;
  isAdmin?: boolean;
  adminQueueCount?: number;
  piSandboxMode?: boolean;
  onSelectTab: (tab: WorkspaceTab) => void;
  onOpenManifest: () => void;
  onOpenPublish: () => void;
  onOpenMyListings?: () => void;
  onOpenScanner: () => void;
  onTogglePiSandbox?: (sandbox: boolean) => void;
  onOpenLegalPage?: (tab: LegalComplianceTab) => void;
  onAdminSignIn?: () => void;
  onSignOut: () => Promise<void>;
  onOpenAccount: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  profile,
  piSession,
  activeTab,
  manifestCount,
  myListingsCount = 0,
  isAdmin = false,
  adminQueueCount = 0,
  onSelectTab,
  onOpenManifest,
  onOpenPublish,
  onOpenMyListings,
  onOpenScanner,
  onOpenLegalPage,
  onAdminSignIn,
  onSignOut,
  onOpenAccount,
}) => {
  const { locale, setLocale, t } = useI18n();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [menuOpen, setMenuOpen] = useState(false);
  const [iosInstallOpen, setIosInstallOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const isSignedIn = Boolean(user || piSession);
  const rawName = piSession
    ? `@${piSession.username}`
    : (profile?.displayName || user?.displayName || 'Account').split(' ')[0];
  const rawRole = profile?.role || piSession?.role;
  const roleText = rawRole ? t(`role.${rawRole}` as 'role.farmer') : '';
  const accountLabel = isSignedIn
    ? roleText
      ? `${rawName} · ${roleText}`
      : rawName
    : t('nav.signIn');

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'trade', label: t('nav.market'), Icon: Store },
    { id: 'network', label: t('nav.partners'), Icon: MessageSquare },
    { id: 'orders', label: t('nav.orders'), Icon: ClipboardList },
    { id: 'news', label: t('nav.alerts'), Icon: Newspaper },
    { id: 'accounts', label: t('nav.accounts'), Icon: UserIcon },
  ];

  const runAndClose = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  return (
    <header className="sticky top-0 z-30 bg-[#F8F8F6]/95 backdrop-blur-md border-b border-[#E2E5DF]">
      <div className="max-w-[1200px] mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-6">
        {/* Left: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('trade')}
          className="font-display text-xl font-bold tracking-tight text-[#18221D] whitespace-nowrap shrink-0 hover:text-[#1B4332] transition-colors"
        >
          Agric on Pi
        </button>

        {/* Center: Primary Single-Line Workspace Tabs on Desktop */}
        <nav
          aria-label="Primary workspace navigation"
          className="hidden md:flex items-center gap-1 lg:gap-2 min-w-0"
        >
          {navItems.map(({ id, label }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`relative px-2.5 lg:px-3.5 py-2 text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[#1B4332] font-semibold bg-[#ECEEE8]/75'
                    : 'text-[#4A5A52] font-medium hover:text-[#18221D] hover:bg-[#ECEEE8]/40'
                }`}
              >
                {label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-3 h-0.5 rounded-full bg-[#1B4332]"
                  />
                )}
              </button>
            );
          })}

          {isAdmin && (
            <button
              type="button"
              onClick={() => onSelectTab('admin')}
              className={`relative inline-flex items-center gap-1.5 px-3.5 py-2 text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'admin'
                  ? 'text-[#1B4332] font-semibold bg-[#ECEEE8]/75'
                  : 'text-[#4A5A52] font-medium hover:text-[#18221D] hover:bg-[#ECEEE8]/40'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#B45309]" />
              <span>{t('nav.verify')}</span>
              {adminQueueCount > 0 && (
                <span className="font-mono text-xs text-[#B45309] tabular-nums">
                  ({adminQueueCount})
                </span>
              )}
              {activeTab === 'admin' && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-3 h-0.5 rounded-full bg-[#1B4332]"
                />
              )}
            </button>
          )}
        </nav>

        {/* Right: Quick Actions + Primary Account CTA */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0" ref={menuContainerRef}>
          <button
            type="button"
            onClick={() => runAndClose(onOpenScanner)}
            aria-label={t('nav.scanOrderQr')}
            title={t('nav.scanOrderQr')}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold bg-[#1B4332]/10 border border-[#1B4332]/35 text-[#1B4332] rounded-lg hover:bg-[#1B4332] hover:text-white transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <QrCode className="w-4 h-4 shrink-0" />
            <span>{t('nav.scanQr')}</span>
          </button>

          {manifestCount > 0 && (
            <button
              type="button"
              onClick={onOpenManifest}
              aria-label={`Open order manifest with ${manifestCount} staged items`}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#1B4332]" />
              <span className="font-mono tabular-nums">{manifestCount}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAccount}
            className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors whitespace-nowrap shrink-0 max-w-[108px] min-[400px]:max-w-[140px] sm:max-w-[210px] truncate min-h-[40px]"
          >
            {accountLabel}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label={menuOpen ? 'Close quick actions menu' : 'Open quick actions menu'}
              className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                menuOpen
                  ? 'bg-[#18221D] border-[#18221D] text-white'
                  : 'bg-white border-[#D4D8D0] text-[#18221D] hover:border-[#1B4332]'
              }`}
            >
              <span className="hidden sm:inline">{t('nav.tools')}</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${menuOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label={t('nav.quickActions')}
                className="absolute right-0 mt-2 w-72 bg-white border border-[#E2E5DF] rounded-xl shadow-xl overflow-hidden z-50"
              >
                <div className="p-2 border-b border-[#E2E5DF]">
                  <div className="px-2.5 py-1 text-[11px] font-medium text-[#6B7280]">
                    {t('nav.quickActions')}
                  </div>
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndClose(onOpenManifest)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F8F8F6] rounded-lg transition-colors"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <ShoppingBag className="w-4 h-4 text-[#4A5A52]" />
                        <span>{t('nav.orderManifest')}</span>
                      </span>
                      {manifestCount > 0 && (
                        <span className="font-mono text-[11px] font-semibold text-[#1B4332] tabular-nums">
                          ({manifestCount})
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndClose(onOpenPublish)}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F8F8F6] rounded-lg transition-colors text-left"
                    >
                      <Plus className="w-4 h-4 text-[#4A5A52]" />
                      <span>{t('nav.publishListing')}</span>
                    </button>

                    {onOpenMyListings && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAndClose(onOpenMyListings)}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F8F8F6] rounded-lg transition-colors"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Layers className="w-4 h-4 text-[#4A5A52]" />
                          <span>{t('nav.myListings')}</span>
                        </span>
                        {myListingsCount > 0 && (
                          <span className="font-mono text-[11px] font-semibold text-[#1B4332] tabular-nums">
                            ({myListingsCount})
                          </span>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndClose(onOpenScanner)}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F8F8F6] rounded-lg transition-colors text-left"
                    >
                      <QrCode className="w-4 h-4 text-[#4A5A52]" />
                      <span>{t('nav.scanOrderQr')}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndClose(onOpenAccount)}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F8F8F6] rounded-lg transition-colors text-left"
                    >
                      <UserIcon className="w-4 h-4 text-[#4A5A52]" />
                      <span>{isSignedIn ? t('nav.accountLocator') : t('nav.signInRegister')}</span>
                    </button>

                    {!isInstalled && (isInstallable || isIOS) && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() =>
                          runAndClose(() => {
                            if (isInstallable) {
                              void install();
                            } else {
                              setIosInstallOpen(true);
                            }
                          })
                        }
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium text-[#1B4332] bg-[#F0FDF4]/60 hover:bg-[#DCFCE7] rounded-lg transition-colors text-left"
                      >
                        <Download className="w-4 h-4 text-[#1B4332]" />
                        <span>{isIOS ? t('nav.installIos') : t('nav.installApp')}</span>
                      </button>
                    )}

                    {isAdmin ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAndClose(() => onSelectTab('admin'))}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F8F8F6] rounded-lg transition-colors md:hidden"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <ShieldCheck className="w-4 h-4 text-[#B45309]" />
                          <span>{t('nav.kycVerification')}</span>
                        </span>
                        {adminQueueCount > 0 && (
                          <span className="font-mono text-[11px] font-semibold text-[#B45309] tabular-nums">
                            ({adminQueueCount})
                          </span>
                        )}
                      </button>
                    ) : (
                      onAdminSignIn && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runAndClose(onAdminSignIn)}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F8F8F6] rounded-lg transition-colors text-left"
                        >
                          <ShieldCheck className="w-4 h-4 text-[#B45309]" />
                          <span>{t('nav.adminSignIn')}</span>
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="p-2 border-b border-[#E2E5DF]">
                  <div className="px-2.5 py-1 text-[11px] font-medium text-[#6B7280] flex items-center gap-1.5">
                    <FileCheck2 className="w-3 h-3" />
                    <span>{t('nav.policiesSupport')}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 px-1">
                    {LEGAL_PAGE_TABS.map((item) => (
                      <a
                        key={item.id}
                        href={item.route}
                        role="menuitem"
                        onClick={(e) => {
                          if (
                            onOpenLegalPage &&
                            !e.metaKey &&
                            !e.ctrlKey &&
                            !e.shiftKey &&
                            !e.altKey
                          ) {
                            e.preventDefault();
                            runAndClose(() => onOpenLegalPage(item.id));
                          } else {
                            setMenuOpen(false);
                          }
                        }}
                        className="px-2 py-1.5 text-[11px] font-medium text-[#3F4E46] hover:text-[#1B4332] hover:bg-[#F8F8F6] rounded-md transition-colors truncate"
                      >
                        {item.shortLabel}
                      </a>
                    ))}
                  </div>
                </div>

                <div className="p-3 bg-[#F8F8F6] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="header-locale-select"
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4A5A52]"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#1B4332]" />
                      <span>{t('nav.language')}</span>
                    </label>
                    <select
                      id="header-locale-select"
                      value={locale}
                      onChange={(e) => setLocale(e.target.value as AppLocale)}
                      aria-label={t('nav.language')}
                      className="px-2 py-1 text-[11px] font-medium bg-white border border-[#D4D8D0] rounded-md text-[#18221D] focus:outline-none focus:border-[#1B4332] max-w-[165px]"
                    >
                      {SUPPORTED_LOCALES.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.nativeLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#4A5A52]">{t('nav.piNetwork')}</span>
                    <span className="font-mono text-[11px] font-semibold text-[#15803D]">
                      Pi {t('nav.mainnet')}
                    </span>
                  </div>

                  {isSignedIn && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndClose(() => void onSignOut())}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2] transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{t('nav.signOut')}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {iosInstallOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#18221D]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="bg-white border border-[#E2E5DF] rounded-xl max-w-sm w-full p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 id="ios-install-title" className="text-sm font-bold text-[#18221D]">
                {t('nav.installIos')}
              </h3>
              <button
                type="button"
                onClick={() => setIosInstallOpen(false)}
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
              onClick={() => setIosInstallOpen(false)}
              className="w-full py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
