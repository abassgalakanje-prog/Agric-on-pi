import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowRight,
  ClipboardList,
  Flag,
  Globe,
  Layers,
  Mail,
  MessageSquare,
  Newspaper,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  User as UserIcon,
} from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { AccountsSection } from './components/AccountsSection';
import {
  AdminQueueDispute,
  AdminQueuePartner,
  AdminQueueReport,
  AdminVerificationSection,
} from './components/AdminVerificationSection';
import {
  ChatsSection,
  ConvertRfqToEscrowInput,
  SendRfqQuoteInput,
} from './components/ChatsSection';
import {
  DeliveryConfirmationModal,
  OrderQrScanOutcome,
} from './components/DeliveryConfirmationModal';
import { DistributorReviewModal } from './components/DistributorReviewModal';
import { DistributorReviewsModal } from './components/DistributorReviewsModal';
import { EscrowDetailModal, ProofOfDeliveryPayload } from './components/EscrowDetailModal';
import { ExportDocsBatch, ExportDocsModal } from './components/ExportDocsModal';
import { Header } from './components/Header';
import { LegalComplianceModal } from './components/LegalComplianceModal';
import { LegalCompliancePage } from './components/LegalCompliancePage';
import { LocatorDirectorySection } from './components/LocatorDirectorySection';
import { LotDetailDrawer } from './components/LotDetailDrawer';
import { MyListingsSection } from './components/MyListingsSection';
import { NewsAlertsSection } from './components/NewsAlertsSection';
import { OfflineSyncBar } from './components/OfflineSyncBar';
import { OrderLedgerSection } from './components/OrderLedgerSection';
import { OrderManifestDrawer } from './components/OrderManifestDrawer';
import { OrderQrModal } from './components/OrderQrModal';
import { PublishLotModal } from './components/PublishLotModal';
import { QrScannerModal } from './components/QrScannerModal';
import { ReportTargetModal, ReportTargetSpec } from './components/ReportTargetModal';
import { RoleRegistrationSection } from './components/RoleRegistrationSection';
import {
  adminGoogleProvider,
  auth,
  clearAutoSignInInSandbox,
  db,
  formatFirebaseAuthError,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { ResilientImage } from './lib/catalogImages';
import {
  computeEscrowSlaState,
  DEFAULT_DISPATCH_SLA_HOURS,
  DEFAULT_FUNDING_SLA_HOURS,
  FARM_PICKUP_PICKUP_GRACE_HOURS,
} from './lib/escrowSla';
import { AppLocale, SUPPORTED_LOCALES, useI18n } from './lib/i18n';
import {
  getRouteForLegalTab,
  LEGAL_PAGE_TABS,
  LegalComplianceTab,
  resolveLegalTabFromPathname,
} from './lib/legalContent';
import { resolveReferencePoint } from './lib/locators';
import {
  clearFailedOfflineTasks,
  enqueueOfflineDeliveryTask,
  isLikelyNetworkError,
  isOfflinePendingUrl,
  listOfflineDeliveryTasks,
  OfflineDeliveryTask,
  removeOfflineDeliveryTask,
  resolveAndUploadOfflinePod,
  subscribeOfflineQueue,
  updateOfflineDeliveryTask,
} from './lib/offlineSyncQueue';
import { useOnlineStatus } from './lib/usePWAInstall';
import {
  buildTradePriceRecordFromOrder,
  computeMarketPricingIntelligence,
  fetchLivePiFiatRates,
  fetchRegionalWeather,
  fetchServerMarketPriceHistory,
  GLOBAL_WEATHER_HUBS,
  WeatherSnapshot,
} from './lib/marketNews';
import {
  authenticateWithPi,
  clearPiAuthState,
  executePiA2uSettlement,
  fetchPiServerConfig,
  initPiSdk,
  isPiBrowserAvailable,
  PiA2uDirection,
  PiCheckoutStage,
  settleOrderWithPi,
  shareWithPiNetwork,
  verifyOrderEscrowFunding,
} from './lib/piSdk';
import {
  clearNotificationHistory,
  dispatchTradeLifecycleNotification,
  evaluateAlertsNowOnServer,
  fetchNotificationHistory,
  fetchPushPreferences,
  fetchPushServerConfig,
  getActiveBrowserPushSubscription,
  getBrowserPushPermission,
  isWebPushSupported,
  registerServerPushSubscription,
  savePushPreferences,
  sendServerTestNotification,
  subscribeBrowserToWebPush,
  syncAlertsAndMarketToServer,
  TradeLifecycleEventPayload,
  unregisterServerPushSubscription,
  unsubscribeBrowserFromWebPush,
} from './lib/pushNotifications';
import { ParsedOrderQr } from './lib/qrPayload';
import {
  buildReviewIdForOrder,
  findPartnerForOrderDistributor,
  getDistributorReviewsForPartner,
  resolveDistributorIdForOrder,
} from './lib/reviews';
import { sanitizeBatchId } from './lib/sanitize';
import {
  DispatchMetadataInput,
  isColdChainReadingBreached,
  LogTrackingEventInput,
  resolveColdChainThresholds,
} from './lib/shipmentTracking';
import {
  AdminPiReadiness,
  BLUEPRINT_LIMITS,
  CartItem,
  ChatContextType,
  ChatMessage,
  ChatThread,
  CropCategory,
  DistributorReview,
  FOOD_CATEGORIES,
  FoodCategory,
  getMarketplaceSection,
  HarvestListing,
  ListingStatus,
  LivePiFiatRates,
  LogisticsMode,
  MARKETPLACE_SECTIONS,
  MarketplaceSection,
  MediaAttachment,
  ModerationReport,
  ModerationReportAction,
  ModerationReportReason,
  ModerationReportStatus,
  ModerationTargetType,
  NotificationDispatchLog,
  NotificationPreferences,
  PartnerType,
  PartnerVerificationStatus,
  PiUserSession,
  PriceAlertRule,
  Producer,
  PushServerConfig,
  QualityGrade,
  RegistrationRole,
  RfqQuote,
  ShipmentTrackingEvent,
  SupportTicket,
  SupportTicketStatus,
  TrackingActorRole,
  TradePriceRecord,
  UserProfile,
  UserRole,
  WholesaleOrder,
  WorkspaceTab,
} from './types';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export default function App() {
  const { locale, setLocale, t } = useI18n();
  const isOnline = useOnlineStatus();
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [offlineTasks, setOfflineTasks] = useState<OfflineDeliveryTask[]>([]);
  const [offlineSyncing, setOfflineSyncing] = useState(false);
  const syncingQueueRef = useRef(false);
  const flushOfflineQueueRef = useRef<(targetTaskId?: string) => Promise<void>>(async () => {});

  const [dbListings, setDbListings] = useState<HarvestListing[]>([]);
  const [myDbListings, setMyDbListings] = useState<HarvestListing[]>([]);
  const [listingsLoaded, setListingsLoaded] = useState(false);
  const [dbProducers, setDbProducers] = useState<Producer[]>([]);
  const [producersLoaded, setProducersLoaded] = useState(false);

  const [buyerOrders, setBuyerOrders] = useState<WholesaleOrder[]>([]);
  const [farmerOrders, setFarmerOrders] = useState<WholesaleOrder[]>([]);
  const [distributorOrders, setDistributorOrders] = useState<WholesaleOrder[]>([]);
  const [piServerOrders, setPiServerOrders] = useState<WholesaleOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<WorkspaceTab>(() => {
    if (resolveLegalTabFromPathname(window.location.pathname)) return 'legal';
    const hash = window.location.hash.toLowerCase();
    if (window.location.pathname === '/admin' || hash === '#admin') return 'admin';
    if (hash === '#orders') return 'orders';
    if (hash === '#network' || hash === '#chats') return 'network';
    if (hash === '#news') return 'news';
    if (hash === '#accounts' || hash === '#account') return 'accounts';
    return 'trade';
  });
  const [legalPageTab, setLegalPageTab] = useState<LegalComplianceTab>(
    () => resolveLegalTabFromPathname(window.location.pathname) || 'terms'
  );
  const [networkSubTab, setNetworkSubTab] = useState<'directory' | 'chats'>(() =>
    window.location.hash.toLowerCase() === '#chats' ? 'chats' : 'directory'
  );
  const [escrowGuideOpen, setEscrowGuideOpen] = useState(false);
  const [marketplaceViewMode, setMarketplaceViewMode] = useState<'exchange' | 'my_listings'>('exchange');
  const [searchTerm, setSearchTerm] = useState('');
  const [marketplaceSectionFilter, setMarketplaceSectionFilter] = useState<'all' | MarketplaceSection>('all');
  const [categoryFilter, setCategoryFilter] = useState<'All' | FoodCategory>('All');
  const [gradeFilter, setGradeFilter] = useState<'All' | QualityGrade>('All');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedLot, setSelectedLot] = useState<HarvestListing | null>(null);
  const [manifestOpen, setManifestOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [modalInitialRole, setModalInitialRole] = useState<RegistrationRole>('farmer');
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [editingListing, setEditingListing] = useState<HarvestListing | null>(null);
  const [escrowOrderId, setEscrowOrderId] = useState<string | null>(null);
  const [pendingEscrowOrder, setPendingEscrowOrder] = useState<WholesaleOrder | null>(null);
  const [qrOrderTarget, setQrOrderTarget] = useState<WholesaleOrder | null>(null);
  const [exportDocsOrder, setExportDocsOrder] = useState<WholesaleOrder | null>(null);
  const [exportDocsBatch, setExportDocsBatch] = useState<ExportDocsBatch | null>(null);
  const [orderScannerOpen, setOrderScannerOpen] = useState(false);
  const [scannedOrderQr, setScannedOrderQr] = useState<ParsedOrderQr | null>(null);
  const [activeOrderTrackingEvents, setActiveOrderTrackingEvents] = useState<ShipmentTrackingEvent[]>([]);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [localTrackingByOrderId, setLocalTrackingByOrderId] = useState<
    Record<string, ShipmentTrackingEvent[]>
  >({});

  const [piSession, setPiSession] = useState<PiUserSession | null>(null);
  const [piBrowserDetected, setPiBrowserDetected] = useState(false);
  const [piServerConfigured, setPiServerConfigured] = useState(false);
  const [piA2uWalletConfigured, setPiA2uWalletConfigured] = useState(false);
  const [piValidationKeyConfigured, setPiValidationKeyConfigured] = useState(false);
  const [piAppValidationConfigured, setPiAppValidationConfigured] = useState(false);
  const [piDataDirExplicit, setPiDataDirExplicit] = useState(false);
  const piSandboxMode = false;
  const [piConfigReady, setPiConfigReady] = useState<boolean>(true);
  const effectiveUid = authUser?.uid || piSession?.uid || null;
  const isAnySignedIn = Boolean(authUser || piSession);
  const piNetworkTitle = 'Pi Mainnet';
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  const [localPiProducers, setLocalPiProducers] = useState<Producer[]>([]);
  const [serverPiProducers, setServerPiProducers] = useState<Producer[]>([]);
  const [localPiListings, setLocalPiListings] = useState<HarvestListing[]>([]);
  const [serverPiListings, setServerPiListings] = useState<HarvestListing[]>([]);
  const [myServerPiListings, setMyServerPiListings] = useState<HarvestListing[]>([]);
  const [localPiOrders, setLocalPiOrders] = useState<WholesaleOrder[]>([]);
  const [localPiAlerts, setLocalPiAlerts] = useState<PriceAlertRule[]>([]);
  const [piServerAlerts, setPiServerAlerts] = useState<PriceAlertRule[]>([]);

  const [priceAlerts, setPriceAlerts] = useState<PriceAlertRule[]>([]);
  const [selectedWeatherHubId, setSelectedWeatherHubId] = useState<string>(GLOBAL_WEATHER_HUBS[0].id);
  const [weatherSnapshot, setWeatherSnapshot] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherRefreshNonce, setWeatherRefreshNonce] = useState(0);

  const [pushConfig, setPushConfig] = useState<PushServerConfig | null>(null);
  const [pushSupported] = useState<boolean>(() => isWebPushSupported());
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserPushPermission()
  );
  const [browserPushSubscribed, setBrowserPushSubscribed] = useState(false);
  const [serverPushCount, setServerPushCount] = useState(0);
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences | null>(null);
  const [notificationLogs, setNotificationLogs] = useState<NotificationDispatchLog[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  const [chatsA, setChatsA] = useState<ChatThread[]>([]);
  const [chatsB, setChatsB] = useState<ChatThread[]>([]);
  const [piServerChats, setPiServerChats] = useState<ChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeChatMessages, setActiveChatMessages] = useState<ChatMessage[]>([]);
  const [chatMessagesLoading, setChatMessagesLoading] = useState(false);
  const [chatQuotePrefill, setChatQuotePrefill] = useState<{
    listingId?: string;
    quantityKg?: number;
    nonce: number;
  } | null>(null);
  const activeChatIdRef = useRef<string | null>(null);
  activeChatIdRef.current = activeChatId;

  const [dbReviews, setDbReviews] = useState<DistributorReview[]>([]);
  const [serverPiReviews, setServerPiReviews] = useState<DistributorReview[]>([]);
  const [localPiReviews, setLocalPiReviews] = useState<DistributorReview[]>([]);
  const [reviewTargetOrder, setReviewTargetOrder] = useState<WholesaleOrder | null>(null);
  const [viewReviewsPartner, setViewReviewsPartner] = useState<Producer | null>(null);

  const [dbPriceHistory, setDbPriceHistory] = useState<TradePriceRecord[]>([]);
  const [serverPriceHistory, setServerPriceHistory] = useState<TradePriceRecord[]>([]);
  const [livePiRates, setLivePiRates] = useState<LivePiFiatRates | null>(null);
  const [liveRatesLoading, setLiveRatesLoading] = useState(false);

  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [serverAdminGranted, setServerAdminGranted] = useState(false);
  const [adminDbProducers, setAdminDbProducers] = useState<Producer[]>([]);
  const [adminDbDisputedOrders, setAdminDbDisputedOrders] = useState<WholesaleOrder[]>([]);
  const [adminDbReports, setAdminDbReports] = useState<ModerationReport[]>([]);
  const [adminPiProducers, setAdminPiProducers] = useState<Producer[]>([]);
  const [adminPiDisputedOrders, setAdminPiDisputedOrders] = useState<WholesaleOrder[]>([]);
  const [adminPiReports, setAdminPiReports] = useState<ModerationReport[]>([]);
  const [adminSupportTickets, setAdminSupportTickets] = useState<SupportTicket[]>([]);
  const [adminPiReadiness, setAdminPiReadiness] = useState<AdminPiReadiness | null>(null);
  const [adminQueueLoading, setAdminQueueLoading] = useState(false);

  const [legalModalTab, setLegalModalTab] = useState<LegalComplianceTab | null>(null);
  const [supportEmail, setSupportEmail] = useState('support@agripi.exchange');
  const [reportTarget, setReportTarget] = useState<ReportTargetSpec | null>(null);

  const [mapsApiKey, setMapsApiKey] = useState<string>(() => {
    const raw = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
    const trimmed = raw.trim();
    return trimmed && trimmed !== 'MY_GOOGLE_MAPS_API_KEY' ? trimmed : '';
  });
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const backfilledTradeOrderIdsRef = useRef<Set<string>>(new Set());

  // Google Maps quota listener & server runtime API key fallback
  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);

    if (!mapsApiKey) {
      void fetch('/api/maps/config')
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { apiKey?: string } | null) => {
          if (data?.apiKey && data.apiKey !== 'MY_GOOGLE_MAPS_API_KEY') {
            setMapsApiKey(data.apiKey);
          }
        })
        .catch(() => {
          // Ignore network error if offline
        });
    }

    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, [mapsApiKey]);

  useEffect(() => {
    const syncRouteToTab = () => {
      const legalTab = resolveLegalTabFromPathname(window.location.pathname);
      if (legalTab) {
        setLegalPageTab(legalTab);
        setActiveWorkspaceTab('legal');
        return;
      }
      const hash = window.location.hash.toLowerCase();
      if (window.location.pathname === '/admin' || hash === '#admin') {
        setActiveWorkspaceTab('admin');
      } else if (hash === '#orders') {
        setActiveWorkspaceTab('orders');
      } else if (hash === '#network' || hash === '#chats') {
        setActiveWorkspaceTab('network');
        if (hash === '#chats') setNetworkSubTab('chats');
      } else if (hash === '#news') {
        setActiveWorkspaceTab('news');
      } else if (hash === '#accounts' || hash === '#account') {
        setActiveWorkspaceTab('accounts');
      } else if (hash === '#trade') {
        setActiveWorkspaceTab('trade');
      } else {
        setActiveWorkspaceTab((prev) => (prev === 'legal' ? 'trade' : prev));
      }
    };
    window.addEventListener('popstate', syncRouteToTab);
    window.addEventListener('hashchange', syncRouteToTab);
    return () => {
      window.removeEventListener('popstate', syncRouteToTab);
      window.removeEventListener('hashchange', syncRouteToTab);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/support-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { supportEmail?: string } | null) => {
        if (!cancelled && typeof data?.supportEmail === 'string' && data.supportEmail.includes('@')) {
          setSupportEmail(data.supportEmail);
        }
      })
      .catch(() => {
        // Fallback default support email
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Detect Pi Host & initialize SDK only when inside Pi Browser (strictly Pi Mainnet)
  useEffect(() => {
    const checkPi = () => {
      const detected = isPiBrowserAvailable();
      setPiBrowserDetected(detected);
      if (piConfigReady && detected) {
        void initPiSdk();
      }
    };
    checkPi();
    const timerA = window.setTimeout(checkPi, 600);
    const timerB = window.setTimeout(checkPi, 1500);
    return () => {
      window.clearTimeout(timerA);
      window.clearTimeout(timerB);
    };
  }, [piConfigReady]);

  useEffect(() => {
    void fetchPiServerConfig().then((cfg) => {
      setPiServerConfigured(cfg.serverKeyConfigured);
      setPiA2uWalletConfigured(Boolean(cfg.a2uWalletConfigured));
      setPiValidationKeyConfigured(Boolean(cfg.validationKeyConfigured));
      setPiAppValidationConfigured(Boolean(cfg.appStudioValidationConfigured));
      setPiDataDirExplicit(Boolean(cfg.dataDirExplicit));
      setPiConfigReady(true);
    });
  }, []);

  // Auth listener (in Pi System Sandbox, clear any previously cached auto sign-in on launch first)
  useEffect(() => {
    let active = true;
    let unsub: (() => void) | null = null;

    const initAuth = async () => {
      const clearedSandbox = await clearAutoSignInInSandbox();
      if (!active) return;
      if (clearedSandbox) {
        clearPiAuthState();
        setPiSession(null);
      }
      unsub = onAuthStateChanged(auth, (user) => {
        if (!active) return;
        setAuthUser(user);
        setAuthReady(true);
        if (!user) {
          setUserProfile(null);
          setMyDbListings([]);
          setBuyerOrders([]);
          setFarmerOrders([]);
          setDistributorOrders([]);
          setPriceAlerts([]);
          setChatsA([]);
          setChatsB([]);
          setActiveChatMessages([]);
        }
      });
    };

    void initAuth();
    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, []);

  // Public Harvest Listings listener (includes active and recently sold-out lots)
  useEffect(() => {
    const q = query(collection(db, 'listings'), where('status', 'in', ['active', 'sold_out']));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: HarvestListing[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<HarvestListing, 'id'>),
        }));
        setDbListings(rows);
        setListingsLoaded(true);
      },
      (error) => {
        setListingsLoaded(true);
        handleFirestoreError(error, OperationType.LIST, 'listings');
      }
    );
    return () => unsub();
  }, []);

  // Producer's Own Harvest Listings listener (includes active, paused, and sold_out)
  useEffect(() => {
    if (!authReady || !authUser) return;
    const q = query(collection(db, 'listings'), where('farmerId', '==', authUser.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: HarvestListing[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<HarvestListing, 'id'>),
        }));
        setMyDbListings(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'listings');
      }
    );
    return () => unsub();
  }, [authReady, authUser]);

  // Public Producers & Distributors listener
  useEffect(() => {
    const q = query(collection(db, 'producers'), where('isPublic', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: Producer[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Producer, 'id'>),
        }));
        setDbProducers(rows);
        setProducersLoaded(true);
      },
      (error) => {
        setProducersLoaded(true);
        handleFirestoreError(error, OperationType.LIST, 'producers');
      }
    );
    return () => unsub();
  }, []);

  // Public Distributor Reviews listener (Firestore + Pi Sandbox backend store)
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'reviews'),
      (snap) => {
        const rows: DistributorReview[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DistributorReview, 'id'>),
        }));
        setDbReviews(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'reviews');
      }
    );
    return () => unsub();
  }, []);

  // Public Settled Trade Price History listener (Firestore zero-PII ledger)
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'marketPriceHistory'),
      (snap) => {
        const rows: TradePriceRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TradePriceRecord, 'id'>),
        }));
        setDbPriceHistory(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'marketPriceHistory');
      }
    );
    return () => unsub();
  }, []);

  const refreshLivePiRates = async (forceRefresh = false) => {
    setLiveRatesLoading(true);
    try {
      const latest = await fetchLivePiFiatRates(forceRefresh);
      setLivePiRates(latest);
    } catch {
      // Non-fatal; retains cached or existing rate state
    } finally {
      setLiveRatesLoading(false);
    }
  };

  const refreshServerPriceHistory = async () => {
    try {
      const trades = await fetchServerMarketPriceHistory(90);
      setServerPriceHistory(trades);
    } catch {
      // Offline or local-only fallback
    }
  };

  useEffect(() => {
    void refreshLivePiRates(false);
    void refreshServerPriceHistory();
  }, []);

  const isBootstrapAdmin = Boolean(
    authUser?.emailVerified && authUser.email?.toLowerCase() === 'abassgalakanje@gmail.com'
  );
  const isAdmin =
    isBootstrapAdmin ||
    Boolean(authUser?.emailVerified && hasAdminDoc) ||
    serverAdminGranted;

  useEffect(() => {
    let cancelled = false;
    if (!authReady) return;

    if (!authUser && (!piSession || !piSession.verifiedByServer)) {
      setHasAdminDoc(false);
      setServerAdminGranted(false);
      return;
    }

    if (authUser && authUser.emailVerified) {
      void getDoc(doc(db, 'admins', authUser.uid))
        .then((snap) => {
          if (!cancelled) {
            setHasAdminDoc(snap.exists());
          }
        })
        .catch(() => {
          if (!cancelled) {
            setHasAdminDoc(false);
          }
        });
    } else {
      setHasAdminDoc(false);
    }

    void getUploadAuthTokens()
      .then((tokens) => {
        if (!tokens?.authToken) {
          if (!cancelled) setServerAdminGranted(false);
          return null;
        }
        const headers: Record<string, string> = {
          Authorization: `Bearer ${tokens.authToken}`,
        };
        if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;
        return fetch('/api/admin/status', { headers });
      })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data: { isAdmin?: boolean } | null) => {
        if (!cancelled) {
          setServerAdminGranted(Boolean(data?.isAdmin));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setServerAdminGranted(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, authUser, piSession?.uid, piSession?.verifiedByServer]);

  const fetchPiAdminQueue = async () => {
    if (!isAdmin) return;
    setAdminQueueLoading(true);
    try {
      const tokens = await getUploadAuthTokens();
      if (!tokens?.authToken) return;
      const headers: Record<string, string> = {
        Authorization: `Bearer ${tokens.authToken}`,
      };
      if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;
      const res = await fetch('/api/admin/queue', { headers });
      if (!res.ok) return;
      const payload = (await res.json().catch(() => null)) as {
        producers?: Producer[];
        disputedOrders?: WholesaleOrder[];
        reports?: ModerationReport[];
        supportTickets?: SupportTicket[];
        piReadiness?: AdminPiReadiness;
      } | null;
      if (Array.isArray(payload?.producers)) {
        setAdminPiProducers(payload.producers);
      }
      if (Array.isArray(payload?.disputedOrders)) {
        setAdminPiDisputedOrders(payload.disputedOrders);
      }
      if (Array.isArray(payload?.reports)) {
        setAdminPiReports(payload.reports);
      }
      if (Array.isArray(payload?.supportTickets)) {
        setAdminSupportTickets(payload.supportTickets);
      }
      if (payload?.piReadiness) {
        setAdminPiReadiness(payload.piReadiness);
        setPiServerConfigured(payload.piReadiness.serverKeyConfigured);
        setPiA2uWalletConfigured(Boolean(payload.piReadiness.a2uWalletConfigured));
        setPiValidationKeyConfigured(Boolean(payload.piReadiness.validationKeyConfigured));
      }
    } finally {
      setAdminQueueLoading(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) {
      setAdminDbProducers([]);
      setAdminDbDisputedOrders([]);
      setAdminDbReports([]);
      setAdminPiProducers([]);
      setAdminPiDisputedOrders([]);
      setAdminPiReports([]);
      setAdminSupportTickets([]);
      setAdminPiReadiness(null);
      setAdminQueueLoading(false);
      return;
    }

    void fetchPiAdminQueue();

    if (!authReady || !authUser || !isBootstrapAdmin) {
      return;
    }

    const unsubAdminProducers = onSnapshot(
      collection(db, 'producers'),
      (snap) => {
        const rows: Producer[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Producer, 'id'>),
        }));
        setAdminDbProducers(rows);
      },
      () => {
        setAdminDbProducers([]);
      }
    );

    const disputedQ = query(collection(db, 'orders'), where('status', '==', 'disputed'));
    const unsubAdminDisputed = onSnapshot(
      disputedQ,
      (snap) => {
        const rows: WholesaleOrder[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WholesaleOrder, 'id'>),
        }));
        setAdminDbDisputedOrders(rows);
      },
      () => {
        setAdminDbDisputedOrders([]);
      }
    );

    const unsubAdminReports = onSnapshot(
      collection(db, 'moderationReports'),
      (snap) => {
        const rows: ModerationReport[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ModerationReport, 'id'>),
        }));
        setAdminDbReports(rows);
      },
      () => {
        setAdminDbReports([]);
      }
    );

    return () => {
      unsubAdminProducers();
      unsubAdminDisputed();
      unsubAdminReports();
    };
  }, [isAdmin, isBootstrapAdmin, authReady, authUser]);

  // Register PWA Service Worker for app-shell caching & Background Sync + subscribe to offline queue
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const unsubQueue = subscribeOfflineQueue((tasks) => {
      setOfflineTasks(tasks);
    });

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'AGRIPI_RUN_OFFLINE_SYNC') {
        void flushOfflineQueueRef.current();
      }
    };

    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Ignore registration errors in restricted previews
      });
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      unsubQueue();
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/reviews')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { reviews?: DistributorReview[] } | null) => {
        if (!cancelled && Array.isArray(data?.reviews)) {
          setServerPiReviews(data.reviews);
        }
      })
      .catch(() => {
        // Offline or preview fallback
      });
    void fetch('/api/listings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { listings?: HarvestListing[] } | null) => {
        if (!cancelled && Array.isArray(data?.listings)) {
          setServerPiListings(data.listings);
        }
      })
      .catch(() => {
        // Offline or preview fallback
      });
    void getUploadAuthTokens()
      .then((tokens) => {
        const headers: Record<string, string> = {};
        if (tokens?.authToken) headers.Authorization = `Bearer ${tokens.authToken}`;
        if (tokens?.piToken) headers['X-Pi-Token'] = tokens.piToken;
        return fetch('/api/producers', { headers });
      })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { producers?: Producer[] } | null) => {
        if (!cancelled && Array.isArray(data?.producers)) {
          setServerPiProducers(data.producers);
        }
      })
      .catch(() => {
        // Offline or preview fallback
      });
    if (piSession && piSession.verifiedByServer) {
      void getUploadAuthTokens()
        .then((tokens) => {
          if (!tokens?.authToken) return null;
          const headers: Record<string, string> = {
            Authorization: `Bearer ${tokens.authToken}`,
          };
          if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;
          return fetch('/api/listings/mine', { headers });
        })
        .then((res) => (res && res.ok ? res.json() : null))
        .then((data: { listings?: HarvestListing[] } | null) => {
          if (!cancelled && Array.isArray(data?.listings)) {
            setMyServerPiListings(data.listings);
          }
        })
        .catch(() => {
          // Offline or transient error
        });
    } else {
      setMyServerPiListings([]);
    }
    return () => {
      cancelled = true;
    };
  }, [piSession, authUser?.uid]);

  // Authenticated User Profile listener
  useEffect(() => {
    if (!authReady || !authUser) return;
    const profileRef = doc(db, 'users', authUser.uid);
    const unsub = onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        } else {
          setUserProfile(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${authUser.uid}`);
      }
    );
    return () => unsub();
  }, [authReady, authUser]);

  // Authenticated Orders listeners (buyer, farmer, and assigned distributor views)
  useEffect(() => {
    if (!authReady || !authUser) return;
    setOrdersLoading(true);

    const buyerQ = query(collection(db, 'orders'), where('buyerId', '==', authUser.uid));
    const farmerQ = query(collection(db, 'orders'), where('farmerId', '==', authUser.uid));
    const distributorQ = query(
      collection(db, 'orders'),
      where('distributorOwnerId', '==', authUser.uid)
    );

    const unsubBuyer = onSnapshot(
      buyerQ,
      (snap) => {
        setBuyerOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WholesaleOrder, 'id'>),
          }))
        );
        setOrdersLoading(false);
      },
      (error) => {
        setOrdersLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    const unsubFarmer = onSnapshot(
      farmerQ,
      (snap) => {
        setFarmerOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WholesaleOrder, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    const unsubDistributor = onSnapshot(
      distributorQ,
      (snap) => {
        setDistributorOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WholesaleOrder, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    return () => {
      unsubBuyer();
      unsubFarmer();
      unsubDistributor();
    };
  }, [authReady, authUser]);

  // Standalone Pi Browser / Sandbox User Profile listener (backed by /api/pi/profile)
  useEffect(() => {
    if (authUser || !piSession || !piSession.verifiedByServer) return;
    const token = piSession.chatToken || piSession.accessToken;
    if (!token) return;

    let cancelled = false;
    void fetch('/api/pi/profile', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { profile?: UserProfile | null } | null) => {
        if (!cancelled && data?.profile) {
          setUserProfile((prev) => prev || data.profile!);
        }
      })
      .catch(() => {
        // Offline or preview fallback
      });

    return () => {
      cancelled = true;
    };
  }, [authUser, piSession]);

  // Pi Server Orders listener (backed by /api/orders, bridged across Pi & Google accounts)
  useEffect(() => {
    if (!piSession || !piSession.verifiedByServer) {
      setPiServerOrders([]);
      return;
    }

    let cancelled = false;
    void getUploadAuthTokens()
      .then((tokens) => {
        if (!tokens?.authToken) return null;
        const headers: Record<string, string> = {
          Authorization: `Bearer ${tokens.authToken}`,
        };
        if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;
        return fetch('/api/orders', { headers });
      })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data: { orders?: WholesaleOrder[] } | null) => {
        if (!cancelled && Array.isArray(data?.orders)) {
          setPiServerOrders(data.orders);
        }
      })
      .catch(() => {
        // Offline or transient error
      });

    return () => {
      cancelled = true;
    };
  }, [authUser?.uid, piSession]);

  // Standalone Pi Browser Price Alerts listener (backed by /api/alerts)
  useEffect(() => {
    if (authUser || !piSession || !piSession.verifiedByServer) return;
    const token = piSession.chatToken || piSession.accessToken;
    if (!token) return;

    let cancelled = false;
    void fetch('/api/alerts', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { alerts?: PriceAlertRule[] } | null) => {
        if (!cancelled && Array.isArray(data?.alerts)) {
          setPiServerAlerts(data.alerts);
        }
      })
      .catch(() => {
        // Offline or local-only fallback
      });

    return () => {
      cancelled = true;
    };
  }, [authUser, piSession]);

  // Authenticated User Market Price Alerts listener
  useEffect(() => {
    if (!authReady || !authUser) return;
    const alertsQ = query(collection(db, 'priceAlerts'), where('ownerId', '==', authUser.uid));
    const unsub = onSnapshot(
      alertsQ,
      (snap) => {
        setPriceAlerts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PriceAlertRule, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'priceAlerts');
      }
    );
    return () => unsub();
  }, [authReady, authUser]);

  // Authenticated User Firestore Chat Threads listener
  useEffect(() => {
    if (!authReady || !authUser) return;

    const qA = query(collection(db, 'chats'), where('participantAId', '==', authUser.uid));
    const qB = query(collection(db, 'chats'), where('participantBId', '==', authUser.uid));

    const unsubA = onSnapshot(
      qA,
      (snap) => {
        setChatsA(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatThread, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'chats');
      }
    );

    const unsubB = onSnapshot(
      qB,
      (snap) => {
        setChatsB(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatThread, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'chats');
      }
    );

    return () => {
      unsubA();
      unsubB();
    };
  }, [authReady, authUser]);

  // Real-time Server Chat Stream for standalone Pi Sandbox / Pi Browser sessions
  useEffect(() => {
    if (authUser || !piSession) return;
    const token = piSession.chatToken || piSession.accessToken;
    if (!token) return;

    const abortController = new AbortController();

    void fetch('/api/chats', {
      headers: { Authorization: `Bearer ${token}` },
      signal: abortController.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { threads?: ChatThread[] } | null) => {
        if (data?.threads) {
          setPiServerChats(data.threads);
        }
      })
      .catch(() => {
        // Non-blocking initial load
      });

    const connectStream = async () => {
      try {
        const res = await fetch('/api/chats/stream', {
          headers: { Authorization: `Bearer ${token}` },
          signal: abortController.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!abortController.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            let eventName = 'message';
            let dataStr = '';
            for (const line of frame.split('\n')) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataStr += line.slice(5).trim();
              }
            }
            if (!dataStr) continue;
            try {
              const parsed = JSON.parse(dataStr);
              if (eventName === 'thread_updated' && parsed?.id) {
                const updatedThread = parsed as ChatThread;
                setPiServerChats((prev) => {
                  const rest = prev.filter((t) => t.id !== updatedThread.id);
                  return [updatedThread, ...rest].sort(
                    (a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0)
                  );
                });
              } else if (eventName === 'message_created' && parsed?.id) {
                const incomingMsg = parsed as ChatMessage;
                if (incomingMsg.chatId === activeChatIdRef.current) {
                  setActiveChatMessages((prev) => {
                    if (prev.some((m) => m.id === incomingMsg.id)) return prev;
                    return [...prev, incomingMsg].sort(
                      (a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0)
                    );
                  });
                }
              } else if (eventName === 'message_updated' && parsed?.id) {
                const updatedMsg = parsed as ChatMessage;
                if (updatedMsg.chatId === activeChatIdRef.current) {
                  setActiveChatMessages((prev) =>
                    prev.map((m) => (m.id === updatedMsg.id ? updatedMsg : m))
                  );
                }
              }
            } catch {
              // Ignore malformed SSE frame
            }
          }
        }
      } catch {
        // Closed on unmount or sign out
      }
    };

    void connectStream();
    return () => abortController.abort();
  }, [authUser, piSession]);

  // Regional agricultural weather forecast fetch
  const selectedWeatherCoordinates = useMemo(() => {
    if (selectedWeatherHubId === 'my-location' && userProfile) {
      if (
        typeof userProfile.latitude === 'number' &&
        typeof userProfile.longitude === 'number' &&
        Number.isFinite(userProfile.latitude) &&
        Number.isFinite(userProfile.longitude)
      ) {
        return {
          latitude: userProfile.latitude,
          longitude: userProfile.longitude,
          regionName: userProfile.region,
        };
      }
      if (userProfile.ghanaPostGps) {
        const resolved = resolveReferencePoint(userProfile.ghanaPostGps);
        if (resolved) {
          return {
            latitude: resolved.latitude,
            longitude: resolved.longitude,
            regionName: userProfile.region,
          };
        }
      }
    }
    const hub = GLOBAL_WEATHER_HUBS.find((h) => h.id === selectedWeatherHubId) || GLOBAL_WEATHER_HUBS[0];
    return {
      latitude: hub.latitude,
      longitude: hub.longitude,
      regionName: hub.label,
    };
  }, [selectedWeatherHubId, userProfile]);

  useEffect(() => {
    let cancelled = false;
    setWeatherLoading(true);
    setWeatherError(null);
    void fetchRegionalWeather(
      selectedWeatherCoordinates.latitude,
      selectedWeatherCoordinates.longitude
    )
      .then((snap) => {
        if (!cancelled) {
          setWeatherSnapshot(snap);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setWeatherError(err instanceof Error ? err.message : 'Unable to fetch weather forecast.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setWeatherLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    selectedWeatherCoordinates.latitude,
    selectedWeatherCoordinates.longitude,
    weatherRefreshNonce,
  ]);

  const activeListings = useMemo(() => {
    const customMap = new Map<string, HarvestListing>();
    for (const item of [
      ...dbListings,
      ...myDbListings,
      ...serverPiListings,
      ...myServerPiListings,
      ...localPiListings,
    ]) {
      customMap.set(item.id, item);
    }
    return Array.from(customMap.values()).filter((l) => l.status !== 'paused');
  }, [localPiListings, serverPiListings, myServerPiListings, dbListings, myDbListings]);

  const myListings = useMemo(() => {
    const ownerUid = authUser?.uid || piSession?.uid;
    if (!ownerUid) return [];
    const map = new Map<string, HarvestListing>();
    for (const item of [
      ...dbListings,
      ...myDbListings,
      ...serverPiListings,
      ...myServerPiListings,
      ...localPiListings,
    ]) {
      if (item.farmerId === ownerUid) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  }, [authUser, piSession, dbListings, myDbListings, serverPiListings, myServerPiListings, localPiListings]);

  const resolvedSelectedLot = useMemo(() => {
    if (!selectedLot) return null;
    return activeListings.find((l) => l.id === selectedLot.id) || selectedLot;
  }, [selectedLot, activeListings]);

  useEffect(() => {
    setCart((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const nextCart: CartItem[] = [];
      for (const item of prev) {
        const live = activeListings.find((l) => l.id === item.listing.id);
        if (!live) {
          if (listingsLoaded) {
            changed = true;
            continue;
          }
          nextCart.push(item);
          continue;
        }
        if (live.status !== 'active' || live.availableKg <= 0) {
          changed = true;
          continue;
        }
        const clampedQty = Math.min(live.availableKg, item.quantityKg);
        if (
          live !== item.listing ||
          clampedQty !== item.quantityKg
        ) {
          changed = true;
          nextCart.push({ listing: live, quantityKg: clampedQty });
        } else {
          nextCart.push(item);
        }
      }
      return changed ? nextCart : prev;
    });
  }, [activeListings, listingsLoaded]);

  const activeProducers = useMemo(() => {
    const map = new Map<string, Producer>();
    for (const item of [...dbProducers, ...serverPiProducers, ...localPiProducers]) {
      map.set(item.id, item);
    }
    return Array.from(map.values());
  }, [localPiProducers, serverPiProducers, dbProducers]);

  const myPartnerRecord = useMemo(() => {
    const uidCandidates = new Set(
      [authUser?.uid, piSession?.uid, userProfile?.uid, userProfile?.piUid].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0
      )
    );
    if (uidCandidates.size === 0) return null;
    return activeProducers.find((p) => uidCandidates.has(p.ownerId)) || null;
  }, [activeProducers, authUser?.uid, piSession?.uid, userProfile?.uid, userProfile?.piUid]);

  const adminQueuePartners = useMemo<AdminQueuePartner[]>(() => {
    const map = new Map<string, AdminQueuePartner>();
    const cloudSource = adminDbProducers.length > 0 ? adminDbProducers : dbProducers;
    for (const item of cloudSource) {
      map.set(`cloud:${item.id}`, { ...item, ledgerSource: 'cloud' });
    }
    for (const item of [...serverPiProducers, ...adminPiProducers]) {
      map.set(`pi_server:${item.id}`, { ...item, ledgerSource: 'pi_server' });
    }
    return Array.from(map.values());
  }, [adminDbProducers, dbProducers, serverPiProducers, adminPiProducers]);

  const adminQueueDisputedOrders = useMemo<AdminQueueDispute[]>(() => {
    const map = new Map<string, AdminQueueDispute>();
    const cloudDisputes = [
      ...buyerOrders,
      ...farmerOrders,
      ...distributorOrders,
      ...adminDbDisputedOrders,
    ].filter((o) => o.status === 'disputed');
    for (const o of cloudDisputes) {
      map.set(`cloud:${o.id}`, { ...o, ledgerSource: 'cloud' });
    }
    for (const o of [...piServerOrders, ...adminPiDisputedOrders].filter(
      (item) => item.status === 'disputed'
    )) {
      map.set(`pi_server:${o.id}`, { ...o, ledgerSource: 'pi_server' });
    }
    return Array.from(map.values());
  }, [
    buyerOrders,
    farmerOrders,
    distributorOrders,
    adminDbDisputedOrders,
    piServerOrders,
    adminPiDisputedOrders,
  ]);

  const adminQueueReports = useMemo<AdminQueueReport[]>(() => {
    const map = new Map<string, AdminQueueReport>();
    for (const r of adminDbReports) {
      map.set(`cloud:${r.id}`, { ...r, ledgerSource: 'cloud' });
    }
    for (const r of adminPiReports) {
      map.set(`pi_server:${r.id}`, { ...r, ledgerSource: 'pi_server' });
    }
    return Array.from(map.values());
  }, [adminDbReports, adminPiReports]);

  const adminQueueCount = useMemo(() => {
    if (!isAdmin) return 0;
    const pendingOrRejected = adminQueuePartners.filter(
      (p) => p.verificationStatus === 'pending' || p.verificationStatus === 'rejected'
    ).length;
    const openReports = adminQueueReports.filter((r) => r.status === 'open').length;
    const openSupport = adminSupportTickets.filter((t) => t.status === 'open').length;
    return pendingOrRejected + adminQueueDisputedOrders.length + openReports + openSupport;
  }, [isAdmin, adminQueuePartners, adminQueueDisputedOrders, adminQueueReports, adminSupportTickets]);

  const effectivePriceAlerts = useMemo(() => {
    if (authUser) return priceAlerts;
    const map = new Map<string, PriceAlertRule>();
    for (const rule of [...piServerAlerts, ...localPiAlerts]) {
      map.set(rule.id, rule);
    }
    return Array.from(map.values());
  }, [authUser, priceAlerts, piServerAlerts, localPiAlerts]);

  const distributors = useMemo(
    () => activeProducers.filter((p) => p.partnerType === 'distributor'),
    [activeProducers]
  );

  const triggeredAlertCount = useMemo(() => {
    return computeMarketPricingIntelligence(
      activeListings,
      effectivePriceAlerts,
      weatherSnapshot,
      selectedWeatherCoordinates.regionName
    ).triggeredAlertCount;
  }, [activeListings, effectivePriceAlerts, weatherSnapshot, selectedWeatherCoordinates.regionName]);

  const sectionCounts = useMemo(() => {
    const counts: Record<'all' | MarketplaceSection, number> = {
      all: activeListings.length,
      foods: 0,
      finished_products: 0,
      farm_inputs: 0,
    };
    for (const lot of activeListings) {
      counts[getMarketplaceSection(lot.category)] += 1;
    }
    return counts;
  }, [activeListings]);

  const filteredListings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeListings.filter((lot) => {
      const sec = getMarketplaceSection(lot.category);
      if (marketplaceSectionFilter !== 'all' && sec !== marketplaceSectionFilter) return false;
      if (categoryFilter !== 'All' && lot.category !== categoryFilter) return false;
      if (gradeFilter !== 'All' && lot.qualityGrade !== gradeFilter) return false;
      if (!q) return true;
      return (
        lot.cropName.toLowerCase().includes(q) ||
        lot.farmName.toLowerCase().includes(q) ||
        lot.category.toLowerCase().includes(q) ||
        lot.region.toLowerCase().includes(q) ||
        (lot.ghanaPostGps && lot.ghanaPostGps.toLowerCase().includes(q)) ||
        (lot.plusCode && lot.plusCode.toLowerCase().includes(q)) ||
        (lot.landmark && lot.landmark.toLowerCase().includes(q))
      );
    });
  }, [activeListings, marketplaceSectionFilter, categoryFilter, gradeFilter, searchTerm]);

  const groupedFilteredSections = useMemo(() => {
    return MARKETPLACE_SECTIONS.map((meta) => ({
      ...meta,
      items: filteredListings.filter((lot) => getMarketplaceSection(lot.category) === meta.id),
    })).filter((group) => group.items.length > 0);
  }, [filteredListings]);

  const mergedOrders = useMemo(() => {
    const map = new Map<string, WholesaleOrder>();
    for (const o of [
      ...buyerOrders,
      ...farmerOrders,
      ...distributorOrders,
      ...piServerOrders,
      ...localPiOrders,
    ]) {
      map.set(o.id, o);
    }
    return Array.from(map.values()).sort((a, b) =>
      b.orderNumber.localeCompare(a.orderNumber)
    );
  }, [buyerOrders, farmerOrders, distributorOrders, piServerOrders, localPiOrders]);

  const mergedChats = useMemo(() => {
    const source = authUser ? [...chatsA, ...chatsB] : piServerChats;
    const map = new Map<string, ChatThread>();
    for (const thread of source) {
      map.set(thread.id, thread);
    }
    return Array.from(map.values()).sort(
      (a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0)
    );
  }, [authUser, chatsA, chatsB, piServerChats]);

  const mergedReviews = useMemo(() => {
    const map = new Map<string, DistributorReview>();
    for (const review of [...localPiReviews, ...serverPiReviews, ...dbReviews]) {
      map.set(review.id, review);
    }
    return Array.from(map.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  }, [dbReviews, serverPiReviews, localPiReviews]);

  const mergedPriceHistory = useMemo(() => {
    const map = new Map<string, TradePriceRecord>();
    for (const trade of [...serverPriceHistory, ...dbPriceHistory]) {
      map.set(trade.orderId || trade.id, trade);
    }
    return Array.from(map.values()).sort((a, b) => b.settledAtMs - a.settledAtMs);
  }, [serverPriceHistory, dbPriceHistory]);

  const recordSettledTradeToFirestore = async (
    settledOrder: WholesaleOrder,
    settledAtMsOverride?: number
  ) => {
    if (!authUser || !authUser.emailVerified) return;
    const record = buildTradePriceRecordFromOrder(
      settledOrder,
      activeListings,
      settledAtMsOverride
    );
    if (!record) return;
    if (
      dbPriceHistory.some((r) => r.orderId === record.orderId || r.id === record.id) ||
      backfilledTradeOrderIdsRef.current.has(record.orderId)
    ) {
      return;
    }
    backfilledTradeOrderIdsRef.current.add(record.orderId);
    const { id: tradeId, ...payloadFields } = record;
    try {
      await setDoc(doc(db, 'marketPriceHistory', tradeId), {
        ...payloadFields,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal: order delivery is already committed; allow retry if not yet synced
    }
  };

  useEffect(() => {
    if (!authReady || !authUser || !authUser.emailVerified) return;
    const deliveredCloudOrders = [...buyerOrders, ...farmerOrders, ...distributorOrders].filter(
      (o) =>
        o.status === 'delivered' &&
        (o.buyerId === authUser.uid ||
          o.farmerId === authUser.uid ||
          o.deliveryConfirmedByUid === authUser.uid)
    );
    for (const ord of deliveredCloudOrders) {
      if (
        !dbPriceHistory.some((r) => r.orderId === ord.id) &&
        !backfilledTradeOrderIdsRef.current.has(ord.id)
      ) {
        void recordSettledTradeToFirestore(ord);
      }
    }
  }, [authReady, authUser, buyerOrders, farmerOrders, distributorOrders, dbPriceHistory]);

  const activeChatRoleField = useMemo<'participantAId' | 'participantBId' | null>(() => {
    if (!activeChatId || !authUser) return null;
    const t = mergedChats.find((c) => c.id === activeChatId);
    if (!t) return null;
    return t.participantAId === authUser.uid ? 'participantAId' : 'participantBId';
  }, [activeChatId, authUser, mergedChats]);

  // Active Chat Messages Listener (Firestore when signed in with Firebase; REST when standalone Pi Sandbox)
  useEffect(() => {
    if (!activeChatId) {
      setActiveChatMessages([]);
      setChatMessagesLoading(false);
      return;
    }

    if (authReady && authUser) {
      if (!activeChatRoleField) {
        setActiveChatMessages([]);
        return;
      }
      setChatMessagesLoading(true);
      const msgsQ = query(
        collection(db, 'chats', activeChatId, 'messages'),
        where(activeChatRoleField, '==', authUser.uid)
      );
      const unsub = onSnapshot(
        msgsQ,
        (snap) => {
          const rows: ChatMessage[] = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ChatMessage, 'id'>),
            }))
            .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
          setActiveChatMessages(rows);
          setChatMessagesLoading(false);
        },
        (error) => {
          setChatMessagesLoading(false);
          handleFirestoreError(error, OperationType.LIST, `chats/${activeChatId}/messages`);
        }
      );
      return () => unsub();
    }

    if (!authUser && piSession) {
      const token = piSession.chatToken || piSession.accessToken;
      if (!token) return;
      let cancelled = false;
      setChatMessagesLoading(true);
      void fetch(`/api/chats/${encodeURIComponent(activeChatId)}/messages`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { messages?: ChatMessage[] } | null) => {
          if (!cancelled) {
            setActiveChatMessages(data?.messages || []);
          }
        })
        .catch(() => {
          if (!cancelled) setActiveChatMessages([]);
        })
        .finally(() => {
          if (!cancelled) setChatMessagesLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [activeChatId, authReady, authUser, piSession, activeChatRoleField]);

  const showNotice = (msg: string) => {
    setBannerNotice(msg);
    window.setTimeout(() => {
      setBannerNotice((prev) => (prev === msg ? null : prev));
    }, 6000);
  };

  // Auth & Profile Actions
  const refreshServerMarketplace = async () => {
    try {
      const [listingsRes, producersTokens] = await Promise.all([
        fetch('/api/listings'),
        getUploadAuthTokens().catch(() => null),
      ]);
      if (listingsRes.ok) {
        const data = (await listingsRes.json()) as { listings?: HarvestListing[] };
        if (Array.isArray(data.listings)) {
          setServerPiListings(data.listings);
        }
      }
      const prodHeaders: Record<string, string> = {};
      if (producersTokens?.authToken) prodHeaders.Authorization = `Bearer ${producersTokens.authToken}`;
      if (producersTokens?.piToken) prodHeaders['X-Pi-Token'] = producersTokens.piToken;
      const prodRes = await fetch('/api/producers', { headers: prodHeaders });
      if (prodRes.ok) {
        const prodData = (await prodRes.json()) as { producers?: Producer[] };
        if (Array.isArray(prodData.producers)) {
          setServerPiProducers(prodData.producers);
        }
      }
    } catch {
      // Non-blocking refresh
    }
  };

  const handlePiSignIn = async (selectedRole: RegistrationRole): Promise<PiUserSession> => {
    const authRes = await authenticateWithPi();
    const session: PiUserSession = {
      uid: authRes.user.uid,
      username: authRes.user.username,
      accessToken: authRes.accessToken,
      chatToken: authRes.chatToken,
      verifiedByServer: authRes.verifiedByServer,
      role: selectedRole,
    };
    setPiSession(session);

    if (authUser && userProfile) {
      try {
        await updateDoc(doc(db, 'users', authUser.uid), {
          piUsername: authRes.user.username,
          piUid: authRes.user.uid,
          role: selectedRole,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${authUser.uid}`);
      }
    }

    if (authUser) {
      const listingsToLink = myDbListings.filter(
        (l) => l.farmerId === authUser.uid && l.farmerPiUid !== authRes.user.uid
      );
      const ordersToLink = farmerOrders.filter(
        (o) =>
          o.farmerId === authUser.uid &&
          !['delivered', 'refunded', 'cancelled'].includes(o.status) &&
          o.farmerPiUid !== authRes.user.uid
      );
      if (listingsToLink.length > 0 || ordersToLink.length > 0) {
        try {
          const linkBatch = writeBatch(db);
          for (const lot of listingsToLink) {
            linkBatch.update(doc(db, 'listings', lot.id), {
              farmerPiUid: authRes.user.uid,
              farmerPiUsername: authRes.user.username,
              updatedAt: serverTimestamp(),
            });
          }
          for (const ord of ordersToLink) {
            linkBatch.update(doc(db, 'orders', ord.id), {
              farmerPiUid: authRes.user.uid,
              updatedAt: serverTimestamp(),
            });
          }
          await linkBatch.commit();
        } catch {
          // Non-blocking auto-link; producer can also link manually inside Escrow Contract
        }
      }
    }

    showNotice(
      `Signed in on Pi Mainnet as @${authRes.user.username}.`
    );
    return session;
  };

  const handleGoogleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      throw formatFirebaseAuthError(err, 'user');
    }
  };

  const handleAdminSignIn = async () => {
    try {
      const cred = await signInWithPopup(auth, adminGoogleProvider);
      const signedUser = cred.user;
      const emailLower = (signedUser.email || '').trim().toLowerCase();
      let authorized = Boolean(signedUser.emailVerified && emailLower === 'abassgalakanje@gmail.com');

      if (!authorized && signedUser.emailVerified) {
        try {
          const adminDoc = await getDoc(doc(db, 'admins', signedUser.uid));
          if (adminDoc.exists()) authorized = true;
        } catch {
          // Fallback to backend status check below
        }
      }

      if (!authorized) {
        try {
          const idToken = await signedUser.getIdToken();
          const statusRes = await fetch('/api/admin/status', {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          if (statusRes.ok) {
            const payload = (await statusRes.json().catch(() => null)) as { isAdmin?: boolean } | null;
            if (payload?.isAdmin) authorized = true;
          }
        } catch {
          // Ignore network probe error and evaluate authorized flag
        }
      }

      if (!authorized) {
        throw new Error(
          `Signed in as ${signedUser.email || 'this account'}, which does not hold administrator privileges. Sign in with an authorized administrator Google account.`
        );
      }

      setAccountModalOpen(false);
      setActiveWorkspaceTab('admin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showNotice(
        `Administrator session verified (${signedUser.email || signedUser.uid}). Opened Compliance & Dispute Queue.`
      );
    } catch (err) {
      throw formatFirebaseAuthError(err, 'admin');
    }
  };

  const triggerAdminSignInFlow = () => {
    if (isAdmin) {
      selectWorkspaceTab('admin');
      return;
    }
    void handleAdminSignIn().catch((err) => {
      showNotice(
        err instanceof Error ? err.message : 'Sign in with an authorized administrator account.'
      );
    });
  };

  const handleSignOut = async () => {
    clearPiAuthState();
    setPiSession(null);
    setLocalPiOrders([]);
    setPiServerOrders([]);
    setDistributorOrders([]);
    setLocalPiAlerts([]);
    setPiServerAlerts([]);
    setLocalPiReviews([]);
    setPiServerChats([]);
    setChatsA([]);
    setChatsB([]);
    setActiveChatId(null);
    setActiveChatMessages([]);
    setQrOrderTarget(null);
    setOrderScannerOpen(false);
    setScannedOrderQr(null);
    setHasAdminDoc(false);
    setServerAdminGranted(false);
    setAdminDbProducers([]);
    setAdminDbDisputedOrders([]);
    setAdminPiProducers([]);
    setAdminPiDisputedOrders([]);
    setAdminQueueLoading(false);
    setActiveWorkspaceTab((prev) => (prev === 'admin' ? 'trade' : prev));
    if (authUser) {
      await signOut(auth);
    } else {
      setUserProfile(null);
    }
  };

  const handleDeleteAccount = async () => {
    if (!authUser && !piSession) {
      throw new Error('Sign in with Pi or Google before deleting your account.');
    }

    const uidCandidates = new Set(
      [authUser?.uid, piSession?.uid, userProfile?.uid, userProfile?.piUid].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0
      )
    );

    const openEscrows = mergedOrders.filter(
      (o) =>
        ['escrow_funded', 'in_transit', 'disputed'].includes(o.status) &&
        (uidCandidates.has(o.buyerId) ||
          uidCandidates.has(o.farmerId) ||
          (o.buyerPiUid ? uidCandidates.has(o.buyerPiUid) : false) ||
          (o.farmerPiUid ? uidCandidates.has(o.farmerPiUid) : false))
    );
    if (openEscrows.length > 0) {
      throw new Error(
        `You have ${openEscrows.length} active escrow contract${
          openEscrows.length === 1 ? '' : 's'
        } in progress. Complete, refund, or cancel open escrows before deleting your account.`
      );
    }

    const tokens = await getUploadAuthTokens();
    if (tokens?.authToken) {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${tokens.authToken}`,
      };
      if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || 'Could not delete server account data.');
      }
    }

    if (authUser && authUser.emailVerified) {
      const ownedProducers = dbProducers.filter((p) => uidCandidates.has(p.ownerId));
      const ownedAlerts = priceAlerts.filter((a) => uidCandidates.has(a.ownerId));
      const ownedListings = myDbListings.filter((l) => uidCandidates.has(l.farmerId));
      const referencedListingIds = new Set(mergedOrders.map((o) => o.listingId));

      try {
        await deleteDoc(doc(db, 'users', authUser.uid));
      } catch {
        // Profile document may not exist yet
      }

      for (const prod of ownedProducers) {
        await deleteDoc(doc(db, 'producers', prod.id));
      }
      for (const alertRule of ownedAlerts) {
        await deleteDoc(doc(db, 'priceAlerts', alertRule.id));
      }
      for (const lot of ownedListings) {
        if (referencedListingIds.has(lot.id)) {
          await updateDoc(doc(db, 'listings', lot.id), {
            status: 'paused',
            farmName: 'Former Producer',
            farmerPiUsername: deleteField(),
            ghanaPostGps: deleteField(),
            plusCode: deleteField(),
            landmark: deleteField(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await deleteDoc(doc(db, 'listings', lot.id));
        }
      }
    }

    setMyDbListings([]);
    setMyServerPiListings([]);
    setLocalPiListings([]);
    setLocalPiProducers([]);
    setServerPiProducers((prev) => prev.filter((p) => !uidCandidates.has(p.ownerId)));
    setServerPiListings((prev) => prev.filter((l) => !uidCandidates.has(l.farmerId)));
    await handleSignOut();
    showNotice('Your Agric on Pi account and personal data have been permanently deleted.');
  };

  const handleSaveProfile = async (
    data: Omit<UserProfile, 'uid' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!authUser && !piSession) {
      throw new Error('You must sign in with Pi Network or Google first.');
    }

    if (!authUser && piSession) {
      const normalizedRole: RegistrationRole =
        data.role === 'farmer' ||
        data.role === 'trader' ||
        data.role === 'distributor' ||
        data.role === 'consumer'
          ? data.role
          : 'trader';
      const nextProfile: UserProfile = {
        uid: piSession.uid,
        displayName: data.displayName,
        role: data.role,
        organization: data.organization,
        region: data.region,
        piUsername: data.piUsername || piSession.username,
        piUid: piSession.uid,
        piWalletAddress: data.piWalletAddress,
        phone: data.phone,
        ghanaPostGps: data.ghanaPostGps,
        plusCode: data.plusCode,
        what3words: data.what3words,
        landmark: data.landmark,
        latitude: data.latitude,
        longitude: data.longitude,
      };
      setPiSession({ ...piSession, role: normalizedRole });
      setUserProfile(nextProfile);

      const token = piSession.chatToken || piSession.accessToken;
      if (piSession.verifiedByServer && token) {
        try {
          const res = await fetch('/api/pi/profile', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ profile: nextProfile }),
          });
          if (res.ok) {
            const payload = (await res.json().catch(() => null)) as { profile?: UserProfile } | null;
            if (payload?.profile) {
              setUserProfile(payload.profile);
            }
          }
        } catch {
          // Local session fallback already updated
        }
      }

      showNotice(`Saved ${normalizedRole} registration for @${piSession.username}.`);
      return;
    }

    if (!authUser) return;
    const userRef = doc(db, 'users', authUser.uid);
    const resolvedPiUid = (data.piUid || piSession?.uid || '').trim();
    const payload: Record<string, unknown> = {
      uid: authUser.uid,
      displayName: data.displayName,
      role: data.role,
      organization: data.organization,
      region: data.region,
      updatedAt: serverTimestamp(),
    };
    if (data.piUsername) payload.piUsername = data.piUsername;
    if (resolvedPiUid && BLUEPRINT_LIMITS.ID_PATTERN.test(resolvedPiUid)) {
      payload.piUid = resolvedPiUid;
    }
    if (data.piWalletAddress) payload.piWalletAddress = data.piWalletAddress;
    if (data.phone) payload.phone = data.phone;
    if (data.ghanaPostGps) payload.ghanaPostGps = data.ghanaPostGps;
    if (data.plusCode) payload.plusCode = data.plusCode;
    if (data.what3words) payload.what3words = data.what3words;
    if (data.landmark) payload.landmark = data.landmark;
    if (typeof data.latitude === 'number' && Number.isFinite(data.latitude)) {
      payload.latitude = data.latitude;
    }
    if (typeof data.longitude === 'number' && Number.isFinite(data.longitude)) {
      payload.longitude = data.longitude;
    }

    try {
      if (userProfile) {
        await updateDoc(userRef, payload);
      } else {
        await setDoc(userRef, {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
      showNotice('Registration profile saved to cloud database.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${authUser.uid}`);
    }
  };

  const handleRegisterPartnerDirectory = async (data: {
    businessName: string;
    partnerType: PartnerType;
    region: string;
    specialty: string;
    capacityTonsPerMonth: number;
    deliveryRadiusKm: number;
    coldChainAvailable: boolean;
    ghanaPostGps?: string;
    plusCode?: string;
    what3words?: string;
    landmark?: string;
    latitude?: number;
    longitude?: number;
    businessRegNumber?: string;
    kycDocs?: MediaAttachment[];
  }) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid) throw new Error('Sign in with Pi or Google required.');

    const cleanedRegNumber = (data.businessRegNumber || '')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.BUSINESS_REG_MAX);
    const cleanedKycDocs = (data.kycDocs || []).slice(0, BLUEPRINT_LIMITS.KYC_DOCS_MAX);

    if (!authUser && piSession) {
      const prodId = `partner-pi-${piSession.uid.slice(0, 16)}`;
      const existingPi =
        serverPiProducers.find((p) => p.id === prodId) ||
        localPiProducers.find((p) => p.id === prodId);
      const nextStatus: PartnerVerificationStatus =
        existingPi?.verificationStatus === 'verified' ? 'verified' : 'pending';
      const localProd: Producer = {
        id: prodId,
        ownerId: piSession.uid,
        businessName: data.businessName,
        partnerType: data.partnerType,
        region: data.region,
        specialty: data.specialty,
        capacityTonsPerMonth: data.capacityTonsPerMonth,
        deliveryRadiusKm: data.deliveryRadiusKm,
        coldChainAvailable: data.coldChainAvailable,
        ghanaPostGps: data.ghanaPostGps,
        plusCode: data.plusCode,
        what3words: data.what3words,
        landmark: data.landmark,
        latitude: data.latitude,
        longitude: data.longitude,
        businessRegNumber: cleanedRegNumber || undefined,
        kycDocs: cleanedKycDocs.length > 0 ? cleanedKycDocs : undefined,
        verificationStatus: nextStatus,
        isPublic: true,
      };
      setLocalPiProducers((prev) => [
        localProd,
        ...prev.filter((p) => p.id !== prodId),
      ]);
      const token = piSession.chatToken || piSession.accessToken;
      if (piSession.verifiedByServer && token) {
        try {
          const res = await fetch('/api/producers', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              producer: {
                ...localProd,
                businessRegNumber: cleanedRegNumber,
                kycDocs: cleanedKycDocs,
              },
            }),
          });
          if (res.ok) {
            const payload = (await res.json().catch(() => null)) as { producer?: Producer } | null;
            if (payload?.producer) {
              setServerPiProducers((prev) => [
                payload.producer!,
                ...prev.filter((p) => p.id !== payload.producer!.id),
              ]);
              setAdminPiProducers((prev) => [
                payload.producer!,
                ...prev.filter((p) => p.id !== payload.producer!.id),
              ]);
            }
          }
        } catch {
          // Local session fallback already updated
        }
      }
      return;
    }

    if (!authUser) return;
    const prodId = `partner-${authUser.uid.slice(0, 16)}`;
    const existing =
      dbProducers.find((p) => p.id === prodId) ||
      adminDbProducers.find((p) => p.id === prodId);

    const payload: Record<string, unknown> = {
      businessName: data.businessName,
      partnerType: data.partnerType,
      region: data.region,
      specialty: data.specialty,
      capacityTonsPerMonth: data.capacityTonsPerMonth,
      deliveryRadiusKm: data.deliveryRadiusKm,
      coldChainAvailable: data.coldChainAvailable,
      isPublic: true,
      updatedAt: serverTimestamp(),
    };
    if (data.ghanaPostGps) payload.ghanaPostGps = data.ghanaPostGps;
    if (data.plusCode) payload.plusCode = data.plusCode;
    if (data.what3words) payload.what3words = data.what3words;
    if (data.landmark) payload.landmark = data.landmark;
    if (typeof data.latitude === 'number' && Number.isFinite(data.latitude)) {
      payload.latitude = data.latitude;
    }
    if (typeof data.longitude === 'number' && Number.isFinite(data.longitude)) {
      payload.longitude = data.longitude;
    }

    try {
      if (existing) {
        payload.businessRegNumber = cleanedRegNumber ? cleanedRegNumber : deleteField();
        payload.kycDocs = cleanedKycDocs.length > 0 ? cleanedKycDocs : deleteField();
        if (existing.verificationStatus === 'rejected') {
          payload.verificationStatus = 'pending';
        }
        await updateDoc(doc(db, 'producers', prodId), payload);
      } else {
        if (cleanedRegNumber) payload.businessRegNumber = cleanedRegNumber;
        if (cleanedKycDocs.length > 0) payload.kycDocs = cleanedKycDocs;
        await setDoc(doc(db, 'producers', prodId), {
          ...payload,
          ownerId: authUser.uid,
          verificationStatus: 'pending',
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `producers/${prodId}`);
    }
  };

  const assertPartnerKycForListingStatus = (
    targetStatus: ListingStatus,
    actorUid: string
  ) => {
    const uidCandidates = new Set(
      [actorUid, authUser?.uid, piSession?.uid, userProfile?.piUid].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0
      )
    );
    const partner =
      activeProducers.find((p) => uidCandidates.has(p.ownerId)) || myPartnerRecord;
    if (!partner) {
      throw new Error(
        'Register your Partner directory profile in Account settings before publishing harvest lots.'
      );
    }
    if (
      targetStatus === 'active' &&
      partner.verificationStatus !== 'verified'
    ) {
      throw new Error(
        `Pi Mainnet requires a Verified Partner KYC status before publishing active listings (current status: ${partner.verificationStatus}). Save as a Paused draft until verified.`
      );
    }
  };

  const handlePublishListing = async (
    listing: Omit<HarvestListing, 'id' | 'farmerId' | 'status' | 'createdAt' | 'updatedAt'> & {
      status?: ListingStatus;
    }
  ) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid) throw new Error('Sign in with Pi or Google required to publish harvest lots.');

    const resolvedStatus: ListingStatus =
      listing.status === 'paused'
        ? 'paused'
        : listing.availableKg <= 0
        ? 'sold_out'
        : 'active';
    assertPartnerKycForListingStatus(resolvedStatus, activeUid);

    const listingId = makeSafeId('lot');

    if (!authUser && piSession) {
      const localLot: HarvestListing = {
        id: listingId,
        farmerId: piSession.uid,
        farmerPiUid: piSession.uid,
        farmerPiUsername: piSession.username,
        farmName: listing.farmName,
        cropName: listing.cropName,
        category: listing.category,
        qualityGrade: listing.qualityGrade,
        pricePerKgPi: listing.pricePerKgPi,
        moqKg: listing.moqKg,
        availableKg: listing.availableKg,
        harvestDate: listing.harvestDate,
        region: listing.region,
        ghanaPostGps: listing.ghanaPostGps,
        plusCode: listing.plusCode,
        landmark: listing.landmark,
        latitude: listing.latitude,
        longitude: listing.longitude,
        imageKey: listing.imageKey,
        ...(listing.harvestPhotos && listing.harvestPhotos.length > 0
          ? { harvestPhotos: listing.harvestPhotos }
          : {}),
        ...(listing.inspectionDocs && listing.inspectionDocs.length > 0
          ? { inspectionDocs: listing.inspectionDocs }
          : {}),
        packagingNotes: listing.packagingNotes,
        status: resolvedStatus,
      };
      const token = piSession.chatToken || piSession.accessToken;
      if (piSession.verifiedByServer && token) {
        const res = await fetch('/api/listings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ listing: localLot }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(err?.error || 'Unable to publish harvest lot on Pi exchange.');
        }
        const payload = (await res.json().catch(() => null)) as { listing?: HarvestListing } | null;
        const saved = payload?.listing || localLot;
        setMyServerPiListings((prev) => [saved, ...prev.filter((l) => l.id !== saved.id)]);
        if (saved.status !== 'paused') {
          setServerPiListings((prev) => [saved, ...prev.filter((l) => l.id !== saved.id)]);
        }
      }
      setLocalPiListings((prev) => [localLot, ...prev]);
      showNotice(
        resolvedStatus === 'paused'
          ? `Saved "${listing.cropName}" as a Paused draft in Pi exchange.`
          : `Published "${listing.cropName}" in Pi exchange.`
      );
      return;
    }

    if (!authUser) return;
    const farmerPiUid = piSession?.uid || userProfile?.piUid;
    const farmerPiUsername = piSession?.username || userProfile?.piUsername;
    const cleanListing: Record<string, unknown> = {
      farmName: listing.farmName,
      cropName: listing.cropName,
      category: listing.category,
      qualityGrade: listing.qualityGrade,
      pricePerKgPi: listing.pricePerKgPi,
      moqKg: listing.moqKg,
      availableKg: listing.availableKg,
      harvestDate: listing.harvestDate,
      region: listing.region,
      imageKey: listing.imageKey,
      ...(listing.harvestPhotos && listing.harvestPhotos.length > 0
        ? { harvestPhotos: listing.harvestPhotos }
        : {}),
      ...(listing.inspectionDocs && listing.inspectionDocs.length > 0
        ? { inspectionDocs: listing.inspectionDocs }
        : {}),
      packagingNotes: listing.packagingNotes,
      farmerId: authUser.uid,
      status: resolvedStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (farmerPiUid && BLUEPRINT_LIMITS.ID_PATTERN.test(farmerPiUid)) {
      cleanListing.farmerPiUid = farmerPiUid;
    }
    if (farmerPiUsername) {
      cleanListing.farmerPiUsername = farmerPiUsername.slice(0, BLUEPRINT_LIMITS.PI_USERNAME_MAX);
    }
    if (listing.ghanaPostGps) cleanListing.ghanaPostGps = listing.ghanaPostGps;
    if (listing.plusCode) cleanListing.plusCode = listing.plusCode;
    if (listing.landmark) cleanListing.landmark = listing.landmark;
    if (typeof listing.latitude === 'number' && Number.isFinite(listing.latitude)) {
      cleanListing.latitude = listing.latitude;
    }
    if (typeof listing.longitude === 'number' && Number.isFinite(listing.longitude)) {
      cleanListing.longitude = listing.longitude;
    }

    try {
      await setDoc(doc(db, 'listings', listingId), cleanListing);
      showNotice(
        resolvedStatus === 'paused'
          ? `Saved "${listing.cropName}" as a Paused draft.`
          : `Published "${listing.cropName}" to the wholesale exchange.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `listings/${listingId}`);
    }
  };

  const handleSaveListingEdit = async (
    listingId: string,
    updates: Omit<HarvestListing, 'id' | 'farmerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid) throw new Error('Sign in with Pi or Google required to edit listings.');

    const existing = myListings.find((l) => l.id === listingId);
    if (existing && existing.farmerId !== activeUid) {
      throw new Error('Only the owning producer can edit this listing.');
    }

    assertPartnerKycForListingStatus(updates.status, activeUid);

    if (!authUser && piSession) {
      const updatedLot: HarvestListing = {
        ...(existing || { id: listingId, farmerId: piSession.uid }),
        id: listingId,
        farmerId: piSession.uid,
        farmerPiUid: piSession.uid,
        farmerPiUsername: piSession.username,
        farmName: updates.farmName,
        cropName: updates.cropName,
        category: updates.category,
        qualityGrade: updates.qualityGrade,
        pricePerKgPi: updates.pricePerKgPi,
        moqKg: updates.moqKg,
        availableKg: updates.availableKg,
        harvestDate: updates.harvestDate,
        region: updates.region,
        ghanaPostGps: updates.ghanaPostGps,
        plusCode: updates.plusCode,
        landmark: updates.landmark,
        latitude: updates.latitude,
        longitude: updates.longitude,
        imageKey: updates.imageKey,
        ...(updates.harvestPhotos !== undefined
          ? { harvestPhotos: updates.harvestPhotos }
          : existing?.harvestPhotos
          ? { harvestPhotos: existing.harvestPhotos }
          : {}),
        ...(updates.inspectionDocs !== undefined
          ? { inspectionDocs: updates.inspectionDocs }
          : existing?.inspectionDocs
          ? { inspectionDocs: existing.inspectionDocs }
          : {}),
        packagingNotes: updates.packagingNotes,
        status: updates.status,
      };
      const token = piSession.chatToken || piSession.accessToken;
      if (piSession.verifiedByServer && token) {
        const res = await fetch('/api/listings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ listing: updatedLot }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(err?.error || 'Unable to update Pi marketplace listing.');
        }
        const payload = (await res.json().catch(() => null)) as { listing?: HarvestListing } | null;
        const saved = payload?.listing || updatedLot;
        setMyServerPiListings((prev) => [saved, ...prev.filter((l) => l.id !== saved.id)]);
        setServerPiListings((prev) => {
          const filtered = prev.filter((l) => l.id !== saved.id);
          return saved.status === 'paused' ? filtered : [saved, ...filtered];
        });
      }
      setLocalPiListings((prev) => [updatedLot, ...prev.filter((l) => l.id !== listingId)]);
      showNotice(`Updated "${updates.cropName}" (${updates.status === 'paused' ? 'Paused' : updates.availableKg.toLocaleString() + ' kg'}).`);
      return;
    }

    if (!authUser) return;
    const resolvedPiUid = piSession?.uid || userProfile?.piUid || existing?.farmerPiUid;
    const resolvedPiUsername =
      piSession?.username || userProfile?.piUsername || existing?.farmerPiUsername;
    const updatePayload: Record<string, unknown> = {
      farmName: updates.farmName,
      cropName: updates.cropName,
      category: updates.category,
      qualityGrade: updates.qualityGrade,
      pricePerKgPi: updates.pricePerKgPi,
      moqKg: updates.moqKg,
      availableKg: updates.availableKg,
      harvestDate: updates.harvestDate,
      region: updates.region,
      imageKey: updates.imageKey,
      ...(updates.harvestPhotos !== undefined
        ? {
            harvestPhotos:
              updates.harvestPhotos.length > 0 ? updates.harvestPhotos : deleteField(),
          }
        : {}),
      ...(updates.inspectionDocs !== undefined
        ? {
            inspectionDocs:
              updates.inspectionDocs.length > 0 ? updates.inspectionDocs : deleteField(),
          }
        : {}),
      packagingNotes: updates.packagingNotes,
      status: updates.status,
      ...(resolvedPiUid && BLUEPRINT_LIMITS.ID_PATTERN.test(resolvedPiUid)
        ? { farmerPiUid: resolvedPiUid }
        : {}),
      ...(resolvedPiUsername
        ? { farmerPiUsername: resolvedPiUsername.slice(0, BLUEPRINT_LIMITS.PI_USERNAME_MAX) }
        : {}),
      ghanaPostGps: updates.ghanaPostGps ? updates.ghanaPostGps : deleteField(),
      plusCode: updates.plusCode ? updates.plusCode : deleteField(),
      landmark: updates.landmark ? updates.landmark : deleteField(),
      latitude:
        typeof updates.latitude === 'number' && Number.isFinite(updates.latitude)
          ? updates.latitude
          : deleteField(),
      longitude:
        typeof updates.longitude === 'number' && Number.isFinite(updates.longitude)
          ? updates.longitude
          : deleteField(),
      updatedAt: serverTimestamp(),
    };

    try {
      await updateDoc(doc(db, 'listings', listingId), updatePayload);
      showNotice(`Saved changes for "${updates.cropName}".`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `listings/${listingId}`);
    }
  };

  const handleQuickUpdateListing = async (
    listing: HarvestListing,
    patch: { pricePerKgPi?: number; availableKg?: number; status?: ListingStatus }
  ) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid || listing.farmerId !== activeUid) {
      throw new Error('Only the owning producer can update this listing.');
    }

    const nextAvailable =
      patch.availableKg !== undefined ? Math.round(patch.availableKg) : listing.availableKg;
    const nextPrice =
      patch.pricePerKgPi !== undefined
        ? Number(patch.pricePerKgPi.toFixed(4))
        : listing.pricePerKgPi;
    const requestedStatus = patch.status ?? listing.status;
    const nextStatus: ListingStatus =
      requestedStatus === 'paused'
        ? 'paused'
        : nextAvailable <= 0
        ? 'sold_out'
        : 'active';

    assertPartnerKycForListingStatus(nextStatus, activeUid);

    if (!authUser && piSession) {
      const updatedLot: HarvestListing = {
        ...listing,
        pricePerKgPi: nextPrice,
        availableKg: nextAvailable,
        status: nextStatus,
      };
      const token = piSession.chatToken || piSession.accessToken;
      if (piSession.verifiedByServer && token) {
        const res = await fetch(`/api/listings/${encodeURIComponent(listing.id)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            updates: {
              pricePerKgPi: nextPrice,
              availableKg: nextAvailable,
              status: nextStatus,
            },
          }),
        });
        if (res.ok) {
          const payload = (await res.json().catch(() => null)) as { listing?: HarvestListing } | null;
          const saved = payload?.listing || updatedLot;
          setMyServerPiListings((prev) => [saved, ...prev.filter((l) => l.id !== saved.id)]);
          setServerPiListings((prev) => {
            const filtered = prev.filter((l) => l.id !== saved.id);
            return saved.status === 'paused' ? filtered : [saved, ...filtered];
          });
        } else if (res.status === 400 || res.status === 403) {
          const err = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(err?.error || 'Unable to update listing.');
        }
      }
      setLocalPiListings((prev) => [updatedLot, ...prev.filter((l) => l.id !== listing.id)]);
      showNotice(
        nextStatus === 'paused'
          ? `Paused "${listing.cropName}" (hidden from buyers).`
          : `Updated "${listing.cropName}": ${nextPrice.toFixed(2)} π/kg · ${nextAvailable.toLocaleString()} kg left.`
      );
      return;
    }

    if (!authUser) return;
    try {
      await updateDoc(doc(db, 'listings', listing.id), {
        pricePerKgPi: nextPrice,
        availableKg: nextAvailable,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      showNotice(
        nextStatus === 'paused'
          ? `Paused "${listing.cropName}" (hidden from buyers).`
          : `Updated "${listing.cropName}": ${nextPrice.toFixed(2)} π/kg · ${nextAvailable.toLocaleString()} kg left.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `listings/${listing.id}`);
    }
  };

  const handleDeleteListing = async (listing: HarvestListing) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid || listing.farmerId !== activeUid) {
      throw new Error('Only the owning producer can delete this listing.');
    }

    if (!authUser && piSession) {
      const token = piSession.chatToken || piSession.accessToken;
      if (piSession.verifiedByServer && token) {
        const res = await fetch(`/api/listings/${encodeURIComponent(listing.id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok && res.status !== 404) {
          const err = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(err?.error || 'Unable to remove listing from Pi exchange.');
        }
      }
      setLocalPiListings((prev) => prev.filter((l) => l.id !== listing.id));
      setServerPiListings((prev) => prev.filter((l) => l.id !== listing.id));
      setMyServerPiListings((prev) => prev.filter((l) => l.id !== listing.id));
      setCart((prev) => prev.filter((item) => item.listing.id !== listing.id));
      if (selectedLot?.id === listing.id) setSelectedLot(null);
      showNotice(`Removed "${listing.cropName}" from the wholesale exchange.`);
      return;
    }

    if (!authUser) return;
    try {
      await deleteDoc(doc(db, 'listings', listing.id));
      setCart((prev) => prev.filter((item) => item.listing.id !== listing.id));
      if (selectedLot?.id === listing.id) setSelectedLot(null);
      showNotice(`Removed "${listing.cropName}" from the wholesale exchange.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `listings/${listing.id}`);
    }
  };

  const applyPiLocalStockDeduction = (
    deductions: { listing: HarvestListing; quantityKg: number; orderId: string }[]
  ) => {
    if (deductions.length === 0) return;
    const byId = new Map(deductions.map((d) => [d.listing.id, d]));

    setLocalPiListings((prev) => {
      const next = [...prev];
      for (const [id, info] of byId.entries()) {
        const idx = next.findIndex((l) => l.id === id);
        const base = idx >= 0 ? next[idx] : info.listing;
        const nextAvailable = Math.max(0, base.availableKg - info.quantityKg);
        const updated: HarvestListing = {
          ...base,
          availableKg: nextAvailable,
          status: nextAvailable <= 0 ? 'sold_out' : 'active',
          lastOrderId: info.orderId,
        };
        if (idx >= 0) {
          next[idx] = updated;
        } else {
          next.unshift(updated);
        }
      }
      return next;
    });

    setServerPiListings((prev) =>
      prev.map((item) => {
        const info = byId.get(item.id);
        if (!info) return item;
        const nextAvailable = Math.max(0, item.availableKg - info.quantityKg);
        return {
          ...item,
          availableKg: nextAvailable,
          status: nextAvailable <= 0 ? 'sold_out' : 'active',
          lastOrderId: info.orderId,
        };
      })
    );
  };

  const applyPiLocalStockRestoration = (
    listingId: string,
    quantityKg: number,
    orderId: string
  ) => {
    const baseListing = activeListings.find((l) => l.id === listingId);
    setLocalPiListings((prev) => {
      const idx = prev.findIndex((l) => l.id === listingId);
      const source = idx >= 0 ? prev[idx] : baseListing;
      if (!source) return prev;
      const nextAvailable = source.availableKg + quantityKg;
      const updated: HarvestListing = {
        ...source,
        availableKg: nextAvailable,
        status: source.status === 'paused' ? 'paused' : 'active',
        lastOrderId: orderId,
      };
      if (idx >= 0) {
        return prev.map((l) => (l.id === listingId ? updated : l));
      }
      return [updated, ...prev];
    });
    setServerPiListings((prev) =>
      prev.map((item) => {
        if (item.id !== listingId) return item;
        const nextAvailable = item.availableKg + quantityKg;
        return {
          ...item,
          availableKg: nextAvailable,
          status: item.status === 'paused' ? 'paused' : 'active',
          lastOrderId: orderId,
        };
      })
    );
  };

  // Cart / Order Manifest Actions
  const handleAddToManifest = (listing: HarvestListing, quantityKg: number) => {
    const liveListing = activeListings.find((l) => l.id === listing.id) || listing;
    if (liveListing.status === 'sold_out' || liveListing.availableKg <= 0) {
      showNotice(`"${liveListing.cropName}" is currently sold out.`);
      return;
    }

    const safeReq = Math.max(1, Math.min(liveListing.availableKg, quantityKg));
    let stagedQty = safeReq;

    setCart((prev) => {
      const existing = prev.find((item) => item.listing.id === liveListing.id);
      if (existing) {
        const nextQty = Math.min(liveListing.availableKg, existing.quantityKg + safeReq);
        stagedQty = nextQty;
        return prev.map((item) =>
          item.listing.id === liveListing.id
            ? { listing: liveListing, quantityKg: nextQty }
            : item
        );
      }
      return [...prev, { listing: liveListing, quantityKg: safeReq }];
    });
    showNotice(`Staged ${stagedQty.toLocaleString()} kg of ${liveListing.cropName} in Order Manifest.`);
  };

  const handleUpdateManifestQty = (listingId: string, quantityKg: number) => {
    setCart((prev) =>
      prev.map((item) =>
        item.listing.id === listingId
          ? { ...item, quantityKg: Math.max(0, Math.min(item.listing.availableKg, quantityKg)) }
          : item
      )
    );
  };

  const handleRemoveManifestItem = (listingId: string) => {
    setCart((prev) => prev.filter((item) => item.listing.id !== listingId));
  };

  const handleSubmitOrders = async (params: {
    logisticsMode: LogisticsMode;
    distributorName: string;
    deliveryRegion: string;
    deliveryGhanaPostGps?: string;
    deliveryPlusCode?: string;
    deliveryLandmark?: string;
    escrowInspectionHours: number;
    shipmentBatchId?: string;
  }) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid || !piSession?.uid || !BLUEPRINT_LIMITS.ID_PATTERN.test(piSession.uid)) {
      throw new Error(
        'Pi Network authentication is required at checkout. All Agric on Pi payments are gated exclusively through Pi Network.'
      );
    }
    if (cart.length === 0) return;

    const buyerName = (
      userProfile?.organization ||
      userProfile?.displayName ||
      authUser?.displayName ||
      (piSession ? `@${piSession.username}` : 'Wholesale Buyer')
    ).slice(0, BLUEPRINT_LIMITS.ORG_MAX);

    for (const item of cart) {
      const live = activeListings.find((l) => l.id === item.listing.id) || item.listing;
      if (live.status !== 'active' || live.availableKg <= 0) {
        throw new Error(`"${live.cropName}" is sold out. Remove it from your manifest to continue.`);
      }
      if (item.quantityKg <= 0 || item.quantityKg > live.availableKg) {
        throw new Error(
          `Requested ${item.quantityKg.toLocaleString()} kg exceeds remaining ${live.availableKg.toLocaleString()} kg for "${live.cropName}".`
        );
      }
    }

    const matchedDistributor =
      params.logisticsMode === 'local_distributor'
        ? activeProducers.find(
            (p) =>
              p.partnerType === 'distributor' &&
              p.businessName.trim().toLowerCase() === params.distributorName.trim().toLowerCase()
          ) || null
        : null;
    const matchedDistributorId =
      matchedDistributor && BLUEPRINT_LIMITS.ID_PATTERN.test(matchedDistributor.id)
        ? matchedDistributor.id
        : undefined;
    const matchedDistributorOwnerId =
      matchedDistributor?.ownerId && BLUEPRINT_LIMITS.ID_PATTERN.test(matchedDistributor.ownerId)
        ? matchedDistributor.ownerId
        : undefined;

    const cleanBatchId = params.shipmentBatchId
      ? sanitizeBatchId(params.shipmentBatchId)
      : '';
    const validBatchId =
      cleanBatchId.length >= 4 && BLUEPRINT_LIMITS.ID_PATTERN.test(cleanBatchId)
        ? cleanBatchId
        : undefined;

    const prepared = cart.map((item) => {
      const liveListing = activeListings.find((l) => l.id === item.listing.id) || item.listing;
      const targetListingId = liveListing.id;
      const orderId = makeSafeId('ord');
      const orderNumber = `AG-${Date.now().toString().slice(-5)}-${Math.floor(100 + Math.random() * 899)}`;
      const totalPi = Number((item.quantityKg * liveListing.pricePerKgPi).toFixed(2));
      const releaseCode = Math.random().toString(36).slice(2, 8).toUpperCase();

      const baseOrderDoc = {
        orderNumber,
        ...(validBatchId ? { shipmentBatchId: validBatchId } : {}),
        buyerId: activeUid,
        buyerName,
        farmerId: liveListing.farmerId,
        farmName: liveListing.farmName,
        listingId: targetListingId,
        cropName: liveListing.cropName,
        quantityKg: item.quantityKg,
        unitPricePi: liveListing.pricePerKgPi,
        totalPi,
        logisticsMode: params.logisticsMode,
        ...(matchedDistributorId ? { distributorId: matchedDistributorId } : {}),
        ...(matchedDistributorOwnerId ? { distributorOwnerId: matchedDistributorOwnerId } : {}),
        distributorName: params.distributorName.slice(0, BLUEPRINT_LIMITS.ORG_MAX),
        deliveryRegion: params.deliveryRegion.slice(0, BLUEPRINT_LIMITS.ORG_MAX),
        status: 'pending_pi_payment' as const,
        piPaymentId: '',
        piTxId: '',
        escrowInspectionHours: params.escrowInspectionHours,
        escrowReleaseCode: releaseCode,
        fundingSlaHours: DEFAULT_FUNDING_SLA_HOURS,
        dispatchSlaHours: DEFAULT_DISPATCH_SLA_HOURS,
      };

      const orderCreateMs = Date.now();
      const builtOrder: WholesaleOrder = {
        id: orderId,
        ...baseOrderDoc,
        ...(liveListing.farmerPiUid ? { farmerPiUid: liveListing.farmerPiUid } : {}),
        ...(liveListing.ghanaPostGps ? { pickupGhanaPostGps: liveListing.ghanaPostGps } : {}),
        ...(params.deliveryGhanaPostGps ? { deliveryGhanaPostGps: params.deliveryGhanaPostGps } : {}),
        ...(params.deliveryPlusCode ? { deliveryPlusCode: params.deliveryPlusCode } : {}),
        ...(params.deliveryLandmark ? { deliveryLandmark: params.deliveryLandmark } : {}),
        ...(userProfile?.piUsername || piSession?.username
          ? {
              buyerPiUsername: (piSession?.username || userProfile?.piUsername || '').slice(
                0,
                BLUEPRINT_LIMITS.PI_USERNAME_MAX
              ),
            }
          : {}),
        buyerPiUid: piSession.uid,
        createdAtMs: orderCreateMs,
        fundingDeadlineAtMs: orderCreateMs + DEFAULT_FUNDING_SLA_HOURS * 3_600_000,
      };

      return { item, liveListing, orderId, baseOrderDoc, builtOrder };
    });

    const createdOrders: WholesaleOrder[] = [];

    if (!authUser && piSession) {
      const serverListingsToMerge: HarvestListing[] = [];
      const token = piSession.verifiedByServer ? piSession.chatToken || piSession.accessToken : '';

      for (const entry of prepared) {
        if (token) {
          try {
            const res = await fetch('/api/orders', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ order: entry.builtOrder }),
            });
            if (!res.ok) {
              const errData = (await res.json().catch(() => null)) as { error?: string } | null;
              if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 409) {
                throw new Error(
                  errData?.error || `Unable to stage wholesale order for "${entry.liveListing.cropName}".`
                );
              }
            }
            if (res.ok) {
              const data = (await res.json()) as {
                order?: WholesaleOrder;
                listing?: HarvestListing;
              };
              if (data?.listing) {
                serverListingsToMerge.push(data.listing);
              }
              createdOrders.push(data?.order || entry.builtOrder);
              continue;
            }
          } catch (err) {
            if (
              err instanceof Error &&
              (err.message.includes('sold out') ||
                err.message.includes('exceeds') ||
                err.message.includes('Insufficient stock') ||
                err.message.includes('Pi-only') ||
                err.message.includes('Pi Network') ||
                err.message.includes('Unable to stage wholesale order'))
            ) {
              throw err;
            }
            // Non-blocking Pi Sandbox ledger sync on transient offline errors
          }
        }
        createdOrders.push(entry.builtOrder);
      }

      if (serverListingsToMerge.length > 0) {
        setServerPiListings((prev) => {
          const map = new Map(prev.map((l) => [l.id, l]));
          for (const l of serverListingsToMerge) map.set(l.id, l);
          return Array.from(map.values());
        });
      }

      applyPiLocalStockDeduction(
        prepared.map((p) => ({
          listing: p.liveListing,
          quantityKg: p.item.quantityKg,
          orderId: p.orderId,
        }))
      );
      setPiServerOrders((prev) => {
        const createdIds = new Set(createdOrders.map((o) => o.id));
        return [...createdOrders, ...prev.filter((o) => !createdIds.has(o.id))];
      });
      setLocalPiOrders((prev) => [...createdOrders, ...prev]);
    } else {
      try {
        await runTransaction(db, async (tx) => {
          const snaps = await Promise.all(
            prepared.map((entry) => tx.get(doc(db, 'listings', entry.liveListing.id)))
          );

          for (let i = 0; i < prepared.length; i += 1) {
            const snap = snaps[i];
            const entry = prepared[i];
            if (!snap.exists()) {
              throw new Error(
                `"${entry.liveListing.cropName}" is not published in the cloud ledger yet.`
              );
            }
            const data = snap.data() as Omit<HarvestListing, 'id'>;
            if (data.status !== 'active' || data.availableKg <= 0) {
              throw new Error(`"${data.cropName}" is already sold out.`);
            }
            if (entry.item.quantityKg > data.availableKg) {
              throw new Error(
                `Only ${data.availableKg.toLocaleString()} kg left for "${data.cropName}".`
              );
            }
          }

          for (let i = 0; i < prepared.length; i += 1) {
            const snap = snaps[i];
            const entry = prepared[i];
            const data = snap.data() as Omit<HarvestListing, 'id'>;
            const nextAvailableKg = data.availableKg - entry.item.quantityKg;
            const nextStatus = nextAvailableKg <= 0 ? 'sold_out' : 'active';

            const orderPayload: Record<string, unknown> = {
              ...entry.baseOrderDoc,
              farmerId: data.farmerId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (
              typeof data.farmerPiUid === 'string' &&
              BLUEPRINT_LIMITS.ID_PATTERN.test(data.farmerPiUid)
            ) {
              orderPayload.farmerPiUid = data.farmerPiUid;
            }
            if (entry.liveListing.ghanaPostGps) {
              orderPayload.pickupGhanaPostGps = entry.liveListing.ghanaPostGps;
            }
            if (params.deliveryGhanaPostGps) {
              orderPayload.deliveryGhanaPostGps = params.deliveryGhanaPostGps;
            }
            if (params.deliveryPlusCode) {
              orderPayload.deliveryPlusCode = params.deliveryPlusCode;
            }
            if (params.deliveryLandmark) {
              orderPayload.deliveryLandmark = params.deliveryLandmark;
            }
            if (userProfile?.piUsername || piSession?.username) {
              orderPayload.buyerPiUsername = (
                piSession?.username ||
                userProfile?.piUsername ||
                ''
              ).slice(0, BLUEPRINT_LIMITS.PI_USERNAME_MAX);
            }
            orderPayload.buyerPiUid = piSession.uid;

            tx.set(doc(db, 'orders', entry.orderId), orderPayload);
            tx.update(doc(db, 'listings', entry.liveListing.id), {
              availableKg: nextAvailableKg,
              status: nextStatus,
              lastOrderId: entry.orderId,
              updatedAt: serverTimestamp(),
            });

            createdOrders.push({
              ...entry.builtOrder,
              farmerId: data.farmerId,
              ...(typeof data.farmerPiUid === 'string' ? { farmerPiUid: data.farmerPiUid } : {}),
            });
          }
        });
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message.includes('sold out') ||
            error.message.includes('kg left') ||
            error.message.includes('cloud ledger'))
        ) {
          throw error;
        }
        handleFirestoreError(error, OperationType.WRITE, 'orders');
        return;
      }
    }

    setCart([]);

    if (authUser && createdOrders.length > 0) {
      for (const createdOrder of createdOrders) {
        void emitTradeLifecycleAlert({
          recipientIds: [
            createdOrder.farmerId,
            ...(createdOrder.logisticsMode === 'local_distributor'
              ? [createdOrder.distributorOwnerId]
              : []),
          ],
          alertId: `order-${createdOrder.id}`,
          triggerKey: `order:created:${createdOrder.id}`,
          triggerType: 'order_escrow',
          title: `New Wholesale Order · ${createdOrder.orderNumber}`,
          body: `${createdOrder.buyerName} staged ${createdOrder.quantityKg.toLocaleString()} kg ${createdOrder.cropName} (${createdOrder.totalPi.toFixed(2)} π) awaiting Pi escrow funding.`,
          url: '/#orders',
          metadata: {
            orderId: createdOrder.id,
            orderNumber: createdOrder.orderNumber,
            cropName: createdOrder.cropName,
            event: 'order_created',
          },
        });
      }
    }

    if (createdOrders.length >= 1) {
      setPendingEscrowOrder(createdOrders[0]);
      setEscrowOrderId(createdOrders[0].id);
      setActiveWorkspaceTab('orders');
      showNotice(
        createdOrders.length === 1
          ? `Contract ${createdOrders[0].orderNumber} staged${
              validBatchId ? ` in batch ${validBatchId}` : ''
            } and inventory reserved. Complete Pi payment in the Escrow Contract window to lock funds.`
          : `Created ${createdOrders.length} wholesale contracts${
              validBatchId ? ` grouped under Shipment Batch ${validBatchId}` : ''
            } and reserved inventory. Manage or fund them in your Order Ledger.`
      );
    }
  };

  const syncOrderToPiSandboxServer = async (order: WholesaleOrder) => {
    if (authUser || !piSession || !piSession.verifiedByServer) return;
    const token = piSession.chatToken || piSession.accessToken;
    if (!token) return;
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ order }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          order?: WholesaleOrder;
          listing?: HarvestListing;
        };
        if (data?.order) {
          setPiServerOrders((prev) => {
            const filtered = prev.filter((o) => o.id !== data.order!.id);
            return [data.order!, ...filtered];
          });
        }
        if (data?.listing) {
          setServerPiListings((prev) => {
            const filtered = prev.filter((l) => l.id !== data.listing!.id);
            return [data.listing!, ...filtered];
          });
        }
      }
    } catch {
      // Non-blocking Pi Sandbox ledger sync
    }
  };

  const getUploadAuthTokens = async (): Promise<{ authToken: string; piToken?: string } | null> => {
    const rawPiAccessToken = piSession?.accessToken || undefined;
    const piToken = rawPiAccessToken || piSession?.chatToken || undefined;
    if (authUser) {
      const authToken = await authUser.getIdToken();
      return { authToken, ...(piToken ? { piToken } : {}) };
    }
    if (piToken) {
      return {
        authToken: piSession?.chatToken || piToken,
        ...(rawPiAccessToken ? { piToken: rawPiAccessToken } : {}),
      };
    }
    return null;
  };

  // Helper to update Pi-session-only local orders cleanly and sync to Pi Sandbox server
  const updateLocalPiOrder = (orderId: string, patch: Partial<WholesaleOrder>) => {
    let updatedSnapshot: WholesaleOrder | null = null;
    setLocalPiOrders((prev) =>
      prev.map((o) => {
        if (o.id === orderId) {
          updatedSnapshot = { ...o, ...patch };
          return updatedSnapshot;
        }
        return o;
      })
    );
    setPiServerOrders((prev) =>
      prev.map((o) => {
        if (o.id === orderId) {
          const next = { ...o, ...patch };
          if (!updatedSnapshot) updatedSnapshot = next;
          return next;
        }
        return o;
      })
    );
    setPendingEscrowOrder((prev) => {
      if (prev && prev.id === orderId) {
        const next = { ...prev, ...patch };
        if (!updatedSnapshot) updatedSnapshot = next;
        return next;
      }
      return prev;
    });
    if (updatedSnapshot) {
      void syncOrderToPiSandboxServer(updatedSnapshot);
    }
  };

  // Order Lifecycle & Pi Sandbox / Mainnet Escrow + A2U Payout Settlement
  const persistEscrowFunding = async (
    order: WholesaleOrder,
    settlement: {
      mode: 'mainnet' | 'sandbox';
      paymentId: string;
      txid: string;
      buyerPiUsername?: string;
      userUid?: string;
    }
  ) => {
    if (settlement.mode !== 'mainnet') {
      throw new Error('Only verified Pi Mainnet escrow funding is permitted.');
    }

    const tokens = await getUploadAuthTokens();
    const verifiedFunding = await verifyOrderEscrowFunding({
      orderId: order.id,
      paymentId: settlement.paymentId,
      txid: settlement.txid,
      amountPi: order.totalPi,
      authTokens: tokens,
    });

    if (verifiedFunding.network !== 'mainnet') {
      throw new Error('Escrow verification rejected: only Pi Mainnet payments are accepted.');
    }

    const buyerPiName = settlement.buyerPiUsername || piSession?.username || userProfile?.piUsername;
    const buyerPiUid =
      verifiedFunding.userUid || settlement.userUid || piSession?.uid || userProfile?.piUid;
    const verifiedMode = 'mainnet' as const;
    const noticeMsg = `Pi Mainnet escrow locked (${settlement.txid}) for ${order.orderNumber}.`;

    if (!authUser && piSession) {
      const fundedAtMs = Date.now();
      const dispatchHours = order.dispatchSlaHours || DEFAULT_DISPATCH_SLA_HOURS;
      const inspectHours = order.escrowInspectionHours || 48;
      updateLocalPiOrder(order.id, {
        status: 'escrow_funded',
        piPaymentId: settlement.paymentId,
        piTxId: settlement.txid,
        paymentMode: verifiedMode,
        escrowFundedAtMs: fundedAtMs,
        ...(order.logisticsMode === 'local_distributor'
          ? { dispatchDeadlineAtMs: fundedAtMs + dispatchHours * 3_600_000 }
          : {
              inspectionDeadlineAtMs:
                fundedAtMs + (inspectHours + FARM_PICKUP_PICKUP_GRACE_HOURS) * 3_600_000,
            }),
        ...(buyerPiName ? { buyerPiUsername: buyerPiName.slice(0, BLUEPRINT_LIMITS.PI_USERNAME_MAX) } : {}),
        ...(buyerPiUid && BLUEPRINT_LIMITS.ID_PATTERN.test(buyerPiUid) ? { buyerPiUid } : {}),
      });
      showNotice(noticeMsg);
      return;
    }

    const updatePayload: Record<string, unknown> = {
      status: 'escrow_funded',
      piPaymentId: settlement.paymentId,
      piTxId: settlement.txid,
      paymentMode: verifiedMode,
      escrowFundedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (buyerPiName) {
      updatePayload.buyerPiUsername = buyerPiName.slice(0, BLUEPRINT_LIMITS.PI_USERNAME_MAX);
    }
    if (buyerPiUid && BLUEPRINT_LIMITS.ID_PATTERN.test(buyerPiUid)) {
      updatePayload.buyerPiUid = buyerPiUid;
    }

    try {
      await updateDoc(doc(db, 'orders', order.id), updatePayload);
      void emitTradeLifecycleAlert({
        recipientIds: [
          order.farmerId,
          ...(order.logisticsMode === 'local_distributor' ? [order.distributorOwnerId] : []),
        ],
        alertId: `order-${order.id}`,
        triggerKey: `order:funded:${order.id}`,
        triggerType: 'order_escrow',
        title: `Pi Escrow Funded · ${order.orderNumber}`,
        body: `${order.buyerName} locked ${order.totalPi.toFixed(2)} π in escrow for ${order.quantityKg.toLocaleString()} kg ${order.cropName}. Ready for dispatch.`,
        url: '/#orders',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          event: 'escrow_funded',
        },
      });
      showNotice(noticeMsg);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handlePayWithPi = async (
    order: WholesaleOrder,
    onStageChange?: (stage: PiCheckoutStage, detail?: string) => void
  ) => {
    if (!piSession?.uid) {
      throw new Error(
        'Pi-only payment gate: connect your Pi Network account inside Pi Browser before paying.'
      );
    }
    const authTokens = await getUploadAuthTokens();
    const settlement = await settleOrderWithPi({
      orderId: order.id,
      orderNumber: order.orderNumber,
      amountPi: order.totalPi,
      memo: `Agric on Pi Escrow ${order.orderNumber}: ${order.quantityKg}kg ${order.cropName}`,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        listingId: order.listingId,
        escrow: true,
        sandbox: false,
      },
      serverKeyConfigured: piServerConfigured,
      sandbox: false,
      authTokens,
      onStageChange,
    });
    await persistEscrowFunding(order, settlement);
  };

  const handleFundEscrow = async (order: WholesaleOrder) => {
    setEscrowOrderId(order.id);
  };

  const handleAttachFarmerPiUid = async (order: WholesaleOrder) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid || order.farmerId !== activeUid) {
      throw new Error('Only the producing farm account can link a Pi payout UID to this order.');
    }

    let resolvedPiUid = piSession?.uid || userProfile?.piUid || '';
    if (!resolvedPiUid) {
      const signedSession = await handlePiSignIn(activeRegistrationRole || 'farmer');
      resolvedPiUid = signedSession.uid;
    }

    if (!resolvedPiUid || !BLUEPRINT_LIMITS.ID_PATTERN.test(resolvedPiUid)) {
      throw new Error('Sign in with Pi Network first to attach your verified Pi UID.');
    }

    if (!authUser && piSession) {
      updateLocalPiOrder(order.id, {
        farmerPiUid: resolvedPiUid,
        ...(userProfile?.piWalletAddress ? { farmerPiWallet: userProfile.piWalletAddress } : {}),
      });
      showNotice(`Linked your verified Pi payout UID to ${order.orderNumber}.`);
      return;
    }

    const patch: Record<string, unknown> = {
      farmerPiUid: resolvedPiUid,
      updatedAt: serverTimestamp(),
    };
    if (userProfile?.piWalletAddress) {
      patch.farmerPiWallet = userProfile.piWalletAddress;
    }

    try {
      await updateDoc(doc(db, 'orders', order.id), patch);
      if (order.listingId) {
        const ownedLot = myDbListings.find((l) => l.id === order.listingId);
        if (ownedLot && ownedLot.farmerPiUid !== resolvedPiUid) {
          await updateDoc(doc(db, 'listings', order.listingId), {
            farmerPiUid: resolvedPiUid,
            ...(piSession?.username || userProfile?.piUsername
              ? { farmerPiUsername: (piSession?.username || userProfile?.piUsername || '').slice(0, 64) }
              : {}),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
      showNotice(`Linked your verified Pi payout UID to ${order.orderNumber}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const settleOrderA2uIfLive = async (
    order: WholesaleOrder,
    direction: PiA2uDirection,
    explicitRecipientUid?: string
  ): Promise<{
    isLive: true;
    piPayoutPaymentId: string;
    piPayoutTxId: string;
    piPayoutDirection: PiA2uDirection;
    piPayoutRecipientUid: string;
    piPayoutStatus: 'completed';
    piPayoutAmountPi: number;
  }> => {
    const isLiveOrder =
      order.paymentMode === 'mainnet' &&
      Boolean(order.piPaymentId) &&
      !order.piPaymentId.startsWith('PI-PREVIEW-');

    const fallbackListing = activeListings.find((l) => l.id === order.listingId);
    const resolvedFallbackProducerUid =
      explicitRecipientUid ||
      order.farmerPiUid ||
      fallbackListing?.farmerPiUid ||
      (order.farmerId === effectiveUid ? piSession?.uid || userProfile?.piUid || '' : '');

    if (!isLiveOrder) {
      throw new Error(
        'Cannot settle or release escrow: this contract has not been funded with a verified Pi Mainnet escrow payment yet. Complete Pi escrow checkout first.'
      );
    }

    if (
      order.piPayoutStatus === 'completed' &&
      order.piPayoutDirection === direction &&
      order.piPayoutPaymentId &&
      order.piPayoutTxId &&
      order.piPayoutRecipientUid
    ) {
      return {
        isLive: true,
        piPayoutPaymentId: order.piPayoutPaymentId,
        piPayoutTxId: order.piPayoutTxId,
        piPayoutDirection: order.piPayoutDirection,
        piPayoutRecipientUid: order.piPayoutRecipientUid,
        piPayoutStatus: 'completed',
        piPayoutAmountPi: order.piPayoutAmountPi ?? order.totalPi,
      };
    }

    if (direction === 'producer_release' && !resolvedFallbackProducerUid) {
      throw new Error(
        `Cannot execute live Pi A2U payout yet: producer "${order.farmName}" has not linked their Pi UID to this contract. Ask the farmer to connect Pi or click "Link Pi Payout UID" inside Escrow Details.`
      );
    }

    const piToken = piSession?.chatToken || piSession?.accessToken || undefined;
    const bearerToken = authUser ? await authUser.getIdToken() : piToken || '';
    if (!bearerToken) {
      throw new Error('Verified authentication session required to execute live Pi A2U settlement.');
    }

    const memo =
      direction === 'buyer_refund'
        ? `Agric on Pi Refund ${order.orderNumber} (${order.cropName})`
        : `Agric on Pi Release ${order.orderNumber} (${order.cropName})`;

    const settled = await executePiA2uSettlement({
      orderId: order.id,
      orderNumber: order.orderNumber,
      sourcePaymentId: order.piPaymentId,
      direction,
      amountPi: order.totalPi,
      ...(direction === 'producer_release' ? { recipientUid: resolvedFallbackProducerUid } : {}),
      memo,
      bearerToken,
      ...(authUser && piToken ? { piToken } : {}),
    });

    if (settled.order && typeof settled.order === 'object') {
      const serverOrd = settled.order as WholesaleOrder;
      setPiServerOrders((prev) => [serverOrd, ...prev.filter((o) => o.id !== serverOrd.id)]);
    }
    if (settled.listing && typeof settled.listing === 'object') {
      const serverLst = settled.listing as HarvestListing;
      setServerPiListings((prev) => [serverLst, ...prev.filter((l) => l.id !== serverLst.id)]);
    }

    return {
      isLive: true,
      piPayoutPaymentId: settled.payout.paymentId,
      piPayoutTxId: settled.payout.txid,
      piPayoutDirection: settled.payout.direction,
      piPayoutRecipientUid: settled.payout.recipientUid,
      piPayoutStatus: 'completed',
      piPayoutAmountPi: settled.payout.amountPi,
    };
  };

  const handleMarkInTransit = async (
    order: WholesaleOrder,
    dispatchNotes?: string,
    dispatchMeta?: DispatchMetadataInput
  ) => {
    const farmerPiUid =
      order.farmerPiUid ||
      piSession?.uid ||
      userProfile?.piUid;
    const farmerPiWallet = order.farmerPiWallet || userProfile?.piWalletAddress;
    const nowMs = Date.now();
    const cleanPlate = dispatchMeta?.carrierVehiclePlate?.trim().toUpperCase().slice(0, 32);
    const cleanDriverName = dispatchMeta?.carrierDriverName?.trim().slice(0, 80);
    const cleanDriverPhone = dispatchMeta?.carrierDriverPhone?.trim().slice(0, 32);
    const initialCheckpointLabel = cleanPlate
      ? `Dispatched from origin · Vehicle ${cleanPlate}`
      : 'Dispatched from origin loading bay';

    if (!authUser && piSession) {
      const inspectHours = order.escrowInspectionHours || 48;
      updateLocalPiOrder(order.id, {
        status: 'in_transit',
        dispatchedAtMs: nowMs,
        inspectionDeadlineAtMs: nowMs + inspectHours * 3_600_000,
        trackingStage: 'departed_origin',
        lastCheckpointLabel: initialCheckpointLabel,
        lastCheckpointAtMs: nowMs,
        ...(dispatchNotes ? { dispatchNotes: dispatchNotes.slice(0, 240) } : {}),
        ...(farmerPiUid ? { farmerPiUid } : {}),
        ...(farmerPiWallet ? { farmerPiWallet } : {}),
        ...(cleanPlate ? { carrierVehiclePlate: cleanPlate } : {}),
        ...(cleanDriverName ? { carrierDriverName: cleanDriverName } : {}),
        ...(cleanDriverPhone ? { carrierDriverPhone: cleanDriverPhone } : {}),
        ...(dispatchMeta?.estimatedArrivalAtMs
          ? { estimatedArrivalAtMs: dispatchMeta.estimatedArrivalAtMs }
          : {}),
        ...(typeof dispatchMeta?.coldChainTargetMinC === 'number'
          ? { coldChainTargetMinC: dispatchMeta.coldChainTargetMinC }
          : {}),
        ...(typeof dispatchMeta?.coldChainTargetMaxC === 'number'
          ? { coldChainTargetMaxC: dispatchMeta.coldChainTargetMaxC }
          : {}),
        ...(typeof dispatchMeta?.coldChainMaxHumidityPct === 'number'
          ? { coldChainMaxHumidityPct: dispatchMeta.coldChainMaxHumidityPct }
          : {}),
      });
      if (dispatchMeta) {
        const tokens = await getUploadAuthTokens();
        if (tokens?.authToken) {
          void fetch(`/api/orders/${order.id}/tracking`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${tokens.authToken}`,
              ...(tokens.piToken ? { 'X-Pi-Token': tokens.piToken } : {}),
            },
            body: JSON.stringify({
              eventType: 'checkpoint',
              stage: 'departed_origin',
              checkpointLabel: initialCheckpointLabel,
              carrierVehiclePlate: cleanPlate,
              carrierDriverName: cleanDriverName,
              carrierDriverPhone: cleanDriverPhone,
              estimatedArrivalAtMs: dispatchMeta.estimatedArrivalAtMs,
              coldChainTargetMinC: dispatchMeta.coldChainTargetMinC,
              coldChainTargetMaxC: dispatchMeta.coldChainTargetMaxC,
              coldChainMaxHumidityPct: dispatchMeta.coldChainMaxHumidityPct,
              notes: dispatchNotes,
            }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data: { event?: ShipmentTrackingEvent } | null) => {
              if (data?.event) {
                setActiveOrderTrackingEvents((prev) => [data.event!, ...prev]);
              }
            })
            .catch(() => {
              // Non-blocking Pi ledger waypoint seed
            });
        }
      }
      showNotice(`Order ${order.orderNumber} dispatched and marked In Transit.`);
      return;
    }

    const updatePayload: Record<string, unknown> = {
      status: 'in_transit',
      dispatchedAt: serverTimestamp(),
      trackingStage: 'departed_origin',
      lastCheckpointLabel: initialCheckpointLabel,
      lastCheckpointAtMs: nowMs,
      updatedAt: serverTimestamp(),
    };
    if (dispatchNotes) {
      updatePayload.dispatchNotes = dispatchNotes.slice(0, 240);
    }
    if (farmerPiUid && BLUEPRINT_LIMITS.ID_PATTERN.test(farmerPiUid)) {
      updatePayload.farmerPiUid = farmerPiUid;
    }
    if (farmerPiWallet) {
      updatePayload.farmerPiWallet = farmerPiWallet.slice(0, BLUEPRINT_LIMITS.PI_WALLET_MAX);
    }
    if (cleanPlate) updatePayload.carrierVehiclePlate = cleanPlate;
    if (cleanDriverName) updatePayload.carrierDriverName = cleanDriverName;
    if (cleanDriverPhone) updatePayload.carrierDriverPhone = cleanDriverPhone;
    if (dispatchMeta?.estimatedArrivalAtMs) {
      updatePayload.estimatedArrivalAtMs = dispatchMeta.estimatedArrivalAtMs;
    }
    if (typeof dispatchMeta?.coldChainTargetMinC === 'number') {
      updatePayload.coldChainTargetMinC = dispatchMeta.coldChainTargetMinC;
    }
    if (typeof dispatchMeta?.coldChainTargetMaxC === 'number') {
      updatePayload.coldChainTargetMaxC = dispatchMeta.coldChainTargetMaxC;
    }
    if (typeof dispatchMeta?.coldChainMaxHumidityPct === 'number') {
      updatePayload.coldChainMaxHumidityPct = dispatchMeta.coldChainMaxHumidityPct;
    }

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.id), updatePayload);
      if (dispatchMeta && authUser) {
        const eventId = makeSafeId('trk');
        const actorName = (
          userProfile?.organization?.trim() ||
          userProfile?.displayName?.trim() ||
          order.farmName?.trim() ||
          'Verified Producer'
        ).slice(0, 100);
        batch.set(doc(db, 'orders', order.id, 'trackingEvents', eventId), {
          orderId: order.id,
          eventType: 'checkpoint',
          stage: 'departed_origin',
          checkpointLabel: initialCheckpointLabel,
          ...(cleanPlate ? { carrierVehiclePlate: cleanPlate } : {}),
          ...(cleanDriverName ? { carrierDriverName: cleanDriverName } : {}),
          ...(cleanDriverPhone ? { carrierDriverPhone: cleanDriverPhone } : {}),
          ...(dispatchMeta.estimatedArrivalAtMs
            ? { estimatedArrivalAtMs: dispatchMeta.estimatedArrivalAtMs }
            : {}),
          ...(dispatchNotes ? { notes: dispatchNotes.slice(0, 300) } : {}),
          recordedByUid: authUser.uid,
          recordedByName: actorName,
          recordedByRole: 'farmer',
          recordedAtMs: nowMs,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      void emitTradeLifecycleAlert({
        recipientIds: [order.buyerId, order.buyerPiUid],
        alertId: `order-${order.id}`,
        triggerKey: `order:dispatched:${order.id}`,
        triggerType: 'shipment_tracking',
        title: `Shipment Dispatched · ${order.orderNumber}`,
        body: `${order.farmName} marked ${order.quantityKg.toLocaleString()} kg ${order.cropName} In Transit${
          cleanPlate ? ` (Vehicle ${cleanPlate})` : ''
        }.`,
        url: '/#orders',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          event: 'in_transit',
        },
      });
      showNotice(`Order ${order.orderNumber} dispatched and marked In Transit.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleLogTrackingEvent = async (
    order: WholesaleOrder,
    input: LogTrackingEventInput
  ) => {
    const nowMs = Date.now();
    const baseThresholds = resolveColdChainThresholds(order);
    const targetMinC =
      typeof input.coldChainTargetMinC === 'number'
        ? input.coldChainTargetMinC
        : baseThresholds.minC;
    const targetMaxC =
      typeof input.coldChainTargetMaxC === 'number'
        ? Math.max(targetMinC, input.coldChainTargetMaxC)
        : baseThresholds.maxC;
    const targetMaxHumidity =
      typeof input.coldChainMaxHumidityPct === 'number'
        ? input.coldChainMaxHumidityPct
        : baseThresholds.maxHumidityPct;

    const hasSensorReading =
      typeof input.temperatureC === 'number' || typeof input.humidityPct === 'number';
    const coldChainAlert = hasSensorReading
      ? isColdChainReadingBreached({
          temperatureC: input.temperatureC,
          humidityPct: input.humidityPct,
          minC: targetMinC,
          maxC: targetMaxC,
          maxHumidityPct: targetMaxHumidity,
        })
      : false;

    const cleanLabel = input.checkpointLabel.trim().slice(0, 140);
    const cleanPlate = input.carrierVehiclePlate?.trim().toUpperCase().slice(0, 32);
    const cleanDriverName = input.carrierDriverName?.trim().slice(0, 80);
    const cleanDriverPhone = input.carrierDriverPhone?.trim().slice(0, 32);
    const cleanGhanaPost = input.ghanaPostGps?.trim().toUpperCase().slice(0, 20);
    const cleanPlusCode = input.plusCode?.trim().toUpperCase().slice(0, 32);
    const cleanNotes = input.notes?.trim().slice(0, 300);

    const isFirestoreBacked = Boolean(
      authUser &&
        (buyerOrders.some((o) => o.id === order.id) ||
          farmerOrders.some((o) => o.id === order.id) ||
          distributorOrders.some((o) => o.id === order.id) ||
          adminDbDisputedOrders.some((o) => o.id === order.id))
    );

    if (!isFirestoreBacked) {
      const tokens = await getUploadAuthTokens();
      if (tokens?.authToken) {
        try {
          const res = await fetch(`/api/orders/${order.id}/tracking`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${tokens.authToken}`,
              ...(tokens.piToken ? { 'X-Pi-Token': tokens.piToken } : {}),
            },
            body: JSON.stringify(input),
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              event?: ShipmentTrackingEvent;
              order?: WholesaleOrder;
            };
            if (payload.order) {
              updateLocalPiOrder(order.id, payload.order);
            }
            if (payload.event) {
              setActiveOrderTrackingEvents((prev) => [
                payload.event!,
                ...prev.filter((e) => e.id !== payload.event!.id),
              ]);
            }
            showNotice(
              coldChainAlert
                ? `Cold-chain excursion logged for ${order.orderNumber}.`
                : `Live tracking updated for ${order.orderNumber}.`
            );
            return;
          }
          if (res.status !== 404) {
            const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
            throw new Error(errBody?.error || 'Unable to record shipment telemetry.');
          }
        } catch (err) {
          if (err instanceof Error && !err.message.includes('Failed to fetch')) {
            throw err;
          }
        }
      }

      // Local-only fallback when operating offline
      const actorUid = effectiveUid || order.farmerId;
      const actorRole: TrackingActorRole = isAdmin
        ? 'admin'
        : order.distributorOwnerId === actorUid || userProfile?.role === 'distributor'
        ? 'distributor'
        : 'farmer';
      const actorName = (
        userProfile?.organization ||
        userProfile?.displayName ||
        piSession?.username ||
        order.farmName
      )
        .trim()
        .slice(0, 100);
      const localEvent: ShipmentTrackingEvent = {
        id: makeSafeId('trk'),
        orderId: order.id,
        eventType: input.eventType,
        ...(input.stage ? { stage: input.stage } : {}),
        checkpointLabel: cleanLabel,
        ...(cleanGhanaPost ? { ghanaPostGps: cleanGhanaPost } : {}),
        ...(cleanPlusCode ? { plusCode: cleanPlusCode } : {}),
        ...(typeof input.latitude === 'number' ? { latitude: input.latitude } : {}),
        ...(typeof input.longitude === 'number' ? { longitude: input.longitude } : {}),
        ...(typeof input.temperatureC === 'number' ? { temperatureC: input.temperatureC } : {}),
        ...(typeof input.humidityPct === 'number' ? { humidityPct: input.humidityPct } : {}),
        ...(hasSensorReading ? { coldChainAlert } : {}),
        ...(input.estimatedArrivalAtMs ? { estimatedArrivalAtMs: input.estimatedArrivalAtMs } : {}),
        ...(cleanPlate ? { carrierVehiclePlate: cleanPlate } : {}),
        ...(cleanDriverName ? { carrierDriverName: cleanDriverName } : {}),
        ...(cleanDriverPhone ? { carrierDriverPhone: cleanDriverPhone } : {}),
        ...(cleanNotes ? { notes: cleanNotes } : {}),
        recordedByUid: actorUid,
        recordedByName: actorName,
        recordedByRole: actorRole,
        recordedAtMs: nowMs,
      };
      setLocalTrackingByOrderId((prev) => ({
        ...prev,
        [order.id]: [localEvent, ...(prev[order.id] || [])],
      }));
      setActiveOrderTrackingEvents((prev) => [localEvent, ...prev]);
      updateLocalPiOrder(order.id, {
        ...(cleanPlate ? { carrierVehiclePlate: cleanPlate } : {}),
        ...(cleanDriverName ? { carrierDriverName: cleanDriverName } : {}),
        ...(cleanDriverPhone ? { carrierDriverPhone: cleanDriverPhone } : {}),
        ...(input.estimatedArrivalAtMs ? { estimatedArrivalAtMs: input.estimatedArrivalAtMs } : {}),
        ...(input.stage ? { trackingStage: input.stage } : {}),
        lastCheckpointLabel: cleanLabel,
        lastCheckpointAtMs: nowMs,
        ...(typeof input.latitude === 'number' && typeof input.longitude === 'number'
          ? {
              liveLocationLat: input.latitude,
              liveLocationLng: input.longitude,
              liveLocationUpdatedAtMs: nowMs,
              liveLocationSharing: input.liveLocationSharing ?? true,
            }
          : typeof input.liveLocationSharing === 'boolean'
          ? { liveLocationSharing: input.liveLocationSharing }
          : {}),
        coldChainTargetMinC: targetMinC,
        coldChainTargetMaxC: targetMaxC,
        coldChainMaxHumidityPct: targetMaxHumidity,
        ...(typeof input.temperatureC === 'number' ? { latestTempC: input.temperatureC } : {}),
        ...(typeof input.humidityPct === 'number' ? { latestHumidityPct: input.humidityPct } : {}),
        coldChainBreachCount: (order.coldChainBreachCount || 0) + (coldChainAlert ? 1 : 0),
        trackingEventCount: (order.trackingEventCount || 0) + 1,
      });
      showNotice(`Live tracking updated for ${order.orderNumber}.`);
      return;
    }

    if (!authUser) return;
    const isAssignedDist =
      order.logisticsMode === 'local_distributor' &&
      (order.distributorOwnerId === authUser.uid ||
        (userProfile?.role === 'distributor' &&
          userProfile.organization.trim().toLowerCase() ===
            order.distributorName.trim().toLowerCase()));
    const actorRole: TrackingActorRole = isAdmin
      ? 'admin'
      : isAssignedDist
      ? 'distributor'
      : 'farmer';
    const actorName = (
      userProfile?.organization?.trim() ||
      userProfile?.displayName?.trim() ||
      authUser.displayName?.trim() ||
      (isAssignedDist ? order.distributorName : order.farmName)?.trim() ||
      'Verified Carrier'
    ).slice(0, 100);

    const eventId = makeSafeId('trk');
    const eventDoc: Record<string, unknown> = {
      orderId: order.id,
      eventType: input.eventType,
      checkpointLabel: cleanLabel,
      recordedByUid: authUser.uid,
      recordedByName: actorName,
      recordedByRole: actorRole,
      recordedAtMs: nowMs,
      createdAt: serverTimestamp(),
    };
    if (input.stage) eventDoc.stage = input.stage;
    if (cleanGhanaPost) eventDoc.ghanaPostGps = cleanGhanaPost;
    if (cleanPlusCode) eventDoc.plusCode = cleanPlusCode;
    if (typeof input.latitude === 'number' && typeof input.longitude === 'number') {
      eventDoc.latitude = Number(input.latitude.toFixed(6));
      eventDoc.longitude = Number(input.longitude.toFixed(6));
    }
    if (typeof input.temperatureC === 'number') {
      eventDoc.temperatureC = Number(input.temperatureC.toFixed(1));
    }
    if (typeof input.humidityPct === 'number') {
      eventDoc.humidityPct = Number(input.humidityPct.toFixed(1));
    }
    if (hasSensorReading) {
      eventDoc.coldChainAlert = coldChainAlert;
    }
    if (input.estimatedArrivalAtMs) {
      eventDoc.estimatedArrivalAtMs = Math.round(input.estimatedArrivalAtMs);
    }
    if (cleanPlate) eventDoc.carrierVehiclePlate = cleanPlate;
    if (cleanDriverName) eventDoc.carrierDriverName = cleanDriverName;
    if (cleanDriverPhone) eventDoc.carrierDriverPhone = cleanDriverPhone;
    if (cleanNotes) eventDoc.notes = cleanNotes;

    const orderSummaryPatch: Record<string, unknown> = {
      lastCheckpointLabel: cleanLabel,
      lastCheckpointAtMs: nowMs,
      coldChainTargetMinC: targetMinC,
      coldChainTargetMaxC: targetMaxC,
      coldChainMaxHumidityPct: targetMaxHumidity,
      coldChainBreachCount: (order.coldChainBreachCount || 0) + (coldChainAlert ? 1 : 0),
      trackingEventCount: (order.trackingEventCount || 0) + 1,
      updatedAt: serverTimestamp(),
    };
    if (input.stage) orderSummaryPatch.trackingStage = input.stage;
    if (cleanPlate) orderSummaryPatch.carrierVehiclePlate = cleanPlate;
    if (cleanDriverName) orderSummaryPatch.carrierDriverName = cleanDriverName;
    if (cleanDriverPhone) orderSummaryPatch.carrierDriverPhone = cleanDriverPhone;
    if (input.estimatedArrivalAtMs) {
      orderSummaryPatch.estimatedArrivalAtMs = Math.round(input.estimatedArrivalAtMs);
    }
    if (typeof input.latitude === 'number' && typeof input.longitude === 'number') {
      orderSummaryPatch.liveLocationLat = Number(input.latitude.toFixed(6));
      orderSummaryPatch.liveLocationLng = Number(input.longitude.toFixed(6));
      orderSummaryPatch.liveLocationUpdatedAtMs = nowMs;
      orderSummaryPatch.liveLocationSharing = input.liveLocationSharing ?? true;
    } else if (typeof input.liveLocationSharing === 'boolean') {
      orderSummaryPatch.liveLocationSharing = input.liveLocationSharing;
    }
    if (typeof input.temperatureC === 'number') {
      orderSummaryPatch.latestTempC = Number(input.temperatureC.toFixed(1));
    }
    if (typeof input.humidityPct === 'number') {
      orderSummaryPatch.latestHumidityPct = Number(input.humidityPct.toFixed(1));
    }

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', order.id, 'trackingEvents', eventId), eventDoc);
      batch.update(doc(db, 'orders', order.id), orderSummaryPatch);
      await batch.commit();
      if (coldChainAlert) {
        const readings: string[] = [];
        if (typeof input.temperatureC === 'number') readings.push(`${input.temperatureC.toFixed(1)}°C`);
        if (typeof input.humidityPct === 'number') readings.push(`${input.humidityPct.toFixed(1)}% RH`);
        void emitTradeLifecycleAlert({
          recipientIds: [order.buyerId, order.farmerId],
          alertId: `trk-${order.id}`,
          triggerKey: `trk:coldchain:${eventId}`,
          triggerType: 'dispute_alert',
          title: `Cold-Chain Excursion Alert · ${order.orderNumber}`,
          body: `${cleanLabel}: reading ${readings.join(' / ')} exceeded target (${targetMinC}–${targetMaxC}°C, ≤${targetMaxHumidity}% RH) on ${order.cropName}.`,
          url: '/#orders',
          metadata: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            cropName: order.cropName,
            event: 'cold_chain_excursion',
          },
        });
      } else if (
        input.stage ||
        input.eventType === 'eta_update' ||
        input.eventType === 'checkpoint'
      ) {
        void emitTradeLifecycleAlert({
          recipientIds: [order.buyerId, order.farmerId],
          alertId: `trk-${order.id}`,
          triggerKey: input.stage
            ? `trk:stage:${order.id}:${input.stage}`
            : `trk:update:${order.id}:${input.eventType}`,
          triggerType: 'shipment_tracking',
          title: `Transit Checkpoint · ${order.orderNumber}`,
          body: `${cleanLabel}${
            input.estimatedArrivalAtMs
              ? ` · ETA ${new Date(input.estimatedArrivalAtMs).toLocaleString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : ''
          }`,
          url: '/#orders',
          metadata: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            cropName: order.cropName,
            ...(input.stage ? { stage: input.stage } : {}),
            event: 'shipment_waypoint',
          },
        });
      }
      showNotice(
        coldChainAlert
          ? `Cold-chain excursion alert logged for ${order.orderNumber}.`
          : `Live tracking updated for ${order.orderNumber}.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}/trackingEvents/${eventId}`);
    }
  };

  const buildPodFields = (podData?: ProofOfDeliveryPayload): ProofOfDeliveryPayload => {
    if (!podData) return {};
    const signerName = (podData.proofOfDeliverySignerName || '').trim().slice(0, 100);
    return {
      ...(podData.proofOfDeliveryPhotos && podData.proofOfDeliveryPhotos.length > 0
        ? { proofOfDeliveryPhotos: podData.proofOfDeliveryPhotos }
        : {}),
      ...(podData.proofOfDeliverySignatureUrl
        ? { proofOfDeliverySignatureUrl: podData.proofOfDeliverySignatureUrl }
        : {}),
      ...(podData.proofOfDeliverySignatureUrl && signerName
        ? { proofOfDeliverySignerName: signerName }
        : {}),
    };
  };

  const resolvePodPayloadOnline = async (
    podData?: ProofOfDeliveryPayload
  ): Promise<ProofOfDeliveryPayload | undefined> => {
    if (!podData) return undefined;
    const hasPendingPhoto = Boolean(
      podData.proofOfDeliveryPhotos?.some((p) => isOfflinePendingUrl(p.url))
    );
    const hasPendingSig = Boolean(
      podData.proofOfDeliverySignatureUrl &&
        isOfflinePendingUrl(podData.proofOfDeliverySignatureUrl)
    );
    if (!hasPendingPhoto && !hasPendingSig) {
      return podData;
    }
    const tokens = await getUploadAuthTokens();
    if (!tokens?.authToken) {
      throw new Error('Sign in with Pi or Google to upload queued POD attachments.');
    }
    const uploaded = await resolveAndUploadOfflinePod({
      task: {
        id: 'inline_pod',
        kind: 'manual_delivery',
        orderId: 'inline',
        orderNumber: 'inline',
        cropName: 'Produce',
        podPhotos: podData.proofOfDeliveryPhotos || [],
        podSignatureUrl: podData.proofOfDeliverySignatureUrl,
        podSignerName: podData.proofOfDeliverySignerName,
        status: 'queued',
        attempts: 0,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      },
      authToken: tokens.authToken,
      piToken: tokens.piToken,
    });
    if (uploaded.podPhotos.length === 0 && !uploaded.podSignatureUrl) {
      return undefined;
    }
    return {
      ...(uploaded.podPhotos.length > 0 ? { proofOfDeliveryPhotos: uploaded.podPhotos } : {}),
      ...(uploaded.podSignatureUrl
        ? { proofOfDeliverySignatureUrl: uploaded.podSignatureUrl }
        : {}),
      ...(uploaded.podSignatureUrl && uploaded.podSignerName
        ? { proofOfDeliverySignerName: uploaded.podSignerName }
        : {}),
    };
  };

  const handleConfirmDelivery = async (
    order: WholesaleOrder,
    resolutionNotes?: string,
    podData?: ProofOfDeliveryPayload
  ) => {
    const confirmerName = (
      userProfile?.organization ||
      userProfile?.displayName ||
      authUser?.displayName ||
      (piSession ? `@${piSession.username}` : 'Wholesale Buyer')
    ).slice(0, BLUEPRINT_LIMITS.ORG_MAX);

    const resolvedPodData = await resolvePodPayloadOnline(podData);
    const payout = await settleOrderA2uIfLive(order, 'producer_release');
    const podFields = buildPodFields(resolvedPodData);

      if (!authUser && piSession) {
      updateLocalPiOrder(order.id, {
        status: 'delivered',
        deliveryConfirmedVia: 'manual',
        deliveryConfirmedByUid: piSession.uid,
        deliveryConfirmedByName: confirmerName,
        ...podFields,
        piPayoutDirection: payout.piPayoutDirection,
        piPayoutStatus: payout.piPayoutStatus,
        piPayoutAmountPi: payout.piPayoutAmountPi,
        ...(payout.piPayoutPaymentId ? { piPayoutPaymentId: payout.piPayoutPaymentId } : {}),
        ...(payout.piPayoutTxId ? { piPayoutTxId: payout.piPayoutTxId } : {}),
        ...(payout.piPayoutRecipientUid ? { piPayoutRecipientUid: payout.piPayoutRecipientUid } : {}),
        ...(resolutionNotes ? { resolutionNotes: resolutionNotes.slice(0, 300) } : {}),
      });
      void refreshServerPriceHistory();
      showNotice(
        `Delivery confirmed for ${order.orderNumber}. Live Pi A2U payout sent (${payout.piPayoutTxId}).`
      );
      return;
    }
    const updatePayload: Record<string, unknown> = {
      status: 'delivered',
      deliveryConfirmedVia: 'manual',
      ...(authUser ? { deliveryConfirmedByUid: authUser.uid } : {}),
      deliveryConfirmedByName: confirmerName,
      ...podFields,
      piPayoutDirection: payout.piPayoutDirection,
      piPayoutStatus: payout.piPayoutStatus,
      piPayoutAmountPi: payout.piPayoutAmountPi,
      piPayoutAt: serverTimestamp(),
      escrowClosedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payout.piPayoutPaymentId) updatePayload.piPayoutPaymentId = payout.piPayoutPaymentId;
    if (payout.piPayoutTxId) updatePayload.piPayoutTxId = payout.piPayoutTxId;
    if (payout.piPayoutRecipientUid) updatePayload.piPayoutRecipientUid = payout.piPayoutRecipientUid;
    if (resolutionNotes) {
      updatePayload.resolutionNotes = resolutionNotes.slice(0, 300);
    }
    try {
      await updateDoc(doc(db, 'orders', order.id), updatePayload);
      void recordSettledTradeToFirestore(
        {
          ...order,
          status: 'delivered',
          deliveryConfirmedVia: 'manual',
          ...(authUser ? { deliveryConfirmedByUid: authUser.uid } : {}),
        },
        Date.now()
      );
      void emitTradeLifecycleAlert({
        recipientIds: [order.farmerId, order.buyerId],
        alertId: `order-${order.id}`,
        triggerKey: `order:delivered:${order.id}`,
        triggerType: 'order_escrow',
        title: `Delivery Confirmed & Pi Released · ${order.orderNumber}`,
        body: `${confirmerName} confirmed delivery on ${order.orderNumber}. ${order.totalPi.toFixed(
          2
        )} π released via Pi A2U.`,
        url: '/#orders',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          event: 'order_delivered',
        },
      });
      showNotice(
        `Delivery confirmed for ${order.orderNumber}. Live Pi A2U payout sent (${payout.piPayoutTxId}).`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleExecuteOrderQrDeliveryConfirmation = async (
    parsed: ParsedOrderQr,
    manualReleaseCode?: string,
    podData?: ProofOfDeliveryPayload
  ): Promise<OrderQrScanOutcome> => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid) {
      throw new Error(
        'Sign in with Pi or Google as the assigned distributor or buyer to confirm delivery.'
      );
    }

    let existingOrder: WholesaleOrder | null =
      mergedOrders.find(
        (o) =>
          (parsed.orderId && o.id === parsed.orderId) ||
          (parsed.orderNumber &&
            o.orderNumber.toUpperCase() === parsed.orderNumber.toUpperCase())
      ) || null;

    if (
      !existingOrder &&
      authUser &&
      parsed.orderId &&
      BLUEPRINT_LIMITS.ID_PATTERN.test(parsed.orderId)
    ) {
      try {
        const snap = await getDoc(doc(db, 'orders', parsed.orderId));
        if (snap.exists()) {
          existingOrder = {
            id: snap.id,
            ...(snap.data() as Omit<WholesaleOrder, 'id'>),
          };
        }
      } catch {
        // Org-matched distributors may not have get access prior to blind QR update; continue cleanly.
      }
    }

    const targetOrderId =
      existingOrder?.id ||
      (parsed.orderId && BLUEPRINT_LIMITS.ID_PATTERN.test(parsed.orderId) ? parsed.orderId : '');
    if (!targetOrderId) {
      throw new Error(
        'Order reference not found. Scan the full Order Waybill QR PNG or paste a valid order code.'
      );
    }

    if (existingOrder) {
      if (existingOrder.status === 'delivered') {
        throw new Error(
          'Delivery has already been confirmed for this order and Pi escrow is released.'
        );
      }
      if (existingOrder.status === 'pending_pi_payment') {
        throw new Error(
          'Pi escrow has not been funded for this order yet. Fund escrow before confirming delivery.'
        );
      }
      if (
        existingOrder.status !== 'escrow_funded' &&
        existingOrder.status !== 'in_transit'
      ) {
        throw new Error(
          `Order status "${existingOrder.status}" cannot be confirmed for delivery via QR.`
        );
      }
    }

    const releaseCode = (manualReleaseCode || parsed.releaseCode || '').trim().toUpperCase();
    if (!releaseCode) {
      throw new Error('RELEASE_CODE_REQUIRED');
    }

    if (
      existingOrder?.escrowReleaseCode &&
      releaseCode !== existingOrder.escrowReleaseCode.trim().toUpperCase()
    ) {
      throw new Error(
        'Escrow release code does not match this contract. Verify you scanned the official Order Waybill QR.'
      );
    }

    const confirmerName = (
      userProfile?.organization ||
      userProfile?.displayName ||
      authUser?.displayName ||
      (piSession ? `@${piSession.username}` : 'Assigned Distributor')
    ).slice(0, BLUEPRINT_LIMITS.ORG_MAX);
    const resolutionNotes = `Delivery confirmed via Order QR scan by ${confirmerName}.`.slice(
      0,
      300
    );
    const resolvedPodData = await resolvePodPayloadOnline(podData);
    const podFields = buildPodFields(resolvedPodData);

    if (authUser) {
      if (!existingOrder) {
        throw new Error(
          'Could not load this wholesale contract from the ledger. Ensure you are signed in as the buyer or assigned local distributor.'
        );
      }

      const qrPayout = await settleOrderA2uIfLive(existingOrder, 'producer_release');

      try {
        await updateDoc(doc(db, 'orders', targetOrderId), {
          status: 'delivered',
          verifiedReleaseCode: releaseCode.slice(0, 16),
          deliveryConfirmedVia: 'qr_scan',
          deliveryConfirmedByUid: authUser.uid,
          deliveryConfirmedByName: confirmerName,
          ...podFields,
          piPayoutDirection: qrPayout.piPayoutDirection,
          piPayoutStatus: qrPayout.piPayoutStatus,
          piPayoutAmountPi: qrPayout.piPayoutAmountPi,
          piPayoutAt: serverTimestamp(),
          piPayoutPaymentId: qrPayout.piPayoutPaymentId,
          piPayoutTxId: qrPayout.piPayoutTxId,
          piPayoutRecipientUid: qrPayout.piPayoutRecipientUid,
          resolutionNotes,
          escrowClosedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'permission-denied') {
          throw new Error(
            'Verification denied: confirm you are signed in as the assigned distributor or buyer, the release code matches, and live Pi A2U settlement prerequisites are satisfied.'
          );
        }
        throw err;
      }

      const confirmedOrder: WholesaleOrder = {
        ...existingOrder,
        status: 'delivered',
        verifiedReleaseCode: releaseCode.slice(0, 16),
        deliveryConfirmedVia: 'qr_scan',
        deliveryConfirmedByUid: authUser.uid,
        deliveryConfirmedByName: confirmerName,
        ...podFields,
        piPayoutDirection: qrPayout.piPayoutDirection,
        piPayoutStatus: qrPayout.piPayoutStatus,
        piPayoutAmountPi: qrPayout.piPayoutAmountPi,
        piPayoutPaymentId: qrPayout.piPayoutPaymentId,
        piPayoutTxId: qrPayout.piPayoutTxId,
        piPayoutRecipientUid: qrPayout.piPayoutRecipientUid,
        resolutionNotes,
      };

      void recordSettledTradeToFirestore(confirmedOrder, Date.now());
      void emitTradeLifecycleAlert({
        recipientIds: [confirmedOrder.farmerId, confirmedOrder.buyerId],
        alertId: `order-${confirmedOrder.id}`,
        triggerKey: `order:delivered:${confirmedOrder.id}`,
        triggerType: 'order_escrow',
        title: `QR Delivery Confirmed & Pi Released · ${confirmedOrder.orderNumber}`,
        body: `${confirmerName} verified QR delivery for ${confirmedOrder.orderNumber}. ${confirmedOrder.totalPi.toFixed(
          2
        )} π released via Pi A2U.`,
        url: '/#orders',
        metadata: {
          orderId: confirmedOrder.id,
          orderNumber: confirmedOrder.orderNumber,
          cropName: confirmedOrder.cropName,
          event: 'order_delivered',
        },
      });
      showNotice(
        `QR delivery confirmed for ${confirmedOrder.orderNumber}. Live Pi A2U payout sent (${qrPayout.piPayoutTxId}).`
      );
      return { order: confirmedOrder };
    }

    // Standalone Pi Sandbox / Pi Browser confirmation path (server-enforced escrow settlement required)
    const token = piSession?.chatToken || piSession?.accessToken;
    if (!piSession?.verifiedByServer || !token) {
      throw new Error(
        'Verified Pi Browser session required to confirm delivery and release Pi escrow.'
      );
    }

    const res = await fetch(`/api/orders/${encodeURIComponent(targetOrderId)}/confirm-delivery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        releaseCode,
        confirmedByName: confirmerName,
        resolutionNotes,
        ...podFields,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      order?: WholesaleOrder;
      error?: string;
    } | null;

    if (!res.ok || !data?.order) {
      throw new Error(
        data?.error || 'Unable to confirm delivery and settle Pi escrow on server.'
      );
    }

    const updatedOrder = data.order;
    setPiServerOrders((prev) => {
      const filtered = prev.filter((o) => o.id !== updatedOrder.id);
      return [updatedOrder, ...filtered];
    });
    setLocalPiOrders((prev) =>
      prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
    );
    setPendingEscrowOrder((prev) =>
      prev && prev.id === updatedOrder.id ? updatedOrder : prev
    );
    void refreshServerPriceHistory();
    showNotice(
      `QR delivery confirmed for ${updatedOrder.orderNumber}. Live Pi A2U payout sent (${updatedOrder.piPayoutTxId || 'verified'}).`
    );
    return { order: updatedOrder };
  };

  const handleQueueOfflineQrDelivery = async (params: {
    parsed: ParsedOrderQr;
    manualReleaseCode?: string;
    podData?: ProofOfDeliveryPayload;
    order?: WholesaleOrder | null;
  }) => {
    const orderNumber =
      params.order?.orderNumber || params.parsed.orderNumber || params.parsed.orderId || 'Order';
    await enqueueOfflineDeliveryTask({
      kind: 'qr_delivery',
      orderId: params.order?.id || params.parsed.orderId || orderNumber,
      orderNumber,
      cropName: params.order?.cropName || params.parsed.cropName || 'Wholesale Produce',
      actorUid: effectiveUid || undefined,
      parsedQr: params.parsed,
      manualReleaseCode: (
        params.manualReleaseCode ||
        params.parsed.releaseCode ||
        ''
      )
        .trim()
        .toUpperCase(),
      podPhotos: params.podData?.proofOfDeliveryPhotos || [],
      podSignatureUrl: params.podData?.proofOfDeliverySignatureUrl,
      podSignerName: params.podData?.proofOfDeliverySignerName,
    });
    showNotice(t('offline.queuedDeliveryToast', { orderNumber }));
  };

  const handleQueueOfflineManualDelivery = async (
    order: WholesaleOrder,
    resolutionNotes?: string,
    podData?: ProofOfDeliveryPayload
  ) => {
    await enqueueOfflineDeliveryTask({
      kind: 'manual_delivery',
      orderId: order.id,
      orderNumber: order.orderNumber,
      cropName: order.cropName,
      actorUid: effectiveUid || undefined,
      resolutionNotes,
      podPhotos: podData?.proofOfDeliveryPhotos || [],
      podSignatureUrl: podData?.proofOfDeliverySignatureUrl,
      podSignerName: podData?.proofOfDeliverySignerName,
    });
    showNotice(t('offline.queuedDeliveryToast', { orderNumber: order.orderNumber }));
  };

  const flushOfflineDeliveryQueue = async (targetTaskId?: string) => {
    if (syncingQueueRef.current || !isOnline || !isAnySignedIn) return;
    syncingQueueRef.current = true;
    setOfflineSyncing(true);
    let syncedCount = 0;
    try {
      const allTasks = await listOfflineDeliveryTasks();
      const candidates = allTasks.filter((task) => {
        if (targetTaskId && task.id !== targetTaskId) return false;
        if (!targetTaskId && task.status === 'failed') return false;
        if (task.actorUid && effectiveUid && task.actorUid !== effectiveUid) return false;
        return true;
      });

      for (const task of candidates) {
        await updateOfflineDeliveryTask({
          ...task,
          status: 'syncing',
          attempts: task.attempts + 1,
          lastError: undefined,
        });

        try {
          const tokens = await getUploadAuthTokens();
          if (!tokens?.authToken) {
            await updateOfflineDeliveryTask({ ...task, status: 'queued' });
            break;
          }

          const uploadedPod = await resolveAndUploadOfflinePod({
            task,
            authToken: tokens.authToken,
            piToken: tokens.piToken,
          });
          const podPayload: ProofOfDeliveryPayload | undefined =
            uploadedPod.podPhotos.length > 0 || uploadedPod.podSignatureUrl
              ? {
                  ...(uploadedPod.podPhotos.length > 0
                    ? { proofOfDeliveryPhotos: uploadedPod.podPhotos }
                    : {}),
                  ...(uploadedPod.podSignatureUrl
                    ? { proofOfDeliverySignatureUrl: uploadedPod.podSignatureUrl }
                    : {}),
                  ...(uploadedPod.podSignatureUrl && uploadedPod.podSignerName
                    ? { proofOfDeliverySignerName: uploadedPod.podSignerName }
                    : {}),
                }
              : undefined;

          if (task.kind === 'qr_delivery' && task.parsedQr) {
            await handleExecuteOrderQrDeliveryConfirmation(
              task.parsedQr,
              task.manualReleaseCode,
              podPayload
            );
          } else {
            let targetOrder =
              mergedOrders.find((o) => o.id === task.orderId) || null;
            if (!targetOrder && authUser && BLUEPRINT_LIMITS.ID_PATTERN.test(task.orderId)) {
              const snap = await getDoc(doc(db, 'orders', task.orderId));
              if (snap.exists()) {
                targetOrder = {
                  id: snap.id,
                  ...(snap.data() as Omit<WholesaleOrder, 'id'>),
                };
              }
            }
            if (!targetOrder) {
              throw new Error(`Order ${task.orderNumber || task.orderId} is not available in this session.`);
            }
            if (targetOrder.status !== 'delivered') {
              await handleConfirmDelivery(targetOrder, task.resolutionNotes, podPayload);
            }
          }

          await removeOfflineDeliveryTask(task.id);
          syncedCount += 1;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unable to sync offline record.';
          if (message.toLowerCase().includes('already been confirmed')) {
            await removeOfflineDeliveryTask(task.id);
            continue;
          }
          if (isLikelyNetworkError(err)) {
            await updateOfflineDeliveryTask({
              ...task,
              status: 'queued',
              lastError: undefined,
            });
            break;
          }
          await updateOfflineDeliveryTask({
            ...task,
            status: 'failed',
            lastError: message.slice(0, 220),
          });
        }
      }

      if (syncedCount > 0) {
        showNotice(t('offline.syncedDeliveryToast', { count: syncedCount }));
      }
    } finally {
      syncingQueueRef.current = false;
      setOfflineSyncing(false);
    }
  };

  flushOfflineQueueRef.current = flushOfflineDeliveryQueue;

  useEffect(() => {
    if (!isOnline || !isAnySignedIn) return;
    if (offlineTasks.some((item) => item.status === 'queued')) {
      void flushOfflineQueueRef.current();
    }
  }, [isOnline, isAnySignedIn, offlineTasks.length]);

  const handleOpenDispute = async (
    order: WholesaleOrder,
    disputeReason: string,
    disputeEvidence?: MediaAttachment[]
  ) => {
    const hasEvidence = Boolean(disputeEvidence && disputeEvidence.length > 0);
    if (!authUser && piSession) {
      updateLocalPiOrder(order.id, {
        status: 'disputed',
        disputeReason: disputeReason.slice(0, 300),
        ...(hasEvidence ? { disputeEvidence } : {}),
      });
      showNotice(`Escrow frozen for ${order.orderNumber} while dispute is reviewed.`);
      return;
    }
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'disputed',
        disputeReason: disputeReason.slice(0, 300),
        ...(hasEvidence ? { disputeEvidence } : {}),
        updatedAt: serverTimestamp(),
      });
      void emitTradeLifecycleAlert({
        recipientIds: [order.buyerId, order.farmerId],
        alertId: `order-${order.id}`,
        triggerKey: `order:disputed:${order.id}`,
        triggerType: 'dispute_alert',
        title: `Escrow Dispute Opened · ${order.orderNumber}`,
        body: `Escrow frozen (${order.totalPi.toFixed(2)} π) on ${order.orderNumber}: ${disputeReason.slice(0, 180)}`,
        url: '/#orders',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          event: 'dispute_opened',
        },
      });
      showNotice(`Escrow frozen for ${order.orderNumber} while dispute is reviewed.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleAddDisputeEvidence = async (
    order: WholesaleOrder,
    disputeEvidence: MediaAttachment[]
  ) => {
    if (!authUser && piSession) {
      updateLocalPiOrder(order.id, { disputeEvidence });
      showNotice(
        `Saved ${disputeEvidence.length} dispute evidence file${disputeEvidence.length === 1 ? '' : 's'} for ${order.orderNumber}.`
      );
      return;
    }
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        disputeEvidence,
        updatedAt: serverTimestamp(),
      });
      showNotice(
        `Saved ${disputeEvidence.length} dispute evidence file${disputeEvidence.length === 1 ? '' : 's'} for ${order.orderNumber}.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleEscalateDispute = async (
    order: WholesaleOrder,
    escalationNotes?: string
  ) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid) {
      throw new Error('Sign in required to escalate a dispute.');
    }
    if (order.status !== 'disputed') {
      throw new Error('Only disputed contracts can be escalated for admin arbitration.');
    }
    const cleanedNotes = (escalationNotes || '')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.DISPUTE_NOTES_MAX);

    if (!authUser && piSession) {
      updateLocalPiOrder(order.id, {
        disputeEscalated: true,
        disputeEscalatedByUid: piSession.uid,
        ...(cleanedNotes ? { disputeEscalationNotes: cleanedNotes } : {}),
      });
      showNotice(
        `Escalated ${order.orderNumber} to the Compliance & Escrow Arbitration Queue.`
      );
      return;
    }

    if (!authUser) return;
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        disputeEscalated: true,
        disputeEscalatedByUid: authUser.uid,
        ...(cleanedNotes ? { disputeEscalationNotes: cleanedNotes } : {}),
        updatedAt: serverTimestamp(),
      });
      void emitTradeLifecycleAlert({
        recipientIds: [order.buyerId, order.farmerId],
        notifyAdmins: true,
        alertId: `order-${order.id}`,
        triggerKey: `order:escalated:${order.id}`,
        triggerType: 'dispute_alert',
        title: `Dispute Escalated to Arbitration · ${order.orderNumber}`,
        body: `${order.orderNumber} (${order.totalPi.toFixed(2)} π · ${order.cropName}) was escalated to Compliance Arbitration.`,
        url: '/#admin',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          event: 'dispute_escalated',
        },
      });
      showNotice(
        `Escalated ${order.orderNumber} to the Compliance & Escrow Arbitration Queue.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleVerifyPartnerKyc = async (
    partner: AdminQueuePartner,
    nextStatus: PartnerVerificationStatus,
    notes?: string
  ) => {
    if (!isAdmin) {
      throw new Error('Administrator privileges required to review partner KYC.');
    }
    const cleanedNotes = (notes || '')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.VERIFICATION_NOTES_MAX);
    if (nextStatus === 'rejected' && cleanedNotes.length < 3) {
      throw new Error('Provide review feedback (at least 3 characters) when rejecting KYC.');
    }

    const reviewerName = (
      userProfile?.displayName ||
      authUser?.displayName ||
      authUser?.email ||
      (piSession ? `@${piSession.username}` : 'Agric on Pi Compliance Admin')
    ).slice(0, 100);

    if (partner.ledgerSource === 'cloud') {
      try {
        await updateDoc(doc(db, 'producers', partner.id), {
          verificationStatus: nextStatus,
          verificationNotes: cleanedNotes ? cleanedNotes : deleteField(),
          reviewedByName: reviewerName,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showNotice(
          `Updated KYC status for ${partner.businessName} to ${nextStatus.toUpperCase()}.`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `producers/${partner.id}`);
      }
      return;
    }

    const tokens = await getUploadAuthTokens();
    if (!tokens?.authToken) {
      throw new Error('Verified administrator authentication token required.');
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.authToken}`,
    };
    if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;

    const res = await fetch(
      `/api/admin/producers/${encodeURIComponent(partner.id)}/verify`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          verificationStatus: nextStatus,
          verificationNotes: cleanedNotes,
          reviewedByName: reviewerName,
        }),
      }
    );
    const payload = (await res.json().catch(() => ({}))) as {
      producer?: Producer;
      error?: string;
    };
    if (!res.ok || !payload?.producer) {
      throw new Error(payload?.error || 'Unable to update partner KYC status.');
    }
    const updated = payload.producer;
    setAdminPiProducers((prev) => [updated, ...prev.filter((p) => p.id !== updated.id)]);
    setServerPiProducers((prev) => [updated, ...prev.filter((p) => p.id !== updated.id)]);
    setLocalPiProducers((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p))
    );
    showNotice(
      `Updated KYC status for ${updated.businessName} to ${nextStatus.toUpperCase()}.`
    );
  };

  const handleAdminArbitrateOrder = async (
    order: AdminQueueDispute,
    decision: 'producer_release' | 'buyer_refund' | 'partial_split',
    notes: string,
    _partialSplit?: {
      refundBuyerPi: number;
      releaseProducerPi: number;
      releaseDistributorPi: number;
    }
  ) => {
    if (!isAdmin) {
      throw new Error('Administrator privileges required to arbitrate escrow disputes.');
    }
    if (decision === 'partial_split') {
      throw new Error(
        'Partial split arbitration requires split-settlement backend endpoints; choose Full Release or Full Refund.'
      );
    }
    const cleanedNotes = notes.trim().slice(0, BLUEPRINT_LIMITS.DISPUTE_NOTES_MAX);
    if (cleanedNotes.length < 3) {
      throw new Error('Enter an arbitration ruling note (at least 3 characters).');
    }

    const arbitratorName = (
      userProfile?.displayName ||
      authUser?.displayName ||
      authUser?.email ||
      (piSession ? `@${piSession.username}` : 'Agric on Pi Compliance Admin')
    ).slice(0, 100);

    if (order.ledgerSource === 'cloud') {
      const payout = await settleOrderA2uIfLive(order, decision);
      const nextStatus = decision === 'buyer_refund' ? 'refunded' : 'delivered';
      const orderUpdate: Record<string, unknown> = {
        status: nextStatus,
        disputeArbitratedBy: arbitratorName,
        disputeArbitrationNotes: cleanedNotes,
        resolutionNotes: cleanedNotes,
        piPayoutDirection: payout.piPayoutDirection,
        piPayoutStatus: payout.piPayoutStatus,
        piPayoutAmountPi: payout.piPayoutAmountPi,
        piPayoutAt: serverTimestamp(),
        escrowClosedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (payout.piPayoutPaymentId) orderUpdate.piPayoutPaymentId = payout.piPayoutPaymentId;
      if (payout.piPayoutTxId) orderUpdate.piPayoutTxId = payout.piPayoutTxId;
      if (payout.piPayoutRecipientUid) {
        orderUpdate.piPayoutRecipientUid = payout.piPayoutRecipientUid;
      }

      try {
        await runTransaction(db, async (tx) => {
          const orderRef = doc(db, 'orders', order.id);
          const orderSnap = await tx.get(orderRef);
          if (!orderSnap.exists()) return;
          const currentOrder = orderSnap.data() as WholesaleOrder;
          if (currentOrder.status !== 'disputed') return;

          if (decision === 'buyer_refund') {
            const listingRef = doc(db, 'listings', order.listingId);
            const listingSnap = await tx.get(listingRef);
            tx.update(orderRef, orderUpdate);
            if (listingSnap.exists()) {
              const listingData = listingSnap.data() as HarvestListing;
              const restoredKg = listingData.availableKg + currentOrder.quantityKg;
              const restoredStatus = listingData.status === 'paused' ? 'paused' : 'active';
              tx.update(listingRef, {
                availableKg: restoredKg,
                status: restoredStatus,
                lastOrderId: order.id,
                updatedAt: serverTimestamp(),
              });
            }
          } else {
            tx.update(orderRef, orderUpdate);
          }
        });
        showNotice(
          decision === 'buyer_refund'
            ? `Arbitrated refund for ${order.orderNumber} via live Pi A2U (${payout.piPayoutTxId}) & restored ${order.quantityKg.toLocaleString()} kg.`
            : `Arbitrated release for ${order.orderNumber} via live Pi A2U (${payout.piPayoutTxId}).`
        );
        if (decision === 'producer_release') {
          void recordSettledTradeToFirestore(
            { ...order, status: 'delivered' },
            Date.now()
          );
        }
        void emitTradeLifecycleAlert({
          recipientIds: [order.buyerId, order.farmerId],
          alertId: `order-${order.id}`,
          triggerKey: `order:arbitrated:${order.id}`,
          triggerType: 'dispute_alert',
          title: `Arbitration Ruling · ${order.orderNumber}`,
          body:
            decision === 'buyer_refund'
              ? `Compliance arbitration refunded ${order.totalPi.toFixed(2)} π to the buyer (${cleanedNotes}).`
              : `Compliance arbitration released ${order.totalPi.toFixed(2)} π to ${order.farmName} (${cleanedNotes}).`,
          url: '/#orders',
          metadata: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            cropName: order.cropName,
            event: 'dispute_arbitrated',
          },
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      }
      return;
    }

    const tokens = await getUploadAuthTokens();
    if (!tokens?.authToken) {
      throw new Error('Verified administrator authentication token required.');
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.authToken}`,
    };
    if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;

    const res = await fetch(
      `/api/admin/orders/${encodeURIComponent(order.id)}/arbitrate`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          decision,
          notes: cleanedNotes,
          arbitratedBy: arbitratorName,
        }),
      }
    );
    const payload = (await res.json().catch(() => ({}))) as {
      order?: WholesaleOrder;
      listing?: HarvestListing;
      payout?: { txid?: string };
      error?: string;
    };
    if (!res.ok || !payload?.order) {
      throw new Error(payload?.error || 'Unable to arbitrate Pi disputed contract.');
    }

    const updatedOrder = payload.order;
    setAdminPiDisputedOrders((prev) => prev.filter((o) => o.id !== updatedOrder.id));
    setPiServerOrders((prev) =>
      [updatedOrder, ...prev.filter((o) => o.id !== updatedOrder.id)]
    );
    setLocalPiOrders((prev) =>
      prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
    );
    setPendingEscrowOrder((prev) =>
      prev && prev.id === updatedOrder.id ? updatedOrder : prev
    );
    if (payload.listing) {
      const updatedListing = payload.listing;
      setServerPiListings((prev) => [
        updatedListing,
        ...prev.filter((l) => l.id !== updatedListing.id),
      ]);
      setMyServerPiListings((prev) =>
        prev.map((l) => (l.id === updatedListing.id ? updatedListing : l))
      );
    }
    if (decision === 'producer_release') {
      void refreshServerPriceHistory();
    }

    showNotice(
      decision === 'buyer_refund'
        ? payload.payout?.txid
          ? `Arbitrated refund for ${updatedOrder.orderNumber} via live Pi A2U (${payload.payout.txid}).`
          : `Arbitrated preview refund for ${updatedOrder.orderNumber}.`
        : payload.payout?.txid
        ? `Arbitrated release for ${updatedOrder.orderNumber} via live Pi A2U (${payload.payout.txid}).`
        : `Arbitrated preview release for ${updatedOrder.orderNumber}.`
    );
  };

  const handleSubmitModerationReport = async (payload: {
    targetType: ModerationTargetType;
    targetId: string;
    targetLabel: string;
    reason: ModerationReportReason;
    details: string;
  }) => {
    const tokens = await getUploadAuthTokens();
    if (!tokens?.authToken) {
      throw new Error('Sign in with Pi or Google before submitting a safety report.');
    }

    const reporterName = (
      userProfile?.displayName ||
      authUser?.displayName ||
      (piSession ? `@${piSession.username}` : 'Marketplace Member')
    ).slice(0, 100);

    if (authUser && authUser.emailVerified) {
      const reportId = makeSafeId('rep');
      try {
        await setDoc(doc(db, 'moderationReports', reportId), {
          reporterId: authUser.uid,
          reporterName,
          targetType: payload.targetType,
          targetId: payload.targetId,
          targetLabel: payload.targetLabel,
          reason: payload.reason,
          details: payload.details,
          status: 'open',
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showNotice(`Safety report logged for ${payload.targetLabel}.`);
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `moderationReports/${reportId}`);
        return;
      }
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.authToken}`,
    };
    if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;

    const res = await fetch('/api/reports', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...payload,
        reporterName,
      }),
    });
    const resData = (await res.json().catch(() => ({}))) as {
      report?: ModerationReport;
      error?: string;
    };
    if (!res.ok || !resData?.report) {
      throw new Error(resData?.error || 'Unable to submit safety report.');
    }
    if (isAdmin) {
      setAdminPiReports((prev) => [resData.report!, ...prev]);
    }
    showNotice(`Safety report logged for ${payload.targetLabel}.`);
  };

  const handleResolveModerationReport = async (
    report: AdminQueueReport,
    status: ModerationReportStatus,
    actionTaken: ModerationReportAction,
    reviewNotes: string
  ) => {
    if (!isAdmin) {
      throw new Error('Administrator privileges required to resolve safety reports.');
    }
    const cleanedNotes = reviewNotes
      .trim()
      .slice(0, BLUEPRINT_LIMITS.REPORT_NOTES_MAX);
    if (status !== 'open' && cleanedNotes.length < 3) {
      throw new Error('Enter moderation review notes (at least 3 characters).');
    }

    const reviewerName = (
      userProfile?.displayName ||
      authUser?.displayName ||
      authUser?.email ||
      (piSession ? `@${piSession.username}` : 'Agric on Pi Compliance Admin')
    ).slice(0, 100);

    if (report.ledgerSource === 'cloud') {
      try {
        await updateDoc(doc(db, 'moderationReports', report.id), {
          status,
          actionTaken,
          reviewedByName: reviewerName,
          reviewNotes: cleanedNotes,
          updatedAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        });
        if (actionTaken === 'pause_listing' && report.targetType === 'listing') {
          await updateDoc(doc(db, 'listings', report.targetId), {
            status: 'paused',
            updatedAt: serverTimestamp(),
          });
        } else if (actionTaken === 'reject_partner' && report.targetType === 'partner') {
          await updateDoc(doc(db, 'producers', report.targetId), {
            verificationStatus: 'rejected',
            verificationNotes: cleanedNotes,
            reviewedByName: reviewerName,
            reviewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        showNotice(`Updated safety report for ${report.targetLabel} (${status}).`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `moderationReports/${report.id}`);
      }
      return;
    }

    const tokens = await getUploadAuthTokens();
    if (!tokens?.authToken) {
      throw new Error('Verified administrator authentication token required.');
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.authToken}`,
    };
    if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;

    const res = await fetch(`/api/admin/reports/${encodeURIComponent(report.id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        status,
        actionTaken,
        reviewNotes: cleanedNotes,
        reviewedByName: reviewerName,
      }),
    });
    const resData = (await res.json().catch(() => ({}))) as {
      report?: ModerationReport;
      listing?: HarvestListing;
      producer?: Producer;
      error?: string;
    };
    if (!res.ok || !resData?.report) {
      throw new Error(resData?.error || 'Unable to update safety report.');
    }

    setAdminPiReports((prev) => [
      resData.report!,
      ...prev.filter((r) => r.id !== resData.report!.id),
    ]);
    if (resData.listing) {
      setServerPiListings((prev) =>
        resData.listing!.status === 'paused'
          ? prev.filter((l) => l.id !== resData.listing!.id)
          : [resData.listing!, ...prev.filter((l) => l.id !== resData.listing!.id)]
      );
      setMyServerPiListings((prev) =>
        prev.map((l) => (l.id === resData.listing!.id ? resData.listing! : l))
      );
    }
    if (resData.producer) {
      setAdminPiProducers((prev) => [
        resData.producer!,
        ...prev.filter((p) => p.id !== resData.producer!.id),
      ]);
      setServerPiProducers((prev) => [
        resData.producer!,
        ...prev.filter((p) => p.id !== resData.producer!.id),
      ]);
    }
    showNotice(`Updated safety report for ${report.targetLabel} (${status}).`);
  };

  const handleResolveSupportTicket = async (
    ticket: SupportTicket,
    status: SupportTicketStatus,
    adminNotes: string
  ) => {
    if (!isAdmin) {
      throw new Error('Administrator privileges required to resolve support tickets.');
    }
    const cleanedNotes = adminNotes.trim().slice(0, 300);
    if (status === 'resolved' && cleanedNotes.length < 3) {
      throw new Error('Enter resolution notes (at least 3 characters).');
    }
    const tokens = await getUploadAuthTokens();
    if (!tokens?.authToken) {
      throw new Error('Verified administrator authentication token required.');
    }
    const reviewerName = (
      userProfile?.displayName ||
      authUser?.displayName ||
      authUser?.email ||
      (piSession ? `@${piSession.username}` : 'Agric on Pi Support Admin')
    ).slice(0, 100);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.authToken}`,
    };
    if (tokens.piToken) headers['X-Pi-Token'] = tokens.piToken;

    const res = await fetch(`/api/admin/support-tickets/${encodeURIComponent(ticket.id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        status,
        adminNotes: cleanedNotes,
        reviewedByName: reviewerName,
      }),
    });
    const resData = (await res.json().catch(() => ({}))) as {
      ticket?: SupportTicket;
      error?: string;
    };
    if (!res.ok || !resData?.ticket) {
      throw new Error(resData?.error || 'Unable to update support ticket.');
    }

    setAdminSupportTickets((prev) => [
      resData.ticket!,
      ...prev.filter((t) => t.id !== resData.ticket!.id),
    ]);
    showNotice(`Support ticket ${ticket.ticketNumber} marked ${status}.`);
  };

  const handleResolveRelease = async (
    order: WholesaleOrder,
    resolutionNotes?: string,
    podData?: ProofOfDeliveryPayload
  ) => {
    const payout = await settleOrderA2uIfLive(order, 'producer_release');
    const podFields = buildPodFields(podData);

    if (!authUser && piSession) {
      updateLocalPiOrder(order.id, {
        status: 'delivered',
        ...podFields,
        piPayoutDirection: payout.piPayoutDirection,
        piPayoutStatus: payout.piPayoutStatus,
        piPayoutAmountPi: payout.piPayoutAmountPi,
        ...(payout.piPayoutPaymentId ? { piPayoutPaymentId: payout.piPayoutPaymentId } : {}),
        ...(payout.piPayoutTxId ? { piPayoutTxId: payout.piPayoutTxId } : {}),
        ...(payout.piPayoutRecipientUid ? { piPayoutRecipientUid: payout.piPayoutRecipientUid } : {}),
        ...(resolutionNotes ? { resolutionNotes: resolutionNotes.slice(0, 300) } : {}),
      });
      void refreshServerPriceHistory();
      showNotice(
        `Dispute resolved for ${order.orderNumber}. Live Pi A2U payout sent (${payout.piPayoutTxId}).`
      );
      return;
    }
    const updatePayload: Record<string, unknown> = {
      status: 'delivered',
      ...podFields,
      piPayoutDirection: payout.piPayoutDirection,
      piPayoutStatus: payout.piPayoutStatus,
      piPayoutAmountPi: payout.piPayoutAmountPi,
      piPayoutAt: serverTimestamp(),
      escrowClosedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payout.piPayoutPaymentId) updatePayload.piPayoutPaymentId = payout.piPayoutPaymentId;
    if (payout.piPayoutTxId) updatePayload.piPayoutTxId = payout.piPayoutTxId;
    if (payout.piPayoutRecipientUid) updatePayload.piPayoutRecipientUid = payout.piPayoutRecipientUid;
    if (resolutionNotes) {
      updatePayload.resolutionNotes = resolutionNotes.slice(0, 300);
    }
    try {
      await updateDoc(doc(db, 'orders', order.id), updatePayload);
      void recordSettledTradeToFirestore(
        { ...order, status: 'delivered' },
        Date.now()
      );
      void emitTradeLifecycleAlert({
        recipientIds: [order.farmerId, order.buyerId],
        alertId: `order-${order.id}`,
        triggerKey: `order:delivered:${order.id}`,
        triggerType: 'order_escrow',
        title: `Dispute Resolved & Pi Released · ${order.orderNumber}`,
        body: `Dispute closed on ${order.orderNumber}. ${order.totalPi.toFixed(2)} π released to ${order.farmName}.`,
        url: '/#orders',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          event: 'order_delivered',
        },
      });
      showNotice(
        `Dispute resolved for ${order.orderNumber}. Live Pi A2U payout sent (${payout.piPayoutTxId}).`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleRefundEscrow = async (order: WholesaleOrder, resolutionNotes?: string) => {
    const payout = await settleOrderA2uIfLive(order, 'buyer_refund');

    if (!authUser && piSession) {
      updateLocalPiOrder(order.id, {
        status: 'refunded',
        piPayoutDirection: payout.piPayoutDirection,
        piPayoutStatus: payout.piPayoutStatus,
        piPayoutAmountPi: payout.piPayoutAmountPi,
        ...(payout.piPayoutPaymentId ? { piPayoutPaymentId: payout.piPayoutPaymentId } : {}),
        ...(payout.piPayoutTxId ? { piPayoutTxId: payout.piPayoutTxId } : {}),
        ...(payout.piPayoutRecipientUid ? { piPayoutRecipientUid: payout.piPayoutRecipientUid } : {}),
        ...(resolutionNotes ? { resolutionNotes: resolutionNotes.slice(0, 300) } : {}),
      });
      applyPiLocalStockRestoration(order.listingId, order.quantityKg, order.id);
      showNotice(
        `Live Pi A2U refund sent (${payout.piPayoutTxId}) & ${order.quantityKg.toLocaleString()} kg restored for ${order.orderNumber}.`
      );
      return;
    }
    const orderUpdate: Record<string, unknown> = {
      status: 'refunded',
      piPayoutDirection: payout.piPayoutDirection,
      piPayoutStatus: payout.piPayoutStatus,
      piPayoutAmountPi: payout.piPayoutAmountPi,
      piPayoutAt: serverTimestamp(),
      escrowClosedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payout.piPayoutPaymentId) orderUpdate.piPayoutPaymentId = payout.piPayoutPaymentId;
    if (payout.piPayoutTxId) orderUpdate.piPayoutTxId = payout.piPayoutTxId;
    if (payout.piPayoutRecipientUid) orderUpdate.piPayoutRecipientUid = payout.piPayoutRecipientUid;
    if (resolutionNotes) {
      orderUpdate.resolutionNotes = resolutionNotes.slice(0, 300);
    }
    try {
      await runTransaction(db, async (tx) => {
        const orderRef = doc(db, 'orders', order.id);
        const listingRef = doc(db, 'listings', order.listingId);
        const orderSnap = await tx.get(orderRef);
        const listingSnap = await tx.get(listingRef);
        if (!orderSnap.exists()) return;
        const currentOrder = orderSnap.data() as WholesaleOrder;
        if (currentOrder.status === 'refunded' || currentOrder.status === 'cancelled') return;

        tx.update(orderRef, orderUpdate);
        if (listingSnap.exists()) {
          const listingData = listingSnap.data() as HarvestListing;
          const restoredKg = listingData.availableKg + currentOrder.quantityKg;
          const restoredStatus = listingData.status === 'paused' ? 'paused' : 'active';
          tx.update(listingRef, {
            availableKg: restoredKg,
            status: restoredStatus,
            lastOrderId: order.id,
            updatedAt: serverTimestamp(),
          });
        }
      });
      void emitTradeLifecycleAlert({
        recipientIds: [order.buyerId, order.farmerId],
        alertId: `order-${order.id}`,
        triggerKey: `order:refunded:${order.id}`,
        triggerType: 'order_escrow',
        title: `Escrow Refunded · ${order.orderNumber}`,
        body: `${order.totalPi.toFixed(2)} π refunded on ${order.orderNumber} (${order.cropName}) and stock restored.`,
        url: '/#orders',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          event: 'order_refunded',
        },
      });
      showNotice(
        `Live Pi A2U refund sent (${payout.piPayoutTxId}) & ${order.quantityKg.toLocaleString()} kg restored for ${order.orderNumber}.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleCancelOrder = async (order: WholesaleOrder) => {
    if (!authUser && piSession) {
      updateLocalPiOrder(order.id, { status: 'cancelled' });
      applyPiLocalStockRestoration(order.listingId, order.quantityKg, order.id);
      showNotice(`Order ${order.orderNumber} cancelled and ${order.quantityKg.toLocaleString()} kg restored to stock.`);
      return;
    }
    try {
      await runTransaction(db, async (tx) => {
        const orderRef = doc(db, 'orders', order.id);
        const listingRef = doc(db, 'listings', order.listingId);
        const orderSnap = await tx.get(orderRef);
        const listingSnap = await tx.get(listingRef);
        if (!orderSnap.exists()) return;
        const currentOrder = orderSnap.data() as WholesaleOrder;
        if (currentOrder.status === 'cancelled' || currentOrder.status === 'refunded') return;

        tx.update(orderRef, {
          status: 'cancelled',
          escrowClosedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (listingSnap.exists()) {
          const listingData = listingSnap.data() as HarvestListing;
          const restoredKg = listingData.availableKg + currentOrder.quantityKg;
          const restoredStatus = listingData.status === 'paused' ? 'paused' : 'active';
          tx.update(listingRef, {
            availableKg: restoredKg,
            status: restoredStatus,
            lastOrderId: order.id,
            updatedAt: serverTimestamp(),
          });
        }
      });
      void emitTradeLifecycleAlert({
        recipientIds: [order.buyerId, order.farmerId],
        alertId: `order-${order.id}`,
        triggerKey: `order:cancelled:${order.id}`,
        triggerType: 'order_escrow',
        title: `Contract Cancelled · ${order.orderNumber}`,
        body: `${order.orderNumber} (${order.quantityKg.toLocaleString()} kg ${order.cropName}) was cancelled prior to Pi funding.`,
        url: '/#orders',
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cropName: order.cropName,
          event: 'order_cancelled',
        },
      });
      showNotice(`Order ${order.orderNumber} cancelled and ${order.quantityKg.toLocaleString()} kg restored to stock.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleEnforceOrderSla = async (order: WholesaleOrder) => {
    const sla = computeEscrowSlaState(order, Date.now());
    if (!sla.isBreached || !sla.enforcementAction) {
      throw new Error('This escrow contract does not have an expired SLA deadline yet.');
    }

    const isServerPiOrder = piServerOrders.some((o) => o.id === order.id);
    const isCloudOrder = Boolean(
      authUser &&
        (buyerOrders.some((o) => o.id === order.id) ||
          farmerOrders.some((o) => o.id === order.id) ||
          distributorOrders.some((o) => o.id === order.id))
    );

    if ((isServerPiOrder && !isCloudOrder) || (!authUser && piSession)) {
      if (piSession?.verifiedByServer) {
        const tokens = await getUploadAuthTokens();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (tokens?.authToken) headers.Authorization = `Bearer ${tokens.authToken}`;
        if (tokens?.piToken) headers['X-Pi-Token'] = tokens.piToken;

        const res = await fetch(
          `/api/orders/${encodeURIComponent(order.id)}/enforce-sla`,
          {
            method: 'POST',
            headers,
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          enforced?: boolean;
          reason?: string;
          error?: string;
          order?: WholesaleOrder;
          listing?: HarvestListing;
        };
        if (!res.ok) {
          throw new Error(data?.error || 'Unable to execute server SLA enforcement.');
        }
        if (data.order) {
          const enforcedOrder = data.order;
          setPiServerOrders((prev) => [
            enforcedOrder,
            ...prev.filter((o) => o.id !== enforcedOrder.id),
          ]);
          setLocalPiOrders((prev) =>
            prev.map((o) => (o.id === enforcedOrder.id ? enforcedOrder : o))
          );
          setPendingEscrowOrder((prev) =>
            prev && prev.id === enforcedOrder.id ? enforcedOrder : prev
          );
        }
        if (data.listing) {
          const restoredListing = data.listing;
          setServerPiListings((prev) => [
            restoredListing,
            ...prev.filter((l) => l.id !== restoredListing.id),
          ]);
        }
        if (data.enforced && sla.enforcementAction === 'sla_release_producer') {
          void refreshServerPriceHistory();
        }
        showNotice(
          data.enforced
            ? `SLA enforced for ${order.orderNumber}: ${
                sla.enforcementAction === 'auto_cancel_unpaid'
                  ? 'unpaid contract cancelled & inventory restored.'
                  : sla.enforcementAction === 'sla_refund_buyer'
                  ? 'buyer refunded in Pi & inventory restored.'
                  : 'Pi escrow released to producer.'
              }`
            : data.reason || `SLA check completed for ${order.orderNumber}.`
        );
        return;
      }

      if (sla.enforcementAction === 'auto_cancel_unpaid') {
        const nowMs = Date.now();
        updateLocalPiOrder(order.id, {
          status: 'cancelled',
          slaOutcome: 'auto_cancelled_unpaid',
          slaEnforcedAtMs: nowMs,
          escrowClosedAtMs: nowMs,
          resolutionNotes:
            'Auto-cancelled after 24h Pi funding SLA expired. Reserved harvest stock restored.',
        });
        applyPiLocalStockRestoration(order.listingId, order.quantityKg, order.id);
        showNotice(
          `24h funding SLA enforced: ${order.orderNumber} auto-cancelled and ${order.quantityKg.toLocaleString()} kg restored.`
        );
        return;
      }

      throw new Error(
        'Server-verified Pi authentication is required to execute automated Pi A2U SLA settlement.'
      );
    }

    if (!authUser) {
      throw new Error('Authenticated session required to enforce SLA rules.');
    }

    if (sla.enforcementAction === 'auto_cancel_unpaid') {
      try {
        await runTransaction(db, async (tx) => {
          const orderRef = doc(db, 'orders', order.id);
          const listingRef = doc(db, 'listings', order.listingId);
          const [orderSnap, listingSnap] = await Promise.all([
            tx.get(orderRef),
            tx.get(listingRef),
          ]);
          if (!orderSnap.exists()) return;
          const currentOrder = orderSnap.data() as WholesaleOrder;
          if (currentOrder.status !== 'pending_pi_payment') return;

          tx.update(orderRef, {
            status: 'cancelled',
            slaOutcome: 'auto_cancelled_unpaid',
            slaEnforcedAt: serverTimestamp(),
            escrowClosedAt: serverTimestamp(),
            resolutionNotes:
              'Auto-cancelled after 24h Pi funding SLA expired. Reserved stock restored.',
            updatedAt: serverTimestamp(),
          });
          if (listingSnap.exists()) {
            const listingData = listingSnap.data() as HarvestListing;
            const restoredKg = listingData.availableKg + currentOrder.quantityKg;
            const restoredStatus = listingData.status === 'paused' ? 'paused' : 'active';
            tx.update(listingRef, {
              availableKg: restoredKg,
              status: restoredStatus,
              lastOrderId: order.id,
              updatedAt: serverTimestamp(),
            });
          }
        });
        showNotice(
          `24h funding SLA enforced: ${order.orderNumber} auto-cancelled and ${order.quantityKg.toLocaleString()} kg restored.`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      }
      return;
    }

    if (sla.enforcementAction === 'sla_refund_buyer') {
      const payout = await settleOrderA2uIfLive(order, 'buyer_refund');
      const orderUpdate: Record<string, unknown> = {
        status: 'refunded',
        slaOutcome: 'auto_refunded_dispatch_overdue',
        slaEnforcedAt: serverTimestamp(),
        escrowClosedAt: serverTimestamp(),
        resolutionNotes:
          'SLA enforced: buyer refunded via Pi A2U after 72h producer dispatch deadline expired.',
        piPayoutDirection: payout.piPayoutDirection,
        piPayoutStatus: payout.piPayoutStatus,
        piPayoutAmountPi: payout.piPayoutAmountPi,
        piPayoutAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (payout.piPayoutPaymentId) orderUpdate.piPayoutPaymentId = payout.piPayoutPaymentId;
      if (payout.piPayoutTxId) orderUpdate.piPayoutTxId = payout.piPayoutTxId;
      if (payout.piPayoutRecipientUid) {
        orderUpdate.piPayoutRecipientUid = payout.piPayoutRecipientUid;
      }

      try {
        await runTransaction(db, async (tx) => {
          const orderRef = doc(db, 'orders', order.id);
          const listingRef = doc(db, 'listings', order.listingId);
          const [orderSnap, listingSnap] = await Promise.all([
            tx.get(orderRef),
            tx.get(listingRef),
          ]);
          if (!orderSnap.exists()) return;
          const currentOrder = orderSnap.data() as WholesaleOrder;
          if (currentOrder.status !== 'escrow_funded') return;

          tx.update(orderRef, orderUpdate);
          if (listingSnap.exists()) {
            const listingData = listingSnap.data() as HarvestListing;
            const restoredKg = listingData.availableKg + currentOrder.quantityKg;
            const restoredStatus = listingData.status === 'paused' ? 'paused' : 'active';
            tx.update(listingRef, {
              availableKg: restoredKg,
              status: restoredStatus,
              lastOrderId: order.id,
              updatedAt: serverTimestamp(),
            });
          }
        });
        showNotice(
          `72h dispatch SLA enforced: ${order.orderNumber} refunded in Pi (${payout.piPayoutTxId}) and stock restored.`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      }
      return;
    }

    // sla_release_producer
    const payout = await settleOrderA2uIfLive(order, 'producer_release');
    const releasePayload: Record<string, unknown> = {
      status: 'delivered',
      slaOutcome: 'auto_released_inspection_expired',
      slaEnforcedAt: serverTimestamp(),
      escrowClosedAt: serverTimestamp(),
      deliveryConfirmedVia: 'manual',
      deliveryConfirmedByUid: authUser.uid,
      deliveryConfirmedByName: 'Automated Inspection SLA',
      resolutionNotes:
        'SLA enforced: Pi escrow released to producer after buyer inspection window expired unchallenged.',
      piPayoutDirection: payout.piPayoutDirection,
      piPayoutStatus: payout.piPayoutStatus,
      piPayoutAmountPi: payout.piPayoutAmountPi,
      piPayoutAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payout.piPayoutPaymentId) releasePayload.piPayoutPaymentId = payout.piPayoutPaymentId;
    if (payout.piPayoutTxId) releasePayload.piPayoutTxId = payout.piPayoutTxId;
    if (payout.piPayoutRecipientUid) {
      releasePayload.piPayoutRecipientUid = payout.piPayoutRecipientUid;
    }

    try {
      await updateDoc(doc(db, 'orders', order.id), releasePayload);
      void recordSettledTradeToFirestore(
        {
          ...order,
          status: 'delivered',
          deliveryConfirmedVia: 'manual',
          deliveryConfirmedByUid: authUser.uid,
        },
        Date.now()
      );
      showNotice(
        `Inspection SLA enforced: ${order.orderNumber} auto-released in Pi (${payout.piPayoutTxId}).`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const slaAttemptedKeysRef = useRef<Set<string>>(new Set());
  const [slaSweepTick, setSlaSweepTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setSlaSweepTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!effectiveUid || mergedOrders.length === 0) return;
    const nowMs = Date.now();
    const candidates = mergedOrders.filter((order) => {
      if (['delivered', 'refunded', 'cancelled', 'disputed'].includes(order.status)) {
        return false;
      }
      const sla = computeEscrowSlaState(order, nowMs);
      if (!sla.isBreached || !sla.enforcementAction) return false;
      const attemptKey = `${order.id}:${sla.enforcementAction}:${order.status}`;
      if (slaAttemptedKeysRef.current.has(attemptKey)) return false;

      if (sla.enforcementAction === 'auto_cancel_unpaid') {
        return order.buyerId === effectiveUid || order.farmerId === effectiveUid;
      }
      if (sla.enforcementAction === 'sla_refund_buyer') {
        return (
          order.buyerId === effectiveUid &&
          piA2uWalletConfigured &&
          order.paymentMode === 'mainnet'
        );
      }
      if (sla.enforcementAction === 'sla_release_producer') {
        const hasProducerPiUid = Boolean(
          order.farmerPiUid || piSession?.uid || userProfile?.piUid
        );
        return (
          order.farmerId === effectiveUid &&
          piA2uWalletConfigured &&
          hasProducerPiUid &&
          order.paymentMode === 'mainnet'
        );
      }
      return false;
    });

    if (candidates.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const candidate of candidates) {
        if (cancelled) break;
        const sla = computeEscrowSlaState(candidate, Date.now());
        if (!sla.isBreached || !sla.enforcementAction) continue;
        const attemptKey = `${candidate.id}:${sla.enforcementAction}:${candidate.status}`;
        slaAttemptedKeysRef.current.add(attemptKey);
        try {
          await handleEnforceOrderSla(candidate);
        } catch {
          // Allow manual trigger inside EscrowDetailModal if automated sweep encounters transient/setup error
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    effectiveUid,
    mergedOrders,
    slaSweepTick,
    piA2uWalletConfigured,
    piSession?.uid,
    userProfile?.piUid,
  ]);

  const handleAssignShipmentBatch = async (
    targetOrders: WholesaleOrder[],
    rawBatchId: string | null
  ) => {
    const editableOrders = targetOrders.filter(
      (o) => !['delivered', 'refunded', 'cancelled'].includes(o.status)
    );
    if (editableOrders.length === 0) return;

    const cleanedBatchId = rawBatchId ? sanitizeBatchId(rawBatchId) : null;
    if (cleanedBatchId !== null && (cleanedBatchId.length < 4 || !BLUEPRINT_LIMITS.ID_PATTERN.test(cleanedBatchId))) {
      throw new Error('Shipment Batch ID must be 4–32 alphanumeric characters or hyphens.');
    }

    if (!authUser && piSession) {
      for (const order of editableOrders) {
        const updated = {
          ...order,
          shipmentBatchId: cleanedBatchId || undefined,
        };
        setLocalPiOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
        setPiServerOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
        await syncOrderToPiSandboxServer({
          ...order,
          shipmentBatchId: cleanedBatchId || '',
        });
      }
      showNotice(
        cleanedBatchId
          ? `Grouped ${editableOrders.length} ${editableOrders.length === 1 ? 'order' : 'orders'} under Shipment Batch ${cleanedBatchId}.`
          : `Removed ${editableOrders.length} ${editableOrders.length === 1 ? 'order' : 'orders'} from shipment batch.`
      );
      return;
    }

    const batch = writeBatch(db);
    for (const order of editableOrders) {
      batch.update(doc(db, 'orders', order.id), {
        shipmentBatchId: cleanedBatchId ? cleanedBatchId : deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      showNotice(
        cleanedBatchId
          ? `Grouped ${editableOrders.length} ${editableOrders.length === 1 ? 'order' : 'orders'} under Shipment Batch ${cleanedBatchId}.`
          : `Removed ${editableOrders.length} ${editableOrders.length === 1 ? 'order' : 'orders'} from shipment batch.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'orders/batch');
    }
  };

  const handleBulkMarkInTransit = async (batchOrders: WholesaleOrder[]) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid) return;
    const eligible = batchOrders.filter(
      (o) => o.farmerId === activeUid && o.status === 'escrow_funded'
    );
    if (eligible.length === 0) return;

    if (!authUser && piSession) {
      const dispatchedAtMs = Date.now();
      for (const order of eligible) {
        const inspectHours = order.escrowInspectionHours || 48;
        updateLocalPiOrder(order.id, {
          status: 'in_transit',
          dispatchedAtMs,
          inspectionDeadlineAtMs: dispatchedAtMs + inspectHours * 3_600_000,
        });
      }
      showNotice(
        `Dispatched ${eligible.length} ${eligible.length === 1 ? 'lot' : 'lots'} in batch as In Transit.`
      );
      return;
    }

    const batch = writeBatch(db);
    for (const order of eligible) {
      batch.update(doc(db, 'orders', order.id), {
        status: 'in_transit',
        dispatchedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      for (const ord of eligible) {
        void emitTradeLifecycleAlert({
          recipientIds: [ord.buyerId, ord.buyerPiUid],
          alertId: `order-${ord.id}`,
          triggerKey: `order:dispatched:${ord.id}`,
          triggerType: 'shipment_tracking',
          title: `Batch Shipment Dispatched · ${ord.orderNumber}`,
          body: `${ord.farmName} marked ${ord.quantityKg.toLocaleString()} kg ${ord.cropName} In Transit.`,
          url: '/#orders',
          metadata: {
            orderId: ord.id,
            orderNumber: ord.orderNumber,
            cropName: ord.cropName,
            event: 'in_transit',
          },
        });
      }
      showNotice(
        `Dispatched ${eligible.length} ${eligible.length === 1 ? 'lot' : 'lots'} in batch as In Transit.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'orders/bulk-dispatch');
    }
  };

  const handleBulkConfirmDelivery = async (batchOrders: WholesaleOrder[]) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid) return;
    const eligible = batchOrders.filter(
      (o) =>
        o.buyerId === activeUid &&
        (o.status === 'in_transit' ||
          (o.status === 'escrow_funded' && o.logisticsMode === 'farm_pickup'))
    );
    if (eligible.length === 0) return;

    const confirmerName = (
      userProfile?.organization ||
      userProfile?.displayName ||
      authUser?.displayName ||
      (piSession ? `@${piSession.username}` : 'Wholesale Buyer')
    ).slice(0, BLUEPRINT_LIMITS.ORG_MAX);

    let liveCount = 0;
    for (const order of eligible) {
      const payout = await settleOrderA2uIfLive(order, 'producer_release');
      if (payout.isLive) liveCount += 1;

      if (!authUser && piSession) {
        updateLocalPiOrder(order.id, {
          status: 'delivered',
          deliveryConfirmedVia: 'manual',
          deliveryConfirmedByUid: piSession.uid,
          deliveryConfirmedByName: confirmerName,
          piPayoutDirection: payout.piPayoutDirection,
          piPayoutStatus: payout.piPayoutStatus,
          piPayoutAmountPi: payout.piPayoutAmountPi,
          ...(payout.piPayoutPaymentId ? { piPayoutPaymentId: payout.piPayoutPaymentId } : {}),
          ...(payout.piPayoutTxId ? { piPayoutTxId: payout.piPayoutTxId } : {}),
          ...(payout.piPayoutRecipientUid
            ? { piPayoutRecipientUid: payout.piPayoutRecipientUid }
            : {}),
        });
      } else {
        const updatePayload: Record<string, unknown> = {
          status: 'delivered',
          deliveryConfirmedVia: 'manual',
          deliveryConfirmedByUid: activeUid,
          deliveryConfirmedByName: confirmerName,
          piPayoutDirection: payout.piPayoutDirection,
          piPayoutStatus: payout.piPayoutStatus,
          piPayoutAmountPi: payout.piPayoutAmountPi,
          piPayoutAt: serverTimestamp(),
          escrowClosedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (payout.piPayoutPaymentId) updatePayload.piPayoutPaymentId = payout.piPayoutPaymentId;
        if (payout.piPayoutTxId) updatePayload.piPayoutTxId = payout.piPayoutTxId;
        if (payout.piPayoutRecipientUid) {
          updatePayload.piPayoutRecipientUid = payout.piPayoutRecipientUid;
        }
        try {
          await updateDoc(doc(db, 'orders', order.id), updatePayload);
          void recordSettledTradeToFirestore(
            { ...order, status: 'delivered', deliveryConfirmedByUid: activeUid },
            Date.now()
          );
          void emitTradeLifecycleAlert({
            recipientIds: [order.farmerId, order.farmerPiUid],
            alertId: `order-${order.id}`,
            triggerKey: `order:delivered:${order.id}`,
            triggerType: 'order_escrow',
            title: `Batch Delivery Confirmed & Pi Released · ${order.orderNumber}`,
            body: `${confirmerName} confirmed delivery on ${order.orderNumber}. ${order.totalPi.toFixed(
              2
            )} π released via Pi A2U.`,
            url: '/#orders',
            metadata: {
              orderId: order.id,
              orderNumber: order.orderNumber,
              cropName: order.cropName,
              event: 'order_delivered',
            },
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
        }
      }
    }

    if (!authUser && piSession) {
      void refreshServerPriceHistory();
    }

    showNotice(
      `Confirmed delivery & executed ${liveCount} live Pi A2U payout(s) across ${eligible.length} batch ${
        eligible.length === 1 ? 'order' : 'orders'
      }.`
    );
  };

  // Market Price & Weather Watchlist CRUD Actions
  const handleCreatePriceAlert = async (input: {
    cropQuery: string;
    category: 'All' | CropCategory;
    condition: 'below' | 'above';
    targetPricePi: number;
    region: string;
    rainAlertEnabled: boolean;
  }) => {
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid) throw new Error('Sign in with Pi or Google to save price alerts.');
    const alertId = makeSafeId('alert');

    if (!authUser && piSession) {
      const localRule: PriceAlertRule = {
        id: alertId,
        ownerId: piSession.uid,
        cropQuery: input.cropQuery.slice(0, 80),
        category: input.category,
        condition: input.condition,
        targetPricePi: input.targetPricePi,
        region: input.region.slice(0, 80),
        rainAlertEnabled: input.rainAlertEnabled,
        active: true,
      };
      setLocalPiAlerts((prev) => [localRule, ...prev]);
      const token = piSession.chatToken || piSession.accessToken;
      if (piSession.verifiedByServer && token) {
        try {
          const res = await fetch('/api/alerts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ alert: localRule }),
          });
          if (res.ok) {
            const payload = (await res.json().catch(() => null)) as { alert?: PriceAlertRule } | null;
            if (payload?.alert) {
              setPiServerAlerts((prev) => [
                payload.alert!,
                ...prev.filter((a) => a.id !== payload.alert!.id),
              ]);
            }
          }
        } catch {
          // Local fallback retained
        }
      }
      showNotice(`Saved price alert for "${input.cropQuery}" (${input.condition} ${input.targetPricePi.toFixed(2)} π/kg).`);
      return;
    }

    if (!authUser) return;
    try {
      await setDoc(doc(db, 'priceAlerts', alertId), {
        ownerId: authUser.uid,
        cropQuery: input.cropQuery.slice(0, 80),
        category: input.category,
        condition: input.condition,
        targetPricePi: input.targetPricePi,
        region: input.region.slice(0, 80),
        rainAlertEnabled: input.rainAlertEnabled,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showNotice(`Saved price alert for "${input.cropQuery}" (${input.condition} ${input.targetPricePi.toFixed(2)} π/kg).`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `priceAlerts/${alertId}`);
    }
  };

  const handleTogglePriceAlert = async (rule: PriceAlertRule) => {
    if (!authUser && piSession) {
      const nextActive = !rule.active;
      setLocalPiAlerts((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, active: nextActive } : r))
      );
      setPiServerAlerts((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, active: nextActive } : r))
      );
      const token = piSession.chatToken || piSession.accessToken;
      if (piSession.verifiedByServer && token) {
        void fetch(`/api/alerts/${encodeURIComponent(rule.id)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ active: nextActive }),
        }).catch(() => {});
      }
      showNotice(`${rule.cropQuery} alert ${rule.active ? 'paused' : 'resumed'}.`);
      return;
    }
    if (!authUser) return;
    try {
      await updateDoc(doc(db, 'priceAlerts', rule.id), {
        active: !rule.active,
        updatedAt: serverTimestamp(),
      });
      showNotice(`${rule.cropQuery} alert ${rule.active ? 'paused' : 'resumed'}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `priceAlerts/${rule.id}`);
    }
  };

  const handleDeletePriceAlert = async (ruleId: string) => {
    if (!authUser && piSession) {
      setLocalPiAlerts((prev) => prev.filter((r) => r.id !== ruleId));
      setPiServerAlerts((prev) => prev.filter((r) => r.id !== ruleId));
      const token = piSession.chatToken || piSession.accessToken;
      if (piSession.verifiedByServer && token) {
        void fetch(`/api/alerts/${encodeURIComponent(ruleId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
      showNotice('Removed price alert rule.');
      return;
    }
    if (!authUser) return;
    try {
      await deleteDoc(doc(db, 'priceAlerts', ruleId));
      showNotice('Removed price alert rule.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `priceAlerts/${ruleId}`);
    }
  };

  // Offline & Background Alert Delivery (Web Push, Channel Preferences, Server Rule Sync)
  const getPushAuthHeaders = async (): Promise<Record<string, string> | null> => {
    if (authUser) {
      const authToken = await authUser.getIdToken();
      const piToken = piSession?.chatToken || piSession?.accessToken;
      return {
        Authorization: `Bearer ${authToken}`,
        ...(piToken ? { 'X-Pi-Token': piToken } : {}),
      };
    }
    const piToken = piSession?.chatToken || piSession?.accessToken;
    if (piSession?.verifiedByServer && piToken) {
      return { Authorization: `Bearer ${piToken}` };
    }
    return null;
  };

  useEffect(() => {
    let cancelled = false;
    void fetchPushServerConfig()
      .then((cfg) => {
        if (!cancelled) setPushConfig(cfg);
      })
      .catch(() => {});

    void getActiveBrowserPushSubscription().then((sub) => {
      if (!cancelled) {
        setBrowserPushSubscribed(Boolean(sub));
        setPushPermission(getBrowserPushPermission());
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const refreshPushStateAndLogs = async () => {
    const headers = await getPushAuthHeaders();
    if (!headers) {
      setNotificationPrefs(null);
      setNotificationLogs([]);
      setServerPushCount(0);
      return;
    }
    setNotificationsLoading(true);
    try {
      const [prefRes, logs] = await Promise.all([
        fetchPushPreferences(headers),
        fetchNotificationHistory(headers),
      ]);
      setNotificationPrefs(prefRes.preferences);
      setServerPushCount(prefRes.subscriptionCount);
      setNotificationLogs(logs);
      const activeSub = await getActiveBrowserPushSubscription();
      setBrowserPushSubscribed(Boolean(activeSub));
      setPushPermission(getBrowserPushPermission());
    } catch {
      // Keep last known notification state
    } finally {
      setNotificationsLoading(false);
    }
  };

  useEffect(() => {
    void refreshPushStateAndLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser, piSession?.uid, piSession?.verifiedByServer]);

  useEffect(() => {
    if (activeWorkspaceTab === 'news' && isAnySignedIn) {
      void refreshPushStateAndLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspaceTab]);

  const emitTradeLifecycleAlert = async (
    payload: Omit<TradeLifecycleEventPayload, 'recipientIds'> & {
      recipientIds: Array<string | undefined>;
      notifyAdmins?: boolean;
    }
  ) => {
    const headers = await getPushAuthHeaders();
    if (!headers) return;
    const excluded = new Set([authUser?.uid, piSession?.uid].filter(Boolean) as string[]);
    const cleanRecipients = Array.from(
      new Set(
        payload.recipientIds
          .map((id) => (typeof id === 'string' ? id.trim() : ''))
          .filter((id) => Boolean(id) && !excluded.has(id))
      )
    );
    if (cleanRecipients.length === 0 && !payload.notifyAdmins) return;
    await dispatchTradeLifecycleNotification(headers, {
      ...payload,
      recipientIds: cleanRecipients,
    });
  };

  // Mirror Google/Firebase alert rules + active catalog lots to server background evaluator
  useEffect(() => {
    if (!authUser && !piSession?.verifiedByServer) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        const headers = await getPushAuthHeaders();
        if (!headers) return;
        await syncAlertsAndMarketToServer(headers, {
          ...(authUser ? { alerts: priceAlerts } : {}),
          lots: activeListings,
        }).catch(() => {});
      })();
    }, 800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser, piSession?.uid, piSession?.verifiedByServer, priceAlerts, activeListings]);

  const handleEnableBrowserPush = async () => {
    const headers = await getPushAuthHeaders();
    if (!headers) {
      throw new Error('Sign in with Google or verified Pi Browser session to register background Web Push.');
    }
    const cfg = pushConfig || (await fetchPushServerConfig());
    setPushConfig(cfg);
    const subJson = await subscribeBrowserToWebPush(cfg.publicKey);
    const res = await registerServerPushSubscription(headers, subJson);
    setBrowserPushSubscribed(true);
    setPushPermission(getBrowserPushPermission());
    setServerPushCount(res.subscriptionCount);
    showNotice('Enabled background Web Push alerts for price targets & rain warnings.');
  };

  const handleDisableBrowserPush = async () => {
    const endpoint = await unsubscribeBrowserFromWebPush();
    setBrowserPushSubscribed(false);
    setPushPermission(getBrowserPushPermission());
    const headers = await getPushAuthHeaders();
    if (headers) {
      const res = await unregisterServerPushSubscription(headers, endpoint || undefined);
      setServerPushCount(res.subscriptionCount);
    }
    showNotice('Disabled Web Push notifications on this browser.');
  };

  const handleSaveNotificationPrefs = async (prefs: Partial<NotificationPreferences>) => {
    const headers = await getPushAuthHeaders();
    if (!headers) {
      throw new Error('Sign in with Google or verified Pi Browser session to save channel settings.');
    }
    const res = await savePushPreferences(headers, prefs);
    setNotificationPrefs(res.preferences);
    setServerPushCount(res.subscriptionCount);
    showNotice('Saved offline alert delivery preferences.');
  };

  const handleSendTestNotification = async () => {
    const headers = await getPushAuthHeaders();
    if (!headers) {
      throw new Error('Sign in with Google or verified Pi Browser session to send a test alert.');
    }
    const res = await sendServerTestNotification(headers);
    setNotificationLogs((prev) => [...res.dispatches, ...prev].slice(0, 40));
    setServerPushCount(res.subscriptionCount);
    showNotice('Dispatched test alert to your active delivery channels.');
  };

  const handleRunBackgroundCheckNow = async () => {
    const headers = await getPushAuthHeaders();
    if (!headers) {
      throw new Error('Sign in with Google or verified Pi Browser session to run server rule evaluation.');
    }
    await syncAlertsAndMarketToServer(headers, {
      ...(authUser ? { alerts: priceAlerts } : {}),
      lots: activeListings,
    });
    const res = await evaluateAlertsNowOnServer(headers);
    if (res.dispatches.length > 0) {
      const logs = await fetchNotificationHistory(headers);
      setNotificationLogs(logs);
    }
    showNotice(
      res.triggeredCount > 0
        ? `Evaluated ${res.evaluatedRules} active rule(s): triggered ${res.triggeredCount} alert(s).`
        : `Evaluated ${res.evaluatedRules} active rule(s): no new alerts outside cooldown.`
    );
  };

  const handleClearNotificationLogs = async () => {
    const headers = await getPushAuthHeaders();
    if (!headers) return;
    await clearNotificationHistory(headers);
    setNotificationLogs([]);
    showNotice('Cleared offline alert dispatch history.');
  };

  // Partner Trade & Logistics Chat Handlers
  const getSenderIdentity = (): { uid: string; name: string; role: UserRole } | null => {
    const uid = authUser?.uid || piSession?.uid;
    if (!uid) return null;
    const name = (
      userProfile?.organization ||
      userProfile?.displayName ||
      authUser?.displayName ||
      (piSession ? `@${piSession.username}` : 'Agric on Pi Partner')
    )
      .trim()
      .slice(0, 100);
    const role: UserRole = userProfile?.role || piSession?.role || 'trader';
    return { uid, name, role };
  };

  const openOrCreateChatThread = async (params: {
    peerId: string;
    peerName: string;
    peerRole: UserRole;
    contextType: ChatContextType;
    contextId?: string;
    contextLabel?: string;
  }) => {
    const me = getSenderIdentity();
    if (!me) {
      setAccountModalOpen(true);
      showNotice('Sign in with Pi Network or Google to message partners.');
      return;
    }

    const cleanPeerId = params.peerId.trim();
    const cleanPeerName = params.peerName.trim().slice(0, 100) || 'Agric on Pi Partner';
    const cleanContextLabel = params.contextLabel?.trim().slice(0, BLUEPRINT_LIMITS.CHAT_CONTEXT_LABEL_MAX);

    const existing = mergedChats.find(
      (t) =>
        (t.participantAId === me.uid && t.participantBId === cleanPeerId) ||
        (t.participantAId === cleanPeerId && t.participantBId === me.uid)
    );

    if (existing) {
      setActiveWorkspaceTab('network');
      setActiveChatId(existing.id);
      window.setTimeout(() => {
        document.getElementById('chats')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }

    if (authUser) {
      const chatId = makeSafeId('chat');
      const threadPayload: Record<string, unknown> = {
        participantAId: authUser.uid,
        participantAName: me.name,
        participantARole: me.role,
        participantBId: cleanPeerId,
        participantBName: cleanPeerName,
        participantBRole: params.peerRole,
        contextType: params.contextType,
        lastMessageText: '',
        lastSenderId: '',
        lastMessageAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.contextId) threadPayload.contextId = params.contextId.slice(0, 128);
      if (cleanContextLabel) threadPayload.contextLabel = cleanContextLabel;

      try {
        await setDoc(doc(db, 'chats', chatId), threadPayload);
        setActiveWorkspaceTab('network');
        setNetworkSubTab('chats');
        setActiveChatId(chatId);
        window.setTimeout(() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }, 50);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `chats/${chatId}`);
      }
      return;
    }

    if (piSession) {
      const token = piSession.chatToken || piSession.accessToken;
      if (!token) {
        throw new Error('Verified Pi session token required to open server-synced chat.');
      }
      const res = await fetch('/api/chats', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          participantAName: me.name,
          participantARole: me.role,
          participantBId: cleanPeerId,
          participantBName: cleanPeerName,
          participantBRole: params.peerRole,
          contextType: params.contextType,
          contextId: params.contextId,
          contextLabel: cleanContextLabel,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.thread) {
        throw new Error(payload?.error || 'Unable to open Pi Mainnet chat thread.');
      }
      const thread = payload.thread as ChatThread;
      setPiServerChats((prev) => {
        const rest = prev.filter((t) => t.id !== thread.id);
        return [thread, ...rest].sort(
          (a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0)
        );
      });
      setActiveWorkspaceTab('network');
      setNetworkSubTab('chats');
      setActiveChatId(thread.id);
      window.setTimeout(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }, 50);
    }
  };

  const handleStartChatWithPartner = async (partner: Producer) => {
    await openOrCreateChatThread({
      peerId: partner.ownerId,
      peerName: partner.businessName,
      peerRole: partner.partnerType,
      contextType: 'partner',
      contextId: partner.id,
      contextLabel: `${partner.region}${partner.ghanaPostGps ? ` · ${partner.ghanaPostGps}` : ''}`,
    });
  };

  const handleStartChatFromListing = (listing: HarvestListing) => {
    void openOrCreateChatThread({
      peerId: listing.farmerId,
      peerName: listing.farmName,
      peerRole: 'farmer',
      contextType: 'listing',
      contextId: listing.id,
      contextLabel: `${listing.cropName} · ${listing.pricePerKgPi.toFixed(2)} π/kg`,
    });
  };

  const handleStartRfqFromListing = async (listing: HarvestListing, quantityKg: number) => {
    await openOrCreateChatThread({
      peerId: listing.farmerId,
      peerName: listing.farmName,
      peerRole: 'farmer',
      contextType: 'listing',
      contextId: listing.id,
      contextLabel: `${listing.cropName} · ${listing.pricePerKgPi.toFixed(2)} π/kg`,
    });
    setChatQuotePrefill({
      listingId: listing.id,
      quantityKg,
      nonce: Date.now(),
    });
  };

  const handleShareLot = (listing: HarvestListing) => {
    const title = `Agric on Pi Wholesale Lot: ${listing.cropName}`;
    const message = `${listing.cropName} (${listing.qualityGrade}) from ${listing.farmName} in ${listing.region} — ${listing.pricePerKgPi.toFixed(2)} π/kg (MOQ ${listing.moqKg.toLocaleString()} kg) on Agric on Pi.`;
    void shareWithPiNetwork(title, message)
      .then((method) => {
        if (method === 'clipboard') {
          showNotice(`Copied ${listing.cropName} wholesale listing summary to clipboard.`);
        } else {
          showNotice(`Shared ${listing.cropName} via ${method === 'pi_share' ? 'Pi Browser' : 'Share Sheet'}.`);
        }
      })
      .catch(() => {
        showNotice(`Unable to share listing in this browser.`);
      });
  };

  const handleStartChatFromOrder = (order: WholesaleOrder) => {
    const amBuyer = effectiveUid === order.buyerId;
    void openOrCreateChatThread({
      peerId: amBuyer ? order.farmerId : order.buyerId,
      peerName: amBuyer ? order.farmName : order.buyerName,
      peerRole: amBuyer ? 'farmer' : 'trader',
      contextType: 'order',
      contextId: order.id,
      contextLabel: `Escrow ${order.orderNumber} · ${order.cropName}`,
    });
  };

  const handleSendChatMessage = async (chatId: string, rawBody: string) => {
    const me = getSenderIdentity();
    if (!me) throw new Error('Sign in with Pi or Google to send messages.');
    const body = rawBody.trim().slice(0, BLUEPRINT_LIMITS.CHAT_BODY_MAX);
    if (!body) return;

    const thread = mergedChats.find((t) => t.id === chatId);
    if (!thread) throw new Error('Chat thread not found.');

    if (authUser) {
      const msgId = makeSafeId('msg');
      const nowMs = Date.now();
      try {
        await setDoc(doc(db, 'chats', chatId, 'messages', msgId), {
          chatId,
          participantAId: thread.participantAId,
          participantBId: thread.participantBId,
          senderId: authUser.uid,
          senderName: me.name,
          senderRole: me.role,
          body,
          createdAtMs: nowMs,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'chats', chatId), {
          lastMessageText: body,
          lastSenderId: authUser.uid,
          lastMessageAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
        const chatRecipientId =
          thread.participantAId === authUser.uid ? thread.participantBId : thread.participantAId;
        void emitTradeLifecycleAlert({
          recipientIds: [chatRecipientId],
          alertId: `chat-${chatId}`,
          triggerKey: `chat:msg:${msgId}`,
          triggerType: 'chat_message',
          title: `New Message · ${me.name}`,
          body: body.length > 160 ? `${body.slice(0, 157)}...` : body,
          url: '/#network',
          metadata: { chatId, event: 'chat_message' },
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}/messages/${msgId}`);
      }
      return;
    }

    if (piSession) {
      const token = piSession.chatToken || piSession.accessToken;
      if (!token) throw new Error('Verified Pi session token required to send messages.');
      const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          body,
          senderName: me.name,
          senderRole: me.role,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.message) {
        throw new Error(payload?.error || 'Unable to deliver chat message.');
      }
      const msg = payload.message as ChatMessage;
      const updatedThread = payload.thread as ChatThread | undefined;
      setActiveChatMessages((prev) =>
        prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
      );
      if (updatedThread) {
        setPiServerChats((prev) => {
          const rest = prev.filter((t) => t.id !== updatedThread.id);
          return [updatedThread, ...rest].sort(
            (a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0)
          );
        });
      }
    }
  };

  const handleSendRfqQuote = async (input: SendRfqQuoteInput) => {
    const me = getSenderIdentity();
    if (!me) throw new Error('Sign in with Pi or Google to send RFQ quotes.');

    const thread = mergedChats.find((t) => t.id === input.chatId);
    if (!thread) throw new Error('Chat thread not found.');

    const unitPricePi = Math.round(input.unitPricePi * 100) / 100;
    const listedUnitPricePi = Math.round(input.listing.pricePerKgPi * 100) / 100;
    const totalPi = Math.round(input.quantityKg * unitPricePi * 100) / 100;
    const cleanNotes = input.notes?.trim().slice(0, BLUEPRINT_LIMITS.RFQ_NOTES_MAX);

    const quotePayload: RfqQuote = {
      listingId: input.listing.id,
      cropName: input.listing.cropName.slice(0, BLUEPRINT_LIMITS.ORG_MAX),
      farmName: input.listing.farmName.slice(0, BLUEPRINT_LIMITS.ORG_MAX),
      farmerId: input.farmerId,
      buyerId: input.buyerId,
      quantityKg: input.quantityKg,
      unitPricePi,
      listedUnitPricePi,
      totalPi,
      logisticsMode: input.logisticsMode,
      escrowInspectionHours: input.escrowInspectionHours,
      ...(cleanNotes ? { notes: cleanNotes } : {}),
      status: 'open',
    };

    const body = `${input.counterToMessageId ? 'Counter-Offer' : 'RFQ Quote'}: ${
      input.listing.cropName
    } — ${input.quantityKg.toLocaleString()} kg @ ${unitPricePi.toFixed(
      2
    )} π/kg (Total ${totalPi.toFixed(2)} π)`;

    if (authUser) {
      const msgId = makeSafeId('msg');
      const nowMs = Date.now();
      try {
        await runTransaction(db, async (tx) => {
          if (input.counterToMessageId) {
            const prevRef = doc(db, 'chats', input.chatId, 'messages', input.counterToMessageId);
            const prevSnap = await tx.get(prevRef);
            if (!prevSnap.exists()) {
              throw new Error('Original RFQ quote was not found.');
            }
            const prevData = prevSnap.data() as ChatMessage;
            if (prevData.messageType === 'rfq_quote' && prevData.quote?.status === 'open') {
              tx.update(prevRef, {
                quote: {
                  ...prevData.quote,
                  status: 'countered',
                  respondedByUid: authUser.uid,
                  respondedAtMs: nowMs,
                },
                updatedAt: serverTimestamp(),
              });
            }
          }

          tx.set(doc(db, 'chats', input.chatId, 'messages', msgId), {
            chatId: input.chatId,
            participantAId: thread.participantAId,
            participantBId: thread.participantBId,
            senderId: authUser.uid,
            senderName: me.name,
            senderRole: me.role,
            body,
            messageType: 'rfq_quote',
            quote: quotePayload,
            createdAtMs: nowMs,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          tx.update(doc(db, 'chats', input.chatId), {
            lastMessageText: body,
            lastSenderId: authUser.uid,
            lastMessageAtMs: nowMs,
            updatedAt: serverTimestamp(),
          });
        });
        const rfqRecipientId =
          thread.participantAId === authUser.uid ? thread.participantBId : thread.participantAId;
        void emitTradeLifecycleAlert({
          recipientIds: [rfqRecipientId],
          alertId: `chat-${input.chatId}`,
          triggerKey: input.counterToMessageId
            ? `rfq:counter:${msgId}`
            : `rfq:new:${msgId}`,
          triggerType: 'rfq_update',
          title: input.counterToMessageId
            ? `RFQ Counter-Offer · ${input.listing.cropName}`
            : `New RFQ Quote · ${input.listing.cropName}`,
          body: `${me.name} ${
            input.counterToMessageId ? 'sent a counter-offer' : 'proposed an RFQ quote'
          }: ${input.quantityKg.toLocaleString()} kg @ ${unitPricePi.toFixed(
            2
          )} π/kg (${totalPi.toFixed(2)} π).`,
          url: '/#network',
          metadata: {
            chatId: input.chatId,
            cropName: input.listing.cropName,
            event: input.counterToMessageId ? 'rfq_countered' : 'rfq_created',
          },
        });
        showNotice(`Sent structured RFQ quote for ${input.listing.cropName}.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `chats/${input.chatId}/messages/${msgId}`);
      }
      return;
    }

    if (piSession) {
      const token = piSession.chatToken || piSession.accessToken;
      if (!token) throw new Error('Verified Pi session token required to send RFQ quotes.');
      const res = await fetch(`/api/chats/${encodeURIComponent(input.chatId)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messageType: 'rfq_quote',
          quote: quotePayload,
          counterToMessageId: input.counterToMessageId,
          body,
          senderName: me.name,
          senderRole: me.role,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: ChatMessage;
        counteredMessage?: ChatMessage;
        thread?: ChatThread;
      };
      if (!res.ok || !payload?.message) {
        throw new Error(payload?.error || 'Unable to deliver RFQ quote.');
      }
      setActiveChatMessages((prev) => {
        let next = prev;
        if (payload.counteredMessage) {
          const countered = payload.counteredMessage;
          next = next.map((m) => (m.id === countered.id ? countered : m));
        }
        return next.some((m) => m.id === payload.message!.id)
          ? next
          : [...next, payload.message!];
      });
      if (payload.thread) {
        const updatedThread = payload.thread;
        setPiServerChats((prev) => {
          const rest = prev.filter((t) => t.id !== updatedThread.id);
          return [updatedThread, ...rest].sort(
            (a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0)
          );
        });
      }
      showNotice(`Sent structured RFQ quote for ${input.listing.cropName}.`);
    }
  };

  const handleRespondRfqQuote = async (
    chatId: string,
    messageId: string,
    action: 'accept' | 'decline'
  ) => {
    const me = getSenderIdentity();
    if (!me) throw new Error('Sign in with Pi or Google to respond to RFQ quotes.');

    if (authUser) {
      const nowMs = Date.now();
      const nextStatus = action === 'accept' ? 'accepted' : 'declined';
      let respondedQuote: ChatMessage['quote'] | undefined;
      let actionVerbLabel = action === 'accept' ? 'Accepted RFQ' : 'Declined RFQ';
      try {
        await runTransaction(db, async (tx) => {
          const msgRef = doc(db, 'chats', chatId, 'messages', messageId);
          const msgSnap = await tx.get(msgRef);
          if (!msgSnap.exists()) throw new Error('RFQ quote message not found.');
          const msgData = msgSnap.data() as ChatMessage;
          if (msgData.messageType !== 'rfq_quote' || !msgData.quote) {
            throw new Error('Selected message is not an RFQ quote.');
          }
          if (msgData.quote.status !== 'open') {
            throw new Error(`Quote is already "${msgData.quote.status}".`);
          }
          if (action === 'accept' && msgData.senderId === authUser.uid) {
            throw new Error('You cannot self-accept your own quote.');
          }
          respondedQuote = msgData.quote;
          tx.update(msgRef, {
            quote: {
              ...msgData.quote,
              status: nextStatus,
              respondedByUid: authUser.uid,
              respondedAtMs: nowMs,
            },
            updatedAt: serverTimestamp(),
          });
          const verb =
            action === 'accept'
              ? 'Accepted RFQ'
              : msgData.senderId === authUser.uid
              ? 'Withdrew RFQ'
              : 'Declined RFQ';
          actionVerbLabel = verb;
          tx.update(doc(db, 'chats', chatId), {
            lastMessageText: `${verb}: ${msgData.quote.cropName} @ ${msgData.quote.unitPricePi.toFixed(
              2
            )} π/kg`,
            lastSenderId: authUser.uid,
            lastMessageAtMs: nowMs,
            updatedAt: serverTimestamp(),
          });
        });
        const thread = mergedChats.find((t) => t.id === chatId);
        const rfqCounterparty = thread
          ? thread.participantAId === authUser.uid
            ? thread.participantBId
            : thread.participantAId
          : respondedQuote
          ? respondedQuote.farmerId === authUser.uid
            ? respondedQuote.buyerId
            : respondedQuote.farmerId
          : undefined;
        if (respondedQuote && rfqCounterparty) {
          void emitTradeLifecycleAlert({
            recipientIds: [rfqCounterparty],
            alertId: `chat-${chatId}`,
            triggerKey: `rfq:resp:${messageId}:${nextStatus}`,
            triggerType: 'rfq_update',
            title: `${actionVerbLabel} · ${respondedQuote.cropName}`,
            body: `${respondedQuote.quantityKg.toLocaleString()} kg ${
              respondedQuote.cropName
            } @ ${respondedQuote.unitPricePi.toFixed(2)} π/kg (${respondedQuote.totalPi.toFixed(
              2
            )} π).`,
            url: '/#network',
            metadata: {
              chatId,
              cropName: respondedQuote.cropName,
              event: `rfq_${nextStatus}`,
            },
          });
        }
        showNotice(
          action === 'accept'
            ? 'RFQ quote accepted — buyer can now lock Pi escrow at the negotiated rate.'
            : 'RFQ quote closed.'
        );
      } catch (error) {
        if (error instanceof Error && error.message.includes('RFQ')) {
          throw error;
        }
        handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
      }
      return;
    }

    if (piSession) {
      const token = piSession.chatToken || piSession.accessToken;
      if (!token) throw new Error('Verified Pi session token required to update RFQ quote.');
      const res = await fetch(
        `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/respond`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action }),
        }
      );
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: ChatMessage;
        thread?: ChatThread;
      };
      if (!res.ok || !payload?.message) {
        throw new Error(payload?.error || 'Unable to update RFQ quote.');
      }
      setActiveChatMessages((prev) =>
        prev.map((m) => (m.id === payload.message!.id ? payload.message! : m))
      );
      if (payload.thread) {
        const updatedThread = payload.thread;
        setPiServerChats((prev) => {
          const rest = prev.filter((t) => t.id !== updatedThread.id);
          return [updatedThread, ...rest].sort(
            (a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0)
          );
        });
      }
      showNotice(
        action === 'accept'
          ? 'RFQ quote accepted — buyer can now lock Pi escrow at the negotiated rate.'
          : 'RFQ quote closed.'
      );
    }
  };

  const handleConvertRfqToEscrow = async (input: ConvertRfqToEscrowInput) => {
    const me = getSenderIdentity();
    if (!me) throw new Error('Sign in with Pi Network to create an escrow contract.');
    if (!piSession?.uid || !BLUEPRINT_LIMITS.ID_PATTERN.test(piSession.uid)) {
      throw new Error(
        'Pi Network authentication is required to convert RFQ quotes into Pi escrow.'
      );
    }

    const matchedDistributor =
      input.quote.logisticsMode === 'local_distributor' ? input.distributor : undefined;
    const distributorId =
      matchedDistributor && BLUEPRINT_LIMITS.ID_PATTERN.test(matchedDistributor.id)
        ? matchedDistributor.id
        : undefined;
    const distributorOwnerId =
      matchedDistributor?.ownerId && BLUEPRINT_LIMITS.ID_PATTERN.test(matchedDistributor.ownerId)
        ? matchedDistributor.ownerId
        : undefined;
    const distributorName =
      input.quote.logisticsMode === 'farm_pickup'
        ? 'Farm Gate Pickup'
        : (matchedDistributor?.businessName || 'Local Distributor').slice(
            0,
            BLUEPRINT_LIMITS.ORG_MAX
          );
    const cleanBatchId = input.shipmentBatchId ? sanitizeBatchId(input.shipmentBatchId) : '';
    const validBatchId =
      cleanBatchId.length >= 4 && BLUEPRINT_LIMITS.ID_PATTERN.test(cleanBatchId)
        ? cleanBatchId
        : undefined;

    if (authUser) {
      const orderId = makeSafeId('ordrfq');
      const orderNumber = `AG-RFQ-${Date.now().toString().slice(-5)}-${Math.floor(
        100 + Math.random() * 899
      )}`;
      const releaseCode = Math.random().toString(36).slice(2, 8).toUpperCase();
      const nowMs = Date.now();
      let createdOrder: WholesaleOrder | null = null;

      try {
        await runTransaction(db, async (tx) => {
          const listingRef = doc(db, 'listings', input.quote.listingId);
          const msgRef = doc(db, 'chats', input.chatId, 'messages', input.messageId);
          const [listingSnap, msgSnap] = await Promise.all([tx.get(listingRef), tx.get(msgRef)]);

          if (!listingSnap.exists()) {
            throw new Error(
              `"${input.quote.cropName}" is no longer published on the cloud ledger.`
            );
          }
          if (!msgSnap.exists()) {
            throw new Error('RFQ quote message could not be verified.');
          }

          const listingData = listingSnap.data() as Omit<HarvestListing, 'id'>;
          if (listingData.status !== 'active' || listingData.availableKg <= 0) {
            throw new Error(`"${listingData.cropName}" is sold out or paused.`);
          }
          if (input.quote.quantityKg > listingData.availableKg) {
            throw new Error(
              `Only ${listingData.availableKg.toLocaleString()} kg left for "${listingData.cropName}".`
            );
          }

          const msgData = msgSnap.data() as ChatMessage;
          const rawQuote = msgData.quote;
          if (!rawQuote || msgData.messageType !== 'rfq_quote') {
            throw new Error('Selected message is not a valid RFQ quote.');
          }
          if (rawQuote.buyerId !== authUser.uid) {
            throw new Error('Only the wholesale buyer on this RFQ can lock escrow.');
          }
          const sellerApproved =
            (rawQuote.status === 'accepted' && rawQuote.respondedByUid === rawQuote.farmerId) ||
            (rawQuote.status === 'open' && msgData.senderId === rawQuote.farmerId);
          if (!sellerApproved) {
            throw new Error('The producer must accept or propose this RFQ quote first.');
          }

          const nextAvailableKg = listingData.availableKg - rawQuote.quantityKg;
          const nextListingStatus = nextAvailableKg <= 0 ? 'sold_out' : 'active';
          const negotiatedTotalPi = Math.round(rawQuote.quantityKg * rawQuote.unitPricePi * 100) / 100;

          const orderPayload: Record<string, unknown> = {
            orderNumber,
            ...(validBatchId ? { shipmentBatchId: validBatchId } : {}),
            buyerId: authUser.uid,
            buyerName: me.name.slice(0, BLUEPRINT_LIMITS.ORG_MAX),
            farmerId: listingData.farmerId,
            farmName: listingData.farmName,
            listingId: input.quote.listingId,
            cropName: listingData.cropName,
            quantityKg: rawQuote.quantityKg,
            unitPricePi: rawQuote.unitPricePi,
            totalPi: negotiatedTotalPi,
            logisticsMode: rawQuote.logisticsMode,
            ...(distributorId ? { distributorId } : {}),
            ...(distributorOwnerId ? { distributorOwnerId } : {}),
            distributorName,
            deliveryRegion: (input.deliveryRegion || 'Accra Terminal Hub').slice(
              0,
              BLUEPRINT_LIMITS.ORG_MAX
            ),
            status: 'pending_pi_payment',
            piPaymentId: '',
            piTxId: '',
            escrowInspectionHours: rawQuote.escrowInspectionHours,
            escrowReleaseCode: releaseCode,
            fundingSlaHours: DEFAULT_FUNDING_SLA_HOURS,
            dispatchSlaHours: DEFAULT_DISPATCH_SLA_HOURS,
            rfqChatId: input.chatId,
            rfqMessageId: input.messageId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          if (
            typeof listingData.farmerPiUid === 'string' &&
            BLUEPRINT_LIMITS.ID_PATTERN.test(listingData.farmerPiUid)
          ) {
            orderPayload.farmerPiUid = listingData.farmerPiUid;
          }
          if (listingData.ghanaPostGps) {
            orderPayload.pickupGhanaPostGps = listingData.ghanaPostGps;
          }
          if (input.deliveryGhanaPostGps) {
            orderPayload.deliveryGhanaPostGps = input.deliveryGhanaPostGps;
          }
          if (input.deliveryPlusCode) {
            orderPayload.deliveryPlusCode = input.deliveryPlusCode;
          }
          if (input.deliveryLandmark) {
            orderPayload.deliveryLandmark = input.deliveryLandmark;
          }
          if (userProfile?.piUsername || piSession?.username) {
            orderPayload.buyerPiUsername = (
              piSession?.username ||
              userProfile?.piUsername ||
              ''
            ).slice(0, BLUEPRINT_LIMITS.PI_USERNAME_MAX);
          }
          orderPayload.buyerPiUid = piSession.uid;

          tx.set(doc(db, 'orders', orderId), orderPayload);
          tx.update(listingRef, {
            availableKg: nextAvailableKg,
            status: nextListingStatus,
            lastOrderId: orderId,
            updatedAt: serverTimestamp(),
          });
          tx.update(msgRef, {
            quote: {
              ...rawQuote,
              status: 'converted',
              respondedByUid: authUser.uid,
              respondedAtMs: nowMs,
              orderId,
              orderNumber,
            },
            updatedAt: serverTimestamp(),
          });
          tx.update(doc(db, 'chats', input.chatId), {
            lastMessageText: `Converted RFQ to Escrow ${orderNumber}: ${rawQuote.quantityKg.toLocaleString()} kg ${listingData.cropName} @ ${rawQuote.unitPricePi.toFixed(
              2
            )} π/kg`,
            lastSenderId: authUser.uid,
            lastMessageAtMs: nowMs,
            updatedAt: serverTimestamp(),
          });

          createdOrder = {
            id: orderId,
            orderNumber,
            ...(validBatchId ? { shipmentBatchId: validBatchId } : {}),
            buyerId: authUser.uid,
            buyerName: me.name.slice(0, BLUEPRINT_LIMITS.ORG_MAX),
            farmerId: listingData.farmerId,
            ...(typeof listingData.farmerPiUid === 'string'
              ? { farmerPiUid: listingData.farmerPiUid }
              : {}),
            farmName: listingData.farmName,
            listingId: input.quote.listingId,
            cropName: listingData.cropName,
            quantityKg: rawQuote.quantityKg,
            unitPricePi: rawQuote.unitPricePi,
            totalPi: negotiatedTotalPi,
            logisticsMode: rawQuote.logisticsMode,
            ...(distributorId ? { distributorId } : {}),
            ...(distributorOwnerId ? { distributorOwnerId } : {}),
            distributorName,
            deliveryRegion: (input.deliveryRegion || 'Accra Terminal Hub').slice(
              0,
              BLUEPRINT_LIMITS.ORG_MAX
            ),
            ...(listingData.ghanaPostGps ? { pickupGhanaPostGps: listingData.ghanaPostGps } : {}),
            ...(input.deliveryGhanaPostGps
              ? { deliveryGhanaPostGps: input.deliveryGhanaPostGps }
              : {}),
            ...(input.deliveryPlusCode ? { deliveryPlusCode: input.deliveryPlusCode } : {}),
            ...(input.deliveryLandmark ? { deliveryLandmark: input.deliveryLandmark } : {}),
            status: 'pending_pi_payment',
            piPaymentId: '',
            piTxId: '',
            escrowInspectionHours: rawQuote.escrowInspectionHours,
            escrowReleaseCode: releaseCode,
            buyerPiUid: piSession.uid,
            buyerPiUsername: piSession.username,
            rfqChatId: input.chatId,
            rfqMessageId: input.messageId,
          };
        });

        if (createdOrder) {
          const openedOrder: WholesaleOrder = createdOrder;
          void emitTradeLifecycleAlert({
            recipientIds: [openedOrder.farmerId],
            alertId: `order-${openedOrder.id}`,
            triggerKey: `order:created:${openedOrder.id}`,
            triggerType: 'order_escrow',
            title: `New RFQ Escrow Contract · ${openedOrder.orderNumber}`,
            body: `${openedOrder.buyerName} converted an accepted RFQ into ${openedOrder.orderNumber} (${openedOrder.quantityKg.toLocaleString()} kg ${openedOrder.cropName} · ${openedOrder.totalPi.toFixed(2)} π).`,
            url: '/#orders',
            metadata: {
              orderId: openedOrder.id,
              orderNumber: openedOrder.orderNumber,
              cropName: openedOrder.cropName,
              event: 'order_created',
            },
          });
          setPendingEscrowOrder(openedOrder);
          setEscrowOrderId(openedOrder.id);
          setActiveWorkspaceTab('orders');
          showNotice(
            `Escrow ${openedOrder.orderNumber} created at negotiated ${openedOrder.unitPricePi.toFixed(
              2
            )} π/kg. Complete Pi payment to lock escrow.`
          );
        }
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message.includes('sold out') ||
            error.message.includes('kg left') ||
            error.message.includes('cloud ledger') ||
            error.message.includes('RFQ') ||
            error.message.includes('producer'))
        ) {
          throw error;
        }
        handleFirestoreError(error, OperationType.WRITE, 'orders');
      }
      return;
    }

    if (piSession) {
      const token = piSession.chatToken || piSession.accessToken;
      if (!token) throw new Error('Verified Pi session token required to lock RFQ escrow.');
      const res = await fetch(
        `/api/chats/${encodeURIComponent(input.chatId)}/messages/${encodeURIComponent(
          input.messageId
        )}/convert-escrow`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            buyerName: me.name,
            distributorId,
            distributorOwnerId,
            distributorName,
            deliveryRegion: input.deliveryRegion,
            deliveryGhanaPostGps: input.deliveryGhanaPostGps,
            deliveryPlusCode: input.deliveryPlusCode,
            deliveryLandmark: input.deliveryLandmark,
            shipmentBatchId: validBatchId,
          }),
        }
      );
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        order?: WholesaleOrder;
        listing?: HarvestListing;
        message?: ChatMessage;
        thread?: ChatThread;
      };
      if (!res.ok || !payload?.order) {
        throw new Error(payload?.error || 'Unable to convert RFQ quote to escrow contract.');
      }

      if (payload.message) {
        const updatedMsg = payload.message;
        setActiveChatMessages((prev) =>
          prev.map((m) => (m.id === updatedMsg.id ? updatedMsg : m))
        );
      }
      if (payload.thread) {
        const updatedThread = payload.thread;
        setPiServerChats((prev) => {
          const rest = prev.filter((t) => t.id !== updatedThread.id);
          return [updatedThread, ...rest].sort(
            (a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0)
          );
        });
      }
      if (payload.listing) {
        const updatedListing = payload.listing;
        setServerPiListings((prev) =>
          prev.some((l) => l.id === updatedListing.id)
            ? prev.map((l) => (l.id === updatedListing.id ? updatedListing : l))
            : prev
        );
        setLocalPiListings((prev) =>
          prev.some((l) => l.id === updatedListing.id)
            ? prev.map((l) => (l.id === updatedListing.id ? updatedListing : l))
            : prev
        );
      } else {
        const matchedListing = activeListings.find((l) => l.id === input.quote.listingId);
        if (matchedListing) {
          applyPiLocalStockDeduction([
            {
              listing: matchedListing,
              quantityKg: input.quote.quantityKg,
              orderId: payload.order.id,
            },
          ]);
        }
      }

      const createdOrder = payload.order;
      setPiServerOrders((prev) => [
        createdOrder,
        ...prev.filter((o) => o.id !== createdOrder.id),
      ]);
      setPendingEscrowOrder(createdOrder);
      setEscrowOrderId(createdOrder.id);
      setActiveWorkspaceTab('orders');
      showNotice(
        `Escrow ${createdOrder.orderNumber} created at negotiated ${createdOrder.unitPricePi.toFixed(
          2
        )} π/kg. Complete Pi payment to lock escrow.`
      );
    }
  };

  // Distributor Star Rating & Delivery Review Handlers
  const handleSubmitDistributorReview = async (params: {
    order: WholesaleOrder;
    rating: number;
    comment: string;
  }) => {
    const { order } = params;
    const activeUid = authUser?.uid || piSession?.uid;
    if (!activeUid) {
      throw new Error('Sign in with Pi or Google to rate a distributor.');
    }
    if (order.status !== 'delivered' || order.logisticsMode !== 'local_distributor') {
      throw new Error('Only delivered orders fulfilled by a local distributor can be rated.');
    }
    if (order.farmerId !== activeUid) {
      throw new Error('Only the fulfilling farmer for this contract can rate the distributor.');
    }

    const reviewId = buildReviewIdForOrder(order.id);
    if (mergedReviews.some((r) => r.id === reviewId || r.orderId === order.id)) {
      throw new Error('A distributor review has already been submitted for this contract.');
    }

    const rating = Math.min(5, Math.max(1, Math.round(params.rating)));
    const comment = params.comment.trim().slice(0, BLUEPRINT_LIMITS.REVIEW_COMMENT_MAX);
    if (comment.length < 3) {
      throw new Error('Please write at least 3 characters for your review.');
    }

    const distributorId = resolveDistributorIdForOrder(order, activeProducers);
    const rawFarmerName = (
      userProfile?.organization ||
      userProfile?.displayName ||
      authUser?.displayName ||
      (piSession ? `@${piSession.username}` : '') ||
      order.farmName ||
      'Verified Farmer'
    )
      .trim()
      .slice(0, 100);
    const farmerName = rawFarmerName.length >= 2 ? rawFarmerName : 'Verified Farmer';
    const nowMs = Date.now();

    if (authUser) {
      try {
        await setDoc(doc(db, 'reviews', reviewId), {
          orderId: order.id,
          orderNumber: order.orderNumber,
          distributorId,
          distributorName: order.distributorName,
          farmerId: authUser.uid,
          farmerName,
          rating,
          comment,
          deliveryRegion: order.deliveryRegion,
          createdAtMs: nowMs,
          createdAt: serverTimestamp(),
        });
        showNotice(
          `Submitted ${rating}/5 rating for ${order.distributorName} on ${order.orderNumber}.`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `reviews/${reviewId}`);
      }
      return;
    }

    if (piSession) {
      const token = piSession.chatToken || piSession.accessToken;
      if (token && piSession.verifiedByServer) {
        const res = await fetch('/api/reviews', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            orderId: order.id,
            orderNumber: order.orderNumber,
            distributorId,
            distributorName: order.distributorName,
            farmerName,
            rating,
            comment,
            deliveryRegion: order.deliveryRegion,
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || !payload?.review) {
          throw new Error(payload?.error || 'Unable to save distributor review.');
        }
        const saved = payload.review as DistributorReview;
        setServerPiReviews((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      } else {
        const localReview: DistributorReview = {
          id: reviewId,
          orderId: order.id,
          orderNumber: order.orderNumber,
          distributorId,
          distributorName: order.distributorName,
          farmerId: piSession.uid,
          farmerName,
          rating,
          comment,
          deliveryRegion: order.deliveryRegion,
          createdAtMs: nowMs,
        };
        setLocalPiReviews((prev) => [localReview, ...prev.filter((r) => r.id !== reviewId)]);
      }
      showNotice(
        `Submitted ${rating}/5 rating for ${order.distributorName} on ${order.orderNumber}.`
      );
    }
  };

  const handleViewDistributorReviewsFromOrder = (order: WholesaleOrder) => {
    const matched = findPartnerForOrderDistributor(order, activeProducers);
    if (matched) {
      setViewReviewsPartner(matched);
      return;
    }
    const fallbackPartner: Producer = {
      id: resolveDistributorIdForOrder(order, activeProducers),
      ownerId: order.farmerId,
      businessName: order.distributorName,
      partnerType: 'distributor',
      specialty: 'Regional Logistics Partner',
      region: order.deliveryRegion,
      capacityTonsPerMonth: 0,
      deliveryRadiusKm: 0,
      coldChainAvailable: false,
      verificationStatus: 'verified',
      isPublic: true,
    };
    setViewReviewsPartner(fallbackPartner);
  };

  const activeEscrowOrder = useMemo(() => {
    if (!escrowOrderId) return null;
    return (
      mergedOrders.find((o) => o.id === escrowOrderId) ||
      (pendingEscrowOrder?.id === escrowOrderId ? pendingEscrowOrder : null)
    );
  }, [escrowOrderId, mergedOrders, pendingEscrowOrder]);

  const trackedOrderId = activeEscrowOrder?.id || exportDocsOrder?.id || null;

  useEffect(() => {
    if (!trackedOrderId) {
      setActiveOrderTrackingEvents([]);
      setTrackingLoading(false);
      return;
    }

    const isFirestoreOrder = Boolean(
      authUser &&
        (buyerOrders.some((o) => o.id === trackedOrderId) ||
          farmerOrders.some((o) => o.id === trackedOrderId) ||
          distributorOrders.some((o) => o.id === trackedOrderId) ||
          adminDbDisputedOrders.some((o) => o.id === trackedOrderId))
    );

    if (authUser && isFirestoreOrder) {
      setTrackingLoading(true);
      const q = query(
        collection(db, 'orders', trackedOrderId, 'trackingEvents'),
        orderBy('recordedAtMs', 'desc'),
        limit(60)
      );
      const unsub = onSnapshot(
        q,
        (snap) => {
          setActiveOrderTrackingEvents(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ShipmentTrackingEvent, 'id'>),
            }))
          );
          setTrackingLoading(false);
        },
        (error) => {
          setTrackingLoading(false);
          handleFirestoreError(error, OperationType.LIST, `orders/${trackedOrderId}/trackingEvents`);
        }
      );
      return () => unsub();
    }

    const localFallback = localTrackingByOrderId[trackedOrderId] || [];
    setActiveOrderTrackingEvents(localFallback);
    if (!piSession?.verifiedByServer) {
      setTrackingLoading(false);
      return;
    }

    let cancelled = false;
    setTrackingLoading(true);
    void getUploadAuthTokens()
      .then((tokens) => {
        if (!tokens?.authToken) return null;
        return fetch(`/api/orders/${trackedOrderId}/tracking`, {
          headers: {
            Authorization: `Bearer ${tokens.authToken}`,
            ...(tokens.piToken ? { 'X-Pi-Token': tokens.piToken } : {}),
          },
        });
      })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data: { events?: ShipmentTrackingEvent[] } | null) => {
        if (!cancelled) {
          if (Array.isArray(data?.events)) {
            setActiveOrderTrackingEvents(data.events);
          }
          setTrackingLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setTrackingLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    trackedOrderId,
    authUser?.uid,
    piSession?.verifiedByServer,
    buyerOrders,
    farmerOrders,
    distributorOrders,
    adminDbDisputedOrders,
    localTrackingByOrderId,
  ]);

  const canLogTrackingForActiveOrder = Boolean(
    activeEscrowOrder &&
      effectiveUid &&
      (activeEscrowOrder.farmerId === effectiveUid ||
        activeEscrowOrder.distributorOwnerId === effectiveUid ||
        (activeEscrowOrder.logisticsMode === 'local_distributor' &&
          userProfile?.role === 'distributor' &&
          userProfile.organization.trim().toLowerCase() ===
            activeEscrowOrder.distributorName.trim().toLowerCase()) ||
        isAdmin)
  );

  const totalManifestItems = cart.length;
  const totalManifestPi = cart.reduce(
    (sum, item) => sum + item.quantityKg * item.listing.pricePerKgPi,
    0
  );

  const activeRegistrationRole: RegistrationRole | null =
    userProfile?.role === 'farmer' ||
    userProfile?.role === 'trader' ||
    userProfile?.role === 'distributor' ||
    userProfile?.role === 'consumer'
      ? userProfile.role
      : userProfile?.role === 'buyer'
      ? 'trader'
      : piSession?.role || null;

  const openRoleRegistration = (role: RegistrationRole) => {
    setModalInitialRole(role);
    setAccountModalOpen(true);
  };

  const openLegalPage = (tab: LegalComplianceTab) => {
    setLegalPageTab(tab);
    setActiveWorkspaceTab('legal');
    const targetRoute = getRouteForLegalTab(tab);
    if (window.location.pathname !== targetRoute) {
      window.history.pushState({ legalTab: tab }, '', targetRoute);
    }
    window.setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 30);
  };

  const selectWorkspaceTab = (tab: WorkspaceTab, anchorId?: string) => {
    if (
      (tab !== 'legal' && resolveLegalTabFromPathname(window.location.pathname)) ||
      (tab !== 'admin' && window.location.pathname === '/admin')
    ) {
      window.history.pushState(null, '', '/');
    }
    setActiveWorkspaceTab(tab);
    window.setTimeout(() => {
      if (anchorId) {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 40);
  };

  return (
    <div id="top" className="min-h-screen bg-[#F8F8F6] text-[#18221D] pb-20 md:pb-6">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <Header
        user={authUser}
        profile={userProfile}
        piSession={piSession}
        activeTab={activeWorkspaceTab}
        manifestCount={totalManifestItems}
        myListingsCount={myListings.length}
        isAdmin={isAdmin}
        adminQueueCount={adminQueueCount}
        piSandboxMode={piSandboxMode}
        onSelectTab={(tab) => selectWorkspaceTab(tab)}
        onOpenManifest={() => setManifestOpen(true)}
        onOpenPublish={() => {
          if (!isAnySignedIn) {
            setAccountModalOpen(true);
          } else {
            setEditingListing(null);
            setPublishModalOpen(true);
          }
        }}
        onOpenMyListings={() => {
          if (!isAnySignedIn) {
            setAccountModalOpen(true);
          } else {
            setMarketplaceViewMode('my_listings');
            selectWorkspaceTab('trade', 'marketplace');
          }
        }}
        onOpenScanner={() => setOrderScannerOpen(true)}
        onOpenLegalPage={openLegalPage}
        onAdminSignIn={triggerAdminSignInFlow}
        onSignOut={handleSignOut}
        onOpenAccount={() => {
          setModalInitialRole(activeRegistrationRole || 'farmer');
          setAccountModalOpen(true);
        }}
      />

      <OfflineSyncBar
        isOnline={isOnline}
        tasks={offlineTasks}
        syncing={offlineSyncing}
        isSignedIn={isAnySignedIn}
        onSyncNow={() => void flushOfflineDeliveryQueue()}
        onRetryTask={(taskId) => void flushOfflineDeliveryQueue(taskId)}
        onRemoveTask={(taskId) => void removeOfflineDeliveryTask(taskId)}
        onClearFailed={() => void clearFailedOfflineTasks()}
        onRequireSignIn={() => setAccountModalOpen(true)}
      />

      {bannerNotice && (
        <div className="bg-[#1B4332] text-white text-xs py-2.5 px-6 text-center">
          <div className="max-w-[1200px] mx-auto flex items-center justify-between gap-4">
            <span>{bannerNotice}</span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              className="underline underline-offset-2 shrink-0"
            >
              {t('common.dismiss')}
            </button>
          </div>
        </div>
      )}

      {/* Workspace Anchor */}
      <div id="workspace" className="scroll-mt-14" />

      {/* TAB 1: MARKETPLACE & GUEST DISCOVERY HERO */}
      {activeWorkspaceTab === 'trade' && (
        <>
          {!isAnySignedIn ? (
            <>
              <section className="py-8 md:py-12 border-b border-[#E2E5DF] bg-gradient-to-b from-white via-white to-[#F4F6F2]">
                <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-8">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                    <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
                      <p className="text-xs font-medium tracking-wide uppercase text-[#1B4332]">
                        {t('hero.eyebrow', { network: piNetworkTitle })}
                      </p>
                      <h1
                        className="font-display font-bold tracking-tight text-[#18221D] leading-[1.06]"
                        style={{
                          fontSize: 'clamp(2rem, 3.8vw, 3.1rem)',
                          textWrap: 'balance',
                        }}
                      >
                        {t('hero.title')}
                      </h1>
                      <p className="text-sm sm:text-base text-[#4A5A52] max-w-[56ch] leading-relaxed">
                        {t('hero.subtitle')}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => selectWorkspaceTab('trade', 'marketplace')}
                          className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-medium bg-[#1B4332] text-white rounded-xl hover:bg-[#2D6A4F] shadow-sm transition-all whitespace-nowrap shrink-0"
                        >
                          <span>{t('hero.browseLots')}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAccountModalOpen(true)}
                          className="min-h-[44px] px-5 py-2.5 text-sm font-medium text-[#18221D] bg-white border border-[#D4D8D0] rounded-xl hover:border-[#1B4332] transition-colors whitespace-nowrap shrink-0"
                        >
                          {t('nav.signInRegister')}
                        </button>
                      </div>
                    </div>

                    <div className="lg:col-span-6">
                      <div className="w-full h-64 sm:h-80 lg:h-[320px] rounded-2xl overflow-hidden bg-[#ECEEE8] border border-[#E2E5DF] shadow-[0_20px_48px_-22px_rgba(24,34,29,0.22)]">
                        <ResilientImage
                          imageKey="hero"
                          alt="Global farm wholesale dispatch dock with harvested produce crates and delivery van"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Clean 4-Column Trust Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 lg:divide-x lg:divide-[#E2E5DF] pt-6 border-t border-[#E2E5DF]">
                    <div className="lg:pr-6">
                      <div className="text-xs text-[#4A5A52]">{t('hero.statVolume')}</div>
                      <div className="font-mono text-xl font-semibold text-[#18221D] tabular-nums mt-0.5">
                        {activeListings
                          .reduce((sum, lot) => sum + lot.availableKg, 0)
                          .toLocaleString()}{' '}
                        kg
                      </div>
                    </div>
                    <div className="lg:px-6">
                      <div className="text-xs text-[#4A5A52]">{t('hero.statNetwork')}</div>
                      <div className="font-mono text-xl font-semibold text-[#18221D] tabular-nums mt-0.5">
                        {t('hero.statPartners', { count: activeProducers.length })}
                      </div>
                    </div>
                    <div className="lg:px-6">
                      <div className="text-xs text-[#4A5A52]">{t('hero.statRail')}</div>
                      <div className="font-mono text-xl font-semibold text-[#15803D] tabular-nums mt-0.5">
                        Pi Mainnet
                      </div>
                    </div>
                    <div className="lg:pl-6">
                      <div className="text-xs text-[#4A5A52]">{t('hero.statMargin')}</div>
                      <div className="font-mono text-xl font-semibold text-[#18221D] tabular-nums mt-0.5">
                        {t('hero.statMarginVal')}
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <RoleRegistrationSection
                activeRole={activeRegistrationRole}
                isAuthenticated={isAnySignedIn}
                piSession={piSession}
                profile={userProfile}
                piBrowserDetected={piBrowserDetected}
                piSandboxMode={piSandboxMode}
                onSelectRole={openRoleRegistration}
              />
            </>
          ) : (
            <section className="py-4 bg-white border-b border-[#E2E5DF]">
              <div className="max-w-[1200px] mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                  <div>
                    <span className="text-[#6B7280]">{t('hero.volumeShort')} </span>
                    <span className="font-mono font-semibold text-[#18221D] tabular-nums">
                      {activeListings.reduce((sum, lot) => sum + lot.availableKg, 0).toLocaleString()} kg
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6B7280]">{t('hero.networkShort')} </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNetworkSubTab('directory');
                        selectWorkspaceTab('network');
                      }}
                      className="font-mono font-semibold text-[#1B4332] hover:underline tabular-nums"
                    >
                      {t('hero.statPartners', { count: activeProducers.length })}
                    </button>
                  </div>
                  <div>
                    <span className="text-[#6B7280]">{t('hero.modeShort')} </span>
                    <span className="font-mono font-semibold text-[#15803D]">
                      Pi Mainnet
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setModalInitialRole(activeRegistrationRole || 'farmer');
                    setAccountModalOpen(true);
                  }}
                  className="text-xs font-medium text-[#1B4332] hover:underline whitespace-nowrap"
                >
                  {t('hero.accountProfile')} &rarr;
                </button>
              </div>
            </section>
          )}

          {/* Wholesale Produce, Finished Products & Farm Inputs Marketplace */}
          <section id="marketplace" className="py-8 md:py-10">
            <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-6">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[#4A5A52] mb-1">
                    {t('market.eyebrow')}
                  </p>
                  <h2 className="text-2xl font-bold text-[#18221D]">
                    {t('market.title')}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1 p-1 bg-[#ECEEE8] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setMarketplaceViewMode('exchange')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        marketplaceViewMode === 'exchange'
                          ? 'bg-white text-[#18221D] shadow-sm'
                          : 'text-[#4A5A52] hover:text-[#18221D]'
                      }`}
                    >
                      {t('market.allLots')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isAnySignedIn) {
                          setAccountModalOpen(true);
                        } else {
                          setMarketplaceViewMode('my_listings');
                        }
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        marketplaceViewMode === 'my_listings'
                          ? 'bg-white text-[#18221D] shadow-sm'
                          : 'text-[#4A5A52] hover:text-[#18221D]'
                      }`}
                    >
                      {t('nav.myListings')}{isAnySignedIn ? ` (${myListings.length})` : ''}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (!isAnySignedIn) {
                        setAccountModalOpen(true);
                      } else {
                        setEditingListing(null);
                        setPublishModalOpen(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Publish Lot</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setManifestOpen(true)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors whitespace-nowrap shrink-0"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Manifest</span>
                    <span className="font-mono tabular-nums">
                      ({totalManifestItems}
                      {totalManifestPi > 0 ? ` · ${totalManifestPi.toFixed(1)}π` : ''})
                    </span>
                  </button>
                </div>
              </div>

              {marketplaceViewMode === 'my_listings' ? (
                <MyListingsSection
                  listings={myListings}
                  isSignedIn={isAnySignedIn}
                  onBackToMarketplace={() => setMarketplaceViewMode('exchange')}
                  onOpenPublish={() => {
                    setEditingListing(null);
                    setPublishModalOpen(true);
                  }}
                  onEditListing={(lot) => {
                    setEditingListing(lot);
                    setPublishModalOpen(true);
                  }}
                  onQuickUpdateListing={handleQuickUpdateListing}
                  onDeleteListing={handleDeleteListing}
                  onOpenAccount={() => setAccountModalOpen(true)}
                />
              ) : (
                <>
                  {/* Single Unified Marketplace Toolbar */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-[#E2E5DF] rounded-xl p-3">
                    <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F2EE] rounded-lg">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'foods', label: 'Foods' },
                          { id: 'finished_products', label: 'Finished Goods' },
                          { id: 'farm_inputs', label: 'Farm Inputs' },
                        ] as const
                      ).map((tab) => {
                        const active = marketplaceSectionFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setMarketplaceSectionFilter(tab.id);
                              if (tab.id === 'finished_products' || tab.id === 'farm_inputs') {
                                setCategoryFilter('All');
                              }
                            }}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-white text-[#18221D] shadow-sm'
                                : 'text-[#4A5A52] hover:text-[#18221D]'
                            }`}
                          >
                            {tab.label}{' '}
                            <span className="font-mono tabular-nums text-[#6B7280]">
                              ({sectionCounts[tab.id]})
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-xl">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          placeholder={t('market.searchPlaceholder')}
                          className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332] focus:bg-white"
                        />
                      </div>

                      {(marketplaceSectionFilter === 'all' || marketplaceSectionFilter === 'foods') && (
                        <select
                          value={categoryFilter}
                          onChange={(e) => {
                            const val = e.target.value as 'All' | FoodCategory;
                            setCategoryFilter(val);
                            if (val !== 'All') {
                              setMarketplaceSectionFilter('foods');
                            }
                          }}
                          aria-label="Filter by food category"
                          className="px-3 py-2 text-xs sm:text-sm bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                        >
                          <option value="All">All Foods</option>
                          {FOOD_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      )}

                      <select
                        value={gradeFilter}
                        onChange={(e) => setGradeFilter(e.target.value as 'All' | QualityGrade)}
                        aria-label="Filter by quality grade"
                        className="px-3 py-2 text-xs sm:text-sm bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      >
                        <option value="All">All Grades</option>
                        <option value="Grade A Export">Grade A Export</option>
                        <option value="Organic Certified">Organic Certified</option>
                        <option value="Standard Bulk">Standard Bulk</option>
                      </select>
                    </div>
                  </div>

                  {/* Organized Marketplace Sections */}
                  {filteredListings.length === 0 ? (
                    <div className="bg-white border border-[#E2E5DF] rounded-xl p-12 text-center space-y-2">
                      <h3 className="text-base font-semibold text-[#18221D]">
                        No marketplace listings match your filters
                      </h3>
                      <p className="text-sm text-[#4A5A52]">
                        Clear your search query or reset filters to view Foods, Finished Products, and Farm Inputs.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setMarketplaceSectionFilter('all');
                          setCategoryFilter('All');
                          setGradeFilter('All');
                        }}
                        className="mt-2 px-4 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg"
                      >
                        Reset Filters
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-10">
                      {groupedFilteredSections.map((group) => (
                        <div key={group.id} className="space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-2.5 border-b border-[#E2E5DF]">
                            <div className="flex items-baseline gap-2.5">
                              <h3 className="text-lg font-bold text-[#18221D]">
                                {group.label}
                              </h3>
                              <span className="font-mono text-xs text-[#4A5A52] tabular-nums">
                                {group.items.length} {group.items.length === 1 ? 'listing' : 'listings'}
                              </span>
                            </div>

                            {marketplaceSectionFilter === 'all' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMarketplaceSectionFilter(group.id);
                                  setCategoryFilter('All');
                                }}
                                className="text-xs font-medium text-[#1B4332] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
                              >
                                View only {group.label} &rarr;
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {group.items.map((lot) => {
                              const isSoldOut = lot.status === 'sold_out' || lot.availableKg <= 0;
                              const effectiveMoq = isSoldOut ? 0 : Math.min(lot.moqKg, lot.availableKg);
                              return (
                                <article
                                  key={lot.id}
                                  className="group bg-white border border-[#E2E5DF] rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1B4332]/40 hover:shadow-[0_16px_36px_-18px_rgba(24,34,29,0.16)]"
                                >
                                  <div className="relative aspect-[4/3] w-full bg-[#ECEEE8] overflow-hidden">
                                    <ResilientImage
                                      imageKey={lot.imageKey}
                                      photoUrl={lot.harvestPhotos?.[0]?.url}
                                      alt={`${lot.cropName} supplied by ${lot.farmName}`}
                                      className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                                        isSoldOut ? 'opacity-60 grayscale-[35%]' : ''
                                      }`}
                                    />
                                    {isSoldOut && (
                                      <span className="absolute top-3 right-3 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide bg-[#18221D]/90 text-white rounded-md">
                                        Sold Out
                                      </span>
                                    )}
                                  </div>

                                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                                    <div className="space-y-1">
                                      <div className="text-xs text-[#4A5A52]">
                                        {lot.category} · {lot.qualityGrade}
                                      </div>
                                      <h4 className="text-base font-semibold text-[#18221D] leading-snug group-hover:text-[#1B4332] transition-colors">
                                        {lot.cropName}
                                      </h4>
                                      <p className="text-xs text-[#4A5A52] truncate">
                                        {lot.farmName} · {lot.region}
                                        {lot.ghanaPostGps ? (
                                          <span className="font-mono tabular-nums"> · {lot.ghanaPostGps}</span>
                                        ) : null}
                                      </p>
                                    </div>

                                    <div className="pt-3 border-t border-[#E2E5DF] space-y-3">
                                      <div className="flex items-baseline justify-between gap-2">
                                        <div>
                                          <span className="font-mono text-lg font-semibold text-[#B45309] tabular-nums">
                                            {lot.pricePerKgPi.toFixed(2)} π
                                          </span>
                                          <span className="text-xs text-[#4A5A52]"> / kg</span>
                                        </div>
                                        <div
                                          className={`text-xs font-mono tabular-nums ${
                                            isSoldOut ? 'text-[#B91C1C] font-semibold' : 'text-[#4A5A52]'
                                          }`}
                                        >
                                          {isSoldOut
                                            ? '0 kg left'
                                            : `${lot.availableKg.toLocaleString()} kg left · MOQ ${effectiveMoq.toLocaleString()}`}
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedLot(lot)}
                                          className="flex-1 min-h-[40px] py-2 px-3 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors whitespace-nowrap"
                                        >
                                          {isSoldOut ? 'View Lot' : 'Inspect & Order'}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isSoldOut}
                                          onClick={() => handleAddToManifest(lot, effectiveMoq)}
                                          className="min-h-[40px] py-2 px-3 text-xs font-medium text-[#18221D] bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg hover:border-[#1B4332] hover:bg-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                                        >
                                          {isSoldOut ? 'Sold Out' : '+ Stage MOQ'}
                                        </button>
                                        {(!effectiveUid || lot.farmerId !== effectiveUid) && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setReportTarget({
                                                type: 'listing',
                                                id: lot.id,
                                                label: `${lot.cropName} — ${lot.farmName}`,
                                              })
                                            }
                                            aria-label={`Report listing ${lot.cropName}`}
                                            title="Report listing"
                                            className="min-h-[40px] px-2.5 py-2 text-xs font-medium text-[#4A5A52] hover:text-[#B91C1C] bg-[#F8F8F6] border border-[#D4D8D0] hover:border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg transition-colors shrink-0 inline-flex items-center justify-center"
                                          >
                                            <Flag className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </>
      )}

      {/* TAB 2: PARTNER LOCATOR & TRADE CHATS (Clean Segmented Switcher) */}
      {activeWorkspaceTab === 'network' && (
        <div>
          <div className="bg-white border-b border-[#E2E5DF]">
            <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-[#ECEEE8] rounded-lg">
                <button
                  type="button"
                  onClick={() => setNetworkSubTab('directory')}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    networkSubTab === 'directory'
                      ? 'bg-white text-[#18221D] shadow-sm'
                      : 'text-[#4A5A52] hover:text-[#18221D]'
                  }`}
                >
                  Partner Directory ({activeProducers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNetworkSubTab('chats')}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    networkSubTab === 'chats'
                      ? 'bg-white text-[#18221D] shadow-sm'
                      : 'text-[#4A5A52] hover:text-[#18221D]'
                  }`}
                >
                  Trade &amp; RFQ Chats ({mergedChats.length})
                </button>
              </div>

              <span className="text-xs text-[#4A5A52]">
                {networkSubTab === 'directory'
                  ? 'Find verified farms, cold-chain distributors, and wholesale buyers'
                  : 'Negotiate Pi/kg RFQ quotes and convert deals directly to escrow'}
              </span>
            </div>
          </div>

          {networkSubTab === 'directory' ? (
            <LocatorDirectorySection
              partners={activeProducers}
              userProfile={userProfile}
              mapsApiKey={mapsApiKey}
              reviews={mergedReviews}
              onOpenRegister={() => {
                setModalInitialRole(activeRegistrationRole || 'farmer');
                setAccountModalOpen(true);
              }}
              onStartChat={(partner) => {
                void handleStartChatWithPartner(partner);
              }}
              onReportPartner={(partner) =>
                setReportTarget({
                  type: 'partner',
                  id: partner.id,
                  label: partner.businessName,
                })
              }
            />
          ) : (
            <ChatsSection
              isSignedIn={isAnySignedIn}
              hasPiSession={Boolean(piSession?.uid)}
              currentUid={effectiveUid}
              threads={mergedChats}
              activeChatId={activeChatId}
              messages={activeChatMessages}
              messagesLoading={chatMessagesLoading}
              partners={activeProducers}
              listings={activeListings}
              orders={mergedOrders}
              userProfile={userProfile}
              pendingQuotePrefill={chatQuotePrefill}
              onSelectChat={setActiveChatId}
              onStartChatWithPartner={handleStartChatWithPartner}
              onSendMessage={handleSendChatMessage}
              onSendRfqQuote={handleSendRfqQuote}
              onRespondRfqQuote={handleRespondRfqQuote}
              onConvertRfqToEscrow={handleConvertRfqToEscrow}
              onOpenEscrowOrder={(order) => {
                setActiveWorkspaceTab('orders');
                setEscrowOrderId(order.id);
              }}
              onReportPartner={(counterparty) => {
                const matchedPartner = activeProducers.find(
                  (p) => p.ownerId === counterparty.id || p.id === counterparty.id
                );
                setReportTarget({
                  type: 'partner',
                  id: matchedPartner?.id || counterparty.id,
                  label: matchedPartner?.businessName || counterparty.name,
                });
              }}
              onOpenAccount={() => setAccountModalOpen(true)}
            />
          )}
        </div>
      )}

      {/* TAB 3: COMBINED ORDERS, QR DELIVERY & COLLAPSIBLE ESCROW GUIDE */}
      {activeWorkspaceTab === 'orders' && (
        <>
          <OrderLedgerSection
            orders={mergedOrders}
            currentUid={effectiveUid}
            loading={ordersLoading}
            reviews={mergedReviews}
            onOpenEscrow={(order) => setEscrowOrderId(order.id)}
            onOpenOrderQr={(order) => setQrOrderTarget(order)}
            onOpenExportDocs={(order) => {
              setExportDocsBatch(null);
              setExportDocsOrder(order);
            }}
            onOpenBatchExportDocs={(batchId, orders) => {
              setExportDocsOrder(null);
              setExportDocsBatch({ batchId, orders });
            }}
            onOpenOrderScanner={() => setOrderScannerOpen(true)}
            onFundEscrow={handleFundEscrow}
            onMarkInTransit={(order) => handleMarkInTransit(order)}
            onConfirmDelivery={(order) => handleConfirmDelivery(order)}
            onCancelOrder={handleCancelOrder}
            onEnforceOrderSla={handleEnforceOrderSla}
            onAssignShipmentBatch={handleAssignShipmentBatch}
            onBulkMarkInTransit={handleBulkMarkInTransit}
            onBulkConfirmDelivery={handleBulkConfirmDelivery}
            onRateDistributor={(order) => setReviewTargetOrder(order)}
            onViewDistributorReview={handleViewDistributorReviewsFromOrder}
            onOpenAccount={() => setAccountModalOpen(true)}
          />

          {/* Compact Collapsible Pi Settlement Guide */}
          <section id="settlement" className="py-8 bg-white border-t border-[#E2E5DF]">
            <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#18221D]">
                    How Wholesale Pi Escrow Works
                  </h3>
                  <p className="text-xs text-[#4A5A52]">
                    {piNetworkTitle} milestone protection across dispatch and confirmed delivery.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="px-2.5 py-1 text-xs font-mono font-semibold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-md">
                    Pi Mainnet
                  </span>

                  <button
                    type="button"
                    onClick={() => setEscrowGuideOpen((prev) => !prev)}
                    aria-expanded={escrowGuideOpen}
                    className="px-3 py-1.5 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
                  >
                    {escrowGuideOpen ? 'Hide Guide' : 'View 3-Step Guide'}
                  </button>
                </div>
              </div>

              {escrowGuideOpen && (
                <div className="space-y-4 pt-2 border-t border-[#E2E5DF]">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-5 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-1.5">
                      <div className="text-xs font-mono font-semibold text-[#1B4332]">01. Contract Staging</div>
                      <h4 className="text-sm font-semibold text-[#18221D]">Lock Bulk Volume &amp; Logistics</h4>
                      <p className="text-xs text-[#4A5A52] leading-relaxed">
                        Buyers stage harvest lots above farm MOQ and assign a verified distributor or farm-gate loading bay pickup.
                      </p>
                    </div>

                    <div className="p-5 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-1.5">
                      <div className="text-xs font-mono font-semibold text-[#1B4332]">02. Pi Server Approval</div>
                      <h4 className="text-sm font-semibold text-[#18221D]">Sign &amp; Fund Escrow in Pi</h4>
                      <p className="text-xs text-[#4A5A52] leading-relaxed">
                        Payments route through server-side approval and blockchain verification before farm dispatch begins.
                      </p>
                    </div>

                    <div className="p-5 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-1.5">
                      <div className="text-xs font-mono font-semibold text-[#1B4332]">03. Delivery Release</div>
                      <h4 className="text-sm font-semibold text-[#18221D]">Scan Waybill QR &amp; Release Pi</h4>
                      <p className="text-xs text-[#4A5A52] leading-relaxed">
                        Farmers mark lots in transit upon loading; distributors scan Order QR or buyers confirm delivery to release Pi.
                      </p>
                    </div>
                  </div>
                  <div className="text-xs text-[#6B7280] font-mono">
                    SDK: {piBrowserDetected ? 'Pi Browser Detected' : 'Pi Browser Required'} · Payment Gate:{' '}
                    {piServerConfigured ? 'Active (Pi-Only Mainnet)' : 'PI_API_KEY Required'}
                  </div>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* TAB 4: MARKET NEWS, 30-DAY PRICE TRENDS, WATCHLIST & WEATHER FORECAST */}
      {activeWorkspaceTab === 'news' && (
        <NewsAlertsSection
          listings={activeListings}
          settledTrades={mergedPriceHistory}
          liveRates={livePiRates}
          ratesLoading={liveRatesLoading}
          onRefreshLiveRates={() => void refreshLivePiRates(true)}
          userProfile={userProfile}
          isSignedIn={isAnySignedIn}
          priceAlerts={effectivePriceAlerts}
          selectedHubId={selectedWeatherHubId}
          onSelectHubId={setSelectedWeatherHubId}
          weather={weatherSnapshot}
          weatherLoading={weatherLoading}
          weatherError={weatherError}
          onRefreshWeather={() => setWeatherRefreshNonce((n) => n + 1)}
          onInspectListing={(lot) => setSelectedLot(lot)}
          onOpenAccount={() => setAccountModalOpen(true)}
          onCreatePriceAlert={handleCreatePriceAlert}
          onTogglePriceAlert={handleTogglePriceAlert}
          onDeletePriceAlert={handleDeletePriceAlert}
          pushConfig={pushConfig}
          pushSupported={pushSupported}
          pushPermission={pushPermission}
          browserPushSubscribed={browserPushSubscribed}
          serverPushCount={serverPushCount}
          notificationPrefs={notificationPrefs}
          notificationLogs={notificationLogs}
          notificationsLoading={notificationsLoading}
          onEnableBrowserPush={handleEnableBrowserPush}
          onDisableBrowserPush={handleDisableBrowserPush}
          onSaveNotificationPrefs={handleSaveNotificationPrefs}
          onSendTestNotification={handleSendTestNotification}
          onRunBackgroundCheckNow={handleRunBackgroundCheckNow}
          onRefreshNotificationLogs={refreshPushStateAndLogs}
          onClearNotificationLogs={handleClearNotificationLogs}
          onNavigateWorkspace={(targetUrl) => {
            if (targetUrl === '/#orders') {
              setActiveWorkspaceTab('orders');
            } else if (targetUrl === '/#network') {
              setActiveWorkspaceTab('network');
              setNetworkSubTab('chats');
            } else if (targetUrl === '/#admin') {
              setActiveWorkspaceTab('admin');
            } else if (targetUrl === '/#trade') {
              setActiveWorkspaceTab('trade');
            }
          }}
        />
      )}

      {/* TAB 5: PARTNER KYC VERIFICATION, ESCALATED DISPUTE ARBITRATION & SAFETY REPORTS (ADMIN ONLY) */}
      {activeWorkspaceTab === 'admin' && (
        <AdminVerificationSection
          isAdmin={isAdmin}
          partners={adminQueuePartners}
          disputedOrders={adminQueueDisputedOrders}
          reports={adminQueueReports}
          supportTickets={adminSupportTickets}
          loading={adminQueueLoading}
          piA2uWalletConfigured={piA2uWalletConfigured}
          piReadiness={adminPiReadiness}
          onPiReadinessUpdated={(readiness) => {
            setAdminPiReadiness(readiness);
            setPiServerConfigured(readiness.serverKeyConfigured);
            setPiA2uWalletConfigured(Boolean(readiness.a2uWalletConfigured));
          }}
          getAuthTokens={getUploadAuthTokens}
          onRefreshQueue={fetchPiAdminQueue}
          onVerifyPartnerKyc={handleVerifyPartnerKyc}
          onArbitrateDispute={handleAdminArbitrateOrder}
          onResolveReport={handleResolveModerationReport}
          onResolveSupportTicket={handleResolveSupportTicket}
          onInspectOrder={(order) => setEscrowOrderId(order.id)}
          onAdminSignIn={handleAdminSignIn}
          isSignedIn={isAnySignedIn}
          currentUserEmail={authUser?.email || (piSession ? `@${piSession.username}` : null)}
          onBackToMarket={() => selectWorkspaceTab('trade', 'marketplace')}
        />
      )}

      {activeWorkspaceTab === 'accounts' && (
        <AccountsSection
          user={authUser}
          profile={userProfile}
          piSession={piSession}
          myPartner={myPartnerRecord}
          isAdmin={isAdmin}
          adminQueueCount={adminQueueCount}
          myListingsCount={myListings.length}
          ordersCount={mergedOrders.length}
          activeLotsCount={activeListings.length}
          partnersCount={activeProducers.length}
          piSandboxMode={piSandboxMode}
          piBrowserDetected={piBrowserDetected}
          piServerConfigured={piServerConfigured}
          piA2uWalletConfigured={piA2uWalletConfigured}
          piValidationKeyConfigured={piValidationKeyConfigured}
          piAppValidationConfigured={piAppValidationConfigured}
          piDataDirExplicit={piDataDirExplicit}
          supportEmail={supportEmail}
          onOpenAccountModal={(role) => {
            setModalInitialRole(role || activeRegistrationRole || 'farmer');
            setAccountModalOpen(true);
          }}
          onOpenMyListings={() => {
            setMarketplaceViewMode('my_listings');
            selectWorkspaceTab('trade', 'marketplace');
          }}
          onOpenOrders={() => selectWorkspaceTab('orders')}
          onOpenAdminQueue={() => selectWorkspaceTab('admin')}
          onOpenLegalPage={openLegalPage}
          onAdminSignIn={triggerAdminSignInFlow}
          onSignOut={handleSignOut}
          getAuthTokens={getUploadAuthTokens}
        />
      )}

      {activeWorkspaceTab === 'legal' && (
        <LegalCompliancePage
          activeTab={legalPageTab}
          supportEmail={supportEmail}
          defaultRequesterName={
            userProfile?.organization ||
            userProfile?.displayName ||
            (piSession ? `@${piSession.username}` : authUser?.displayName || '')
          }
          defaultRequesterEmail={authUser?.email || ''}
          defaultReferenceCode={piSession ? `@${piSession.username}` : ''}
          getAuthTokens={getUploadAuthTokens}
          onSelectTab={openLegalPage}
          onBackToMarket={() => selectWorkspaceTab('trade', 'marketplace')}
        />
      )}

      {/* Quiet Footer with Customer Support Email, Legal, Privacy & Safety Links */}
      <footer className="py-6 pb-24 md:pb-6 border-t border-[#E2E5DF] bg-[#F8F8F6]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-[#4A5A52]">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-4 gap-y-1.5">
            <span>Agric on Pi Wholesale Exchange · {piNetworkTitle}</span>
            <nav aria-label="Legal and support links" className="flex flex-wrap items-center justify-center gap-3">
              {LEGAL_PAGE_TABS.map((item) => (
                <a
                  key={item.id}
                  href={item.route}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      openLegalPage(item.id);
                    }
                  }}
                  className="hover:text-[#1B4332] hover:underline"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </div>
          <div className="flex flex-wrap items-center justify-center md:justify-end gap-x-4 gap-y-1.5">
            <div className="inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#1B4332]" />
              <select
                value={locale}
                onChange={(e) => setLocale(e.target.value as AppLocale)}
                aria-label={t('nav.language')}
                className="px-2 py-1 text-xs font-medium bg-white border border-[#D4D8D0] rounded-md text-[#18221D] focus:outline-none focus:border-[#1B4332]"
              >
                {SUPPORTED_LOCALES.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.nativeLabel}
                  </option>
                ))}
              </select>
            </div>
            <a
              href={`mailto:${supportEmail}`}
              className="inline-flex items-center gap-1.5 font-medium text-[#1B4332] hover:underline"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{t('footer.support', { email: supportEmail })}</span>
            </a>
            <button
              type="button"
              onClick={triggerAdminSignInFlow}
              className="inline-flex items-center gap-1 font-medium text-[#92400E] hover:text-[#18221D] hover:underline"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#B45309]" />
              <span>{isAdmin ? t('footer.adminQueue') : t('nav.adminSignIn')}</span>
            </button>
            <span className="font-mono tabular-nums">
              {t('footer.stats', {
                lots: activeListings.length,
                partners: activeProducers.length,
              })}
            </span>
          </div>
        </div>
      </footer>

      {/* Mobile-Only Fixed Bottom Tab Navigation Dock */}
      <nav
        aria-label="Mobile workspace tabs"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-[#E2E5DF] shadow-[0_-4px_16px_rgba(24,34,29,0.06)]"
      >
        <div className="max-w-[1200px] mx-auto h-full px-1.5 grid grid-cols-5 gap-1 items-center">
          {(
            [
              {
                id: 'trade' as const,
                shortLabel: t('nav.market'),
                Icon: Store,
              },
              {
                id: 'network' as const,
                shortLabel: t('nav.partners'),
                Icon: MessageSquare,
              },
              {
                id: 'orders' as const,
                shortLabel: t('nav.orders'),
                Icon: ClipboardList,
              },
              {
                id: 'news' as const,
                shortLabel: t('nav.alerts'),
                Icon: Newspaper,
              },
              {
                id: 'accounts' as const,
                shortLabel: t('nav.accounts'),
                Icon: UserIcon,
              },
            ] as const
          ).map(({ id, shortLabel, Icon }) => {
            const isActive = activeWorkspaceTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectWorkspaceTab(id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-2 rounded-lg text-[11px] transition-colors ${
                  isActive
                    ? 'bg-[#F0FDF4] text-[#1B4332] font-semibold'
                    : 'text-[#4A5A52] font-medium hover:bg-[#F8F8F6] hover:text-[#18221D]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[#1B4332]"
                  />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#1B4332]' : 'text-[#4A5A52]'
                  }`}
                />
                <span className="truncate max-w-full leading-none">{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Drawers */}
      <LotDetailDrawer
        listing={resolvedSelectedLot}
        canEdit={Boolean(
          resolvedSelectedLot &&
            effectiveUid &&
            resolvedSelectedLot.farmerId === effectiveUid &&
            myListings.some((l) => l.id === resolvedSelectedLot.id)
        )}
        onClose={() => setSelectedLot(null)}
        onAddToManifest={handleAddToManifest}
        onEditLot={(lot) => {
          setEditingListing(lot);
          setPublishModalOpen(true);
        }}
        onMessageFarmer={handleStartChatFromListing}
        onRequestRfq={(lot, qty) => {
          void handleStartRfqFromListing(lot, qty);
        }}
        onShareLot={handleShareLot}
        onReportLot={(lot) => {
          setSelectedLot(null);
          setReportTarget({
            type: 'listing',
            id: lot.id,
            label: `${lot.cropName} (${lot.farmName})`,
          });
        }}
      />

      <OrderManifestDrawer
        open={manifestOpen}
        onClose={() => setManifestOpen(false)}
        items={cart}
        distributors={distributors}
        partners={activeProducers}
        defaultRegion={userProfile?.region || ''}
        userProfile={userProfile}
        isSignedIn={isAnySignedIn}
        hasPiSession={Boolean(piSession?.uid)}
        piBrowserDetected={piBrowserDetected}
        piServerConfigured={piServerConfigured}
        piSandboxMode={piSandboxMode}
        onUpdateQuantity={handleUpdateManifestQty}
        onRemoveItem={handleRemoveManifestItem}
        onRequireSignIn={() => {
          setManifestOpen(false);
          setModalInitialRole('trader');
          setAccountModalOpen(true);
        }}
        onSubmitOrders={handleSubmitOrders}
      />

      <EscrowDetailModal
        order={activeEscrowOrder}
        currentUid={effectiveUid}
        piBrowserDetected={piBrowserDetected}
        piServerConfigured={piServerConfigured}
        piA2uWalletConfigured={piA2uWalletConfigured}
        piSandboxMode={piSandboxMode}
        hasLinkedPiSession={Boolean(piSession?.uid || userProfile?.piUid)}
        hasActivePiSession={Boolean(piSession?.uid)}
        existingReview={
          activeEscrowOrder
            ? mergedReviews.find((r) => r.orderId === activeEscrowOrder.id) || null
            : null
        }
        trackingEvents={activeOrderTrackingEvents}
        trackingLoading={trackingLoading}
        canLogTracking={canLogTrackingForActiveOrder}
        getAuthTokens={getUploadAuthTokens}
        onClose={() => setEscrowOrderId(null)}
        onPayWithPi={handlePayWithPi}
        onAttachFarmerPiUid={handleAttachFarmerPiUid}
        onOpenAccount={() => {
          setModalInitialRole(
            activeEscrowOrder && activeEscrowOrder.buyerId === effectiveUid ? 'trader' : 'farmer'
          );
          setAccountModalOpen(true);
        }}
        onMarkInTransit={handleMarkInTransit}
        onLogTrackingEvent={handleLogTrackingEvent}
        onConfirmDelivery={handleConfirmDelivery}
        onQueueOfflineManualDelivery={handleQueueOfflineManualDelivery}
        onOpenDispute={handleOpenDispute}
        onAddDisputeEvidence={handleAddDisputeEvidence}
        onEscalateDispute={handleEscalateDispute}
        onResolveRelease={handleResolveRelease}
        onRefundEscrow={handleRefundEscrow}
        onCancelOrder={handleCancelOrder}
        onEnforceOrderSla={handleEnforceOrderSla}
        onChatCounterparty={handleStartChatFromOrder}
        onRateDistributor={(order) => setReviewTargetOrder(order)}
        onOpenOrderQr={(order) => setQrOrderTarget(order)}
        onOpenExportDocs={(order) => {
          setExportDocsBatch(null);
          setExportDocsOrder(order);
        }}
      />

      <OrderQrModal
        order={qrOrderTarget}
        onClose={() => setQrOrderTarget(null)}
        onOpenScanner={() => setOrderScannerOpen(true)}
      />

      <ExportDocsModal
        order={exportDocsOrder}
        batch={exportDocsBatch}
        listing={
          exportDocsOrder
            ? activeListings.find((l) => l.id === exportDocsOrder.listingId) || null
            : null
        }
        listings={activeListings}
        allOrders={mergedOrders}
        trackingEvents={
          exportDocsOrder && trackedOrderId === exportDocsOrder.id ? activeOrderTrackingEvents : []
        }
        liveRates={livePiRates}
        ratesLoading={liveRatesLoading}
        onRefreshLiveRates={() => void refreshLivePiRates(true)}
        onClose={() => {
          setExportDocsOrder(null);
          setExportDocsBatch(null);
        }}
      />

      <QrScannerModal
        open={orderScannerOpen}
        onClose={() => setOrderScannerOpen(false)}
        scanMode="order"
        onOrderDetected={(parsed) => setScannedOrderQr(parsed)}
      />

      <DeliveryConfirmationModal
        scannedOrderQr={scannedOrderQr}
        orders={mergedOrders}
        getAuthTokens={getUploadAuthTokens}
        onClose={() => setScannedOrderQr(null)}
        onExecuteQrDeliveryConfirmation={handleExecuteOrderQrDeliveryConfirmation}
        onQueueOfflineDelivery={handleQueueOfflineQrDelivery}
        onOpenEscrow={(order) => setEscrowOrderId(order.id)}
      />

      <DistributorReviewModal
        order={reviewTargetOrder}
        onClose={() => setReviewTargetOrder(null)}
        onSubmitReview={handleSubmitDistributorReview}
      />

      <DistributorReviewsModal
        partner={viewReviewsPartner}
        reviews={
          viewReviewsPartner ? getDistributorReviewsForPartner(viewReviewsPartner, mergedReviews) : []
        }
        onClose={() => setViewReviewsPartner(null)}
      />

      <AccountModal
        open={accountModalOpen}
        initialRole={modalInitialRole}
        onClose={() => setAccountModalOpen(false)}
        user={authUser}
        profile={userProfile}
        piSession={piSession}
        partners={activeProducers}
        piSandboxMode={piSandboxMode}
        isAdmin={isAdmin}
        getAuthTokens={getUploadAuthTokens}
        onOpenLegalPage={openLegalPage}
        onPiSignIn={handlePiSignIn}
        onGoogleSignIn={handleGoogleSignIn}
        onAdminSignIn={handleAdminSignIn}
        onOpenAdminQueue={() => selectWorkspaceTab('admin')}
        onSignOut={handleSignOut}
        onSaveProfile={handleSaveProfile}
        onDeleteAccount={handleDeleteAccount}
        onRegisterPartnerDirectory={handleRegisterPartnerDirectory}
      />

      <PublishLotModal
        open={publishModalOpen}
        onClose={() => {
          setPublishModalOpen(false);
          setEditingListing(null);
        }}
        userProfile={userProfile}
        partners={activeProducers}
        myPartner={myPartnerRecord}
        piSandboxMode={piSandboxMode}
        defaultSection={marketplaceSectionFilter === 'all' ? 'foods' : marketplaceSectionFilter}
        editingListing={editingListing}
        getAuthTokens={getUploadAuthTokens}
        onPublish={handlePublishListing}
        onSaveEdit={handleSaveListingEdit}
      />

      <LegalComplianceModal
        openTab={legalModalTab}
        onSelectTab={setLegalModalTab}
        onOpenFullPage={openLegalPage}
        onClose={() => setLegalModalTab(null)}
      />

      <ReportTargetModal
        target={reportTarget}
        isSignedIn={isAnySignedIn}
        onClose={() => setReportTarget(null)}
        onRequireSignIn={() => setAccountModalOpen(true)}
        onSubmitReport={handleSubmitModerationReport}
      />
    </div>
  );
}
