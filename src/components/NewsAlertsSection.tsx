import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  BellRing,
  CheckCircle2,
  CloudRain,
  Droplets,
  LineChart as LineChartIcon,
  Mail,
  MessageSquare,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldAlert,
  Thermometer,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
  Wind,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { resolveReferencePoint } from '../lib/locators';
import {
  buildCropPriceTrend30Days,
  computeMarketPricingIntelligence,
  CropPriceTrendPoint,
  deriveAgriWeatherAdvisories,
  getTrendCropOptions,
  GLOBAL_WEATHER_HUBS,
  MarketPriceQuote,
  normalizeCropKey,
  resolveCropTrendForQuery,
  WeatherSnapshot,
} from '../lib/marketNews';
import { CropPriceSparkline } from './CropPriceSparkline';
import { sanitizeSafeUrl, sanitizeText } from '../lib/sanitize';
import {
  CropCategory,
  getMarketplaceSectionLabel,
  HarvestListing,
  LivePiFiatRates,
  NotificationDispatchLog,
  NotificationPreferences,
  PriceAlertRule,
  PushServerConfig,
  TradePriceRecord,
  UserProfile,
} from '../types';

type NewsSubTab = 'prices' | 'alerts' | 'weather';

interface NewsAlertsSectionProps {
  listings: HarvestListing[];
  settledTrades: TradePriceRecord[];
  liveRates: LivePiFiatRates | null;
  ratesLoading: boolean;
  onRefreshLiveRates: () => void;
  userProfile: UserProfile | null;
  isSignedIn: boolean;
  priceAlerts: PriceAlertRule[];
  selectedHubId: string;
  onSelectHubId: (hubId: string) => void;
  weather: WeatherSnapshot | null;
  weatherLoading: boolean;
  weatherError: string | null;
  onRefreshWeather: () => void;
  onInspectListing: (listing: HarvestListing) => void;
  onOpenAccount: () => void;
  onCreatePriceAlert: (input: {
    cropQuery: string;
    category: 'All' | CropCategory;
    condition: 'below' | 'above';
    targetPricePi: number;
    region: string;
    rainAlertEnabled: boolean;
  }) => Promise<void>;
  onTogglePriceAlert: (rule: PriceAlertRule) => Promise<void>;
  onDeletePriceAlert: (ruleId: string) => Promise<void>;
  pushConfig: PushServerConfig | null;
  pushSupported: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  browserPushSubscribed: boolean;
  serverPushCount: number;
  notificationPrefs: NotificationPreferences | null;
  notificationLogs: NotificationDispatchLog[];
  notificationsLoading: boolean;
  onEnableBrowserPush: () => Promise<void>;
  onDisableBrowserPush: () => Promise<void>;
  onSaveNotificationPrefs: (prefs: Partial<NotificationPreferences>) => Promise<void>;
  onSendTestNotification: () => Promise<void>;
  onRunBackgroundCheckNow: () => Promise<void>;
  onRefreshNotificationLogs: () => Promise<void>;
  onClearNotificationLogs: () => Promise<void>;
  onNavigateWorkspace?: (url: string) => void;
}

function formatDayLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

interface TrendTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: CropPriceTrendPoint;
  }>;
}

const CropTrendTooltip: React.FC<TrendTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const spreadPct = Number(
    (((point.avgPricePi - point.benchmarkPi) / Math.max(point.benchmarkPi, 0.01)) * 100).toFixed(1)
  );

  return (
    <div className="bg-white border border-[#E2E5DF] rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1">
      <div className="font-medium text-[#18221D]">{formatDayLabel(point.dateIso)}</div>
      <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="text-[#4A5A52]">
          {point.tradeCount > 0
            ? 'Settled VWAP:'
            : point.isCarryForward
            ? 'Carried Settled:'
            : 'Active Spot:'}
        </span>
        <span className="font-semibold text-[#1B4332]">{point.avgPricePi.toFixed(2)} π/kg</span>
      </div>
      {point.tradeCount > 0 && (
        <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px] text-[#18221D]">
          <span className="text-[#4A5A52]">Volume Settled:</span>
          <span>
            {point.tradeCount} trade{point.tradeCount === 1 ? '' : 's'} ·{' '}
            {point.settledVolumeKg.toLocaleString()} kg
          </span>
        </div>
      )}
      <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="text-[#4A5A52]">Benchmark:</span>
        <span className="text-[#B45309]">{point.benchmarkPi.toFixed(2)} π/kg</span>
      </div>
      <div className="flex items-center justify-between gap-4 font-mono tabular-nums pt-1 border-t border-[#ECEEE8]">
        <span className="text-[#4A5A52]">Spread:</span>
        <span className={spreadPct >= 0 ? 'text-[#1B4332] font-medium' : 'text-[#B45309] font-medium'}>
          {spreadPct > 0 ? `+${spreadPct}%` : `${spreadPct}%`}
        </span>
      </div>
    </div>
  );
};

export const NewsAlertsSection: React.FC<NewsAlertsSectionProps> = ({
  listings,
  settledTrades,
  liveRates,
  ratesLoading,
  onRefreshLiveRates,
  userProfile,
  isSignedIn,
  priceAlerts,
  selectedHubId,
  onSelectHubId,
  weather,
  weatherLoading,
  weatherError,
  onRefreshWeather,
  onInspectListing,
  onOpenAccount,
  onCreatePriceAlert,
  onTogglePriceAlert,
  onDeletePriceAlert,
  pushConfig,
  pushSupported,
  pushPermission,
  browserPushSubscribed,
  serverPushCount,
  notificationPrefs,
  notificationLogs,
  notificationsLoading,
  onEnableBrowserPush,
  onDisableBrowserPush,
  onSaveNotificationPrefs,
  onSendTestNotification,
  onRunBackgroundCheckNow,
  onRefreshNotificationLogs,
  onClearNotificationLogs,
  onNavigateWorkspace,
}) => {
  const [subTab, setSubTab] = useState<NewsSubTab>('prices');
  const [selectedCropKey, setSelectedCropKey] = useState<string>('');
  const [showSettledHistory, setShowSettledHistory] = useState<boolean>(false);
  const [showAllSettledCrops, setShowAllSettledCrops] = useState<boolean>(true);

  // Watchlist rule builder state
  const [cropQuery, setCropQuery] = useState('Maize');
  const [category, setCategory] = useState<'All' | CropCategory>('All');
  const [condition, setCondition] = useState<'below' | 'above'>('below');
  const [targetPricePi, setTargetPricePi] = useState('0.45');
  const [ruleRegion, setRuleRegion] = useState('All Regions');
  const [rainAlertEnabled, setRainAlertEnabled] = useState(true);
  const [savingRule, setSavingRule] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);

  // Background push & channel preferences state
  const [emailEnabledDraft, setEmailEnabledDraft] = useState(false);
  const [emailDraft, setEmailDraft] = useState('');
  const [smsEnabledDraft, setSmsEnabledDraft] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [corridorHubDraft, setCorridorHubDraft] = useState(selectedHubId || GLOBAL_WEATHER_HUBS[0].id);
  const [orderLifecycleDraft, setOrderLifecycleDraft] = useState(true);
  const [rfqChatDraft, setRfqChatDraft] = useState(true);
  const [coldChainDisputeDraft, setColdChainDisputeDraft] = useState(true);
  const [pushBusy, setPushBusy] = useState(false);
  const [channelBusy, setChannelBusy] = useState(false);
  const [checkBusy, setCheckBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [deliveryFeedback, setDeliveryFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  React.useEffect(() => {
    if (!notificationPrefs) return;
    setEmailEnabledDraft(Boolean(notificationPrefs.emailEnabled));
    setEmailDraft(notificationPrefs.email || '');
    setSmsEnabledDraft(Boolean(notificationPrefs.smsEnabled));
    setPhoneDraft(notificationPrefs.phone || '');
    setCorridorHubDraft(
      notificationPrefs.corridorHubId ||
        (selectedHubId !== 'my-location' ? selectedHubId : GLOBAL_WEATHER_HUBS[0].id)
    );
    setOrderLifecycleDraft(notificationPrefs.orderLifecycleEnabled !== false);
    setRfqChatDraft(notificationPrefs.rfqChatEnabled !== false);
    setColdChainDisputeDraft(notificationPrefs.coldChainDisputeEnabled !== false);
  }, [notificationPrefs, selectedHubId]);

  const userProfileCoords = useMemo(() => {
    if (
      typeof userProfile?.latitude === 'number' &&
      typeof userProfile?.longitude === 'number' &&
      Number.isFinite(userProfile.latitude) &&
      Number.isFinite(userProfile.longitude)
    ) {
      return { latitude: userProfile.latitude, longitude: userProfile.longitude };
    }
    if (userProfile?.ghanaPostGps) {
      return resolveReferencePoint(userProfile.ghanaPostGps);
    }
    return null;
  }, [userProfile]);

  const activeHubLabel = useMemo(() => {
    if (selectedHubId === 'my-location' && userProfile) {
      return `${userProfile.region}${userProfile.ghanaPostGps ? ` (${userProfile.ghanaPostGps})` : ''}`;
    }
    const found = GLOBAL_WEATHER_HUBS.find((h) => h.id === selectedHubId) || GLOBAL_WEATHER_HUBS[0];
    return found.label;
  }, [selectedHubId, userProfile]);

  const activeHubFocus = useMemo(() => {
    if (selectedHubId === 'my-location') {
      return 'Forecast tuned to your registered farm or buyer locator coordinates.';
    }
    const found = GLOBAL_WEATHER_HUBS.find((h) => h.id === selectedHubId) || GLOBAL_WEATHER_HUBS[0];
    return found.corridorFocus;
  }, [selectedHubId]);

  const watchlistRegions = useMemo(() => {
    const regionSet = new Set<string>();
    for (const hub of GLOBAL_WEATHER_HUBS) {
      regionSet.add(hub.region);
    }
    for (const lot of listings) {
      if (lot.region?.trim()) {
        regionSet.add(lot.region.trim());
      }
    }
    return Array.from(regionSet).sort((a, b) => a.localeCompare(b));
  }, [listings]);

  const pricingIntel = useMemo(
    () => computeMarketPricingIntelligence(listings, priceAlerts, weather, activeHubLabel),
    [listings, priceAlerts, weather, activeHubLabel]
  );

  const trendCropOptions = useMemo(
    () => getTrendCropOptions(listings, settledTrades),
    [listings, settledTrades]
  );

  const activeTrendOption = useMemo(() => {
    if (trendCropOptions.length === 0) return null;
    return (
      trendCropOptions.find((opt) => opt.cropKey === selectedCropKey) || trendCropOptions[0]
    );
  }, [trendCropOptions, selectedCropKey]);

  const cropPriceTrend = useMemo(() => {
    if (!activeTrendOption) return null;
    return buildCropPriceTrend30Days(activeTrendOption, settledTrades);
  }, [activeTrendOption, settledTrades]);

  const visibleSettledTrades = useMemo(() => {
    const sorted = [...settledTrades].sort((a, b) => b.settledAtMs - a.settledAtMs);
    if (showAllSettledCrops || !activeTrendOption) {
      return sorted.slice(0, 8);
    }
    return sorted
      .filter(
        (t) =>
          normalizeCropKey(t.cropKey || t.cropName) === activeTrendOption.cropKey
      )
      .slice(0, 8);
  }, [settledTrades, showAllSettledCrops, activeTrendOption]);

  const weatherAdvisories = useMemo(() => {
    if (!weather) return [];
    return deriveAgriWeatherAdvisories(weather, activeHubLabel);
  }, [weather, activeHubLabel]);

  const triggeredWatchlistCount = useMemo(
    () => pricingIntel.watchlistResults.filter((w) => w.isTriggered).length,
    [pricingIntel.watchlistResults]
  );

  const builderSparkline = useMemo(
    () => resolveCropTrendForQuery(listings, cropQuery, category, ruleRegion, settledTrades),
    [listings, cropQuery, category, ruleRegion, settledTrades]
  );

  const focusChartForCrop = (cropKey: string) => {
    setSelectedCropKey(cropKey);
    document.getElementById('news')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const prefillWatchlistFromQuote = (quote: MarketPriceQuote) => {
    const firstWord = quote.listing.cropName.split('(')[0].trim();
    setCropQuery(firstWord.slice(0, 60));
    setCategory(quote.listing.category);
    setCondition('below');
    setTargetPricePi(Math.max(0.05, Number((quote.listing.pricePerKgPi * 0.95).toFixed(2))).toString());
    setRuleRegion(quote.listing.region);
    setSubTab('alerts');
    window.setTimeout(() => {
      document.getElementById('watchlist-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const prefillSellTargetFromTrend = () => {
    if (!cropPriceTrend) return;
    const shortCrop = cropPriceTrend.cropName.split('(')[0].trim();
    setCropQuery(shortCrop.slice(0, 60));
    setCategory(cropPriceTrend.category);
    setCondition('above');
    setTargetPricePi(
      Math.max(cropPriceTrend.thirtyDayMaxPi, cropPriceTrend.benchmarkPi).toFixed(2)
    );
    setRuleRegion('All Regions');
    setSubTab('alerts');
    window.setTimeout(() => {
      document.getElementById('watchlist-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleRuleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRuleError(null);
    const cleanedCrop = sanitizeText(cropQuery, 80);
    const cleanedRegion = sanitizeText(ruleRegion, 80) || 'All Regions';
    const numericTarget = Number(targetPricePi);

    if (cleanedCrop.length < 2 || cleanedCrop.length > 80) {
      setRuleError('Enter a crop keyword between 2 and 80 characters.');
      return;
    }
    if (!Number.isFinite(numericTarget) || numericTarget <= 0 || numericTarget > 100000) {
      setRuleError('Target price must be a positive number in Pi.');
      return;
    }

    setSavingRule(true);
    try {
      await onCreatePriceAlert({
        cropQuery: cleanedCrop,
        category,
        condition,
        targetPricePi: Number(numericTarget.toFixed(2)),
        region: cleanedRegion,
        rainAlertEnabled,
      });
    } catch (err) {
      setRuleError(err instanceof Error ? err.message : 'Unable to save alert rule.');
    } finally {
      setSavingRule(false);
    }
  };

  const showPricing = subTab === 'prices';
  const showWatchlist = subTab === 'alerts';
  const showWeather = subTab === 'weather';

  return (
    <section id="news" className="py-8 md:py-10 bg-[#F8F8F6]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-6">
        {/* Header & Focused View Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#4A5A52] mb-1">
              Spot Prices · 30-Day History · Offline Push &amp; Weather
            </p>
            <h2 className="text-2xl font-bold text-[#18221D]">
              Market Intelligence &amp; Alerts
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#ECEEE8] rounded-lg">
              {(
                [
                  { id: 'prices', label: 'Prices & Trends' },
                  { id: 'alerts', label: `Watchlist & Push (${priceAlerts.length})` },
                  { id: 'weather', label: 'Corridor Weather' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    subTab === tab.id
                      ? 'bg-white text-[#18221D] shadow-sm'
                      : 'text-[#4A5A52] hover:text-[#18221D]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {subTab === 'weather' && (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="weather-hub-select" className="sr-only">
                  Select agricultural weather corridor
                </label>
                <select
                  id="weather-hub-select"
                  value={selectedHubId}
                  onChange={(e) => onSelectHubId(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] rounded-lg text-[#18221D] focus:outline-none focus:border-[#1B4332]"
                >
                  {userProfileCoords && userProfile && (
                    <option value="my-location">
                      My Location ({userProfile.ghanaPostGps || userProfile.region})
                    </option>
                  )}
                  {GLOBAL_WEATHER_HUBS.map((hub) => (
                    <option key={hub.id} value={hub.id}>
                      {hub.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={onRefreshWeather}
                  disabled={weatherLoading}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
                  <span>{weatherLoading ? 'Refreshing...' : 'Refresh'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 4-Column Summary Strip (Shown on Prices Overview with direct jumps) */}
        {showPricing && (
          <div className="bg-white border border-[#E2E5DF] rounded-2xl overflow-hidden">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 lg:divide-x lg:divide-[#E2E5DF] p-5">
              <div className="lg:pr-5">
                <div className="text-xs text-[#4A5A52]">Live Pi Exchange Spot</div>
                <div className="font-mono text-lg font-semibold text-[#18221D] tabular-nums mt-1">
                  {liveRates
                    ? `$${liveRates.usdPerPi.toFixed(liveRates.usdPerPi < 10 ? 3 : 2)} · €${liveRates.eurPerPi.toFixed(
                        liveRates.eurPerPi < 10 ? 3 : 2
                      )}`
                    : ratesLoading
                    ? 'Loading...'
                    : 'Unavailable'}
                </div>
                <div className="flex items-center gap-2 text-xs text-[#6B7280] mt-0.5">
                  <span className="truncate">
                    {liveRates
                      ? `${liveRates.isLive ? 'Live' : 'Cached'} · ${liveRates.sourceLabel}`
                      : 'CoinGecko / OKX spot feed'}
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshLiveRates}
                    disabled={ratesLoading}
                    className="text-[#1B4332] font-medium hover:underline whitespace-nowrap shrink-0"
                  >
                    {ratesLoading ? 'Syncing' : 'Refresh'}
                  </button>
                </div>
              </div>

              <div className="lg:px-5">
                <div className="text-xs text-[#4A5A52]">Recorded Settled Trades</div>
                <div className="font-mono text-xl font-semibold text-[#18221D] tabular-nums mt-1">
                  {settledTrades.length} Settled
                </div>
                <div className="text-xs text-[#6B7280] mt-0.5 font-mono tabular-nums">
                  {settledTrades
                    .reduce((sum, t) => sum + t.quantityKg, 0)
                    .toLocaleString()}{' '}
                  kg verified volume
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSubTab('weather')}
                className="lg:px-5 text-left group"
              >
                <div className="text-xs text-[#4A5A52] group-hover:text-[#1B4332] transition-colors">
                  Corridor Weather &rarr;
                </div>
                <div className="font-mono text-xl font-semibold text-[#18221D] tabular-nums mt-1">
                  {weather ? `${weather.current.tempC.toFixed(1)}°C` : weatherLoading ? 'Loading...' : 'View'}
                </div>
                <div className="text-xs text-[#6B7280] mt-0.5 truncate">
                  {weather ? `${weather.current.conditionText} · ${weather.current.humidityPct}% RH` : activeHubLabel}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('alerts')}
                className="lg:pl-5 text-left group"
              >
                <div className="text-xs text-[#4A5A52] group-hover:text-[#1B4332] transition-colors">
                  Watchlist &amp; Push Alerts &rarr;
                </div>
                <div className="font-mono text-xl font-semibold text-[#1B4332] tabular-nums mt-1">
                  {triggeredWatchlistCount} Matched
                </div>
                <div className="text-xs text-[#6B7280] mt-0.5">
                  {isSignedIn ? `${priceAlerts.length} active watchlist rules` : 'Sign in to configure'}
                </div>
              </button>
            </div>
          </div>
        )}

        {/* MARKET PRICING ALERTS & 30-DAY PRICE TREND */}
        {showPricing && (
          <div className="space-y-6">
            {/* 30-Day Crop Average Price Trend (Recharts) */}
            <div className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#4A5A52]">
                    <LineChartIcon className="w-3.5 h-3.5 text-[#1B4332]" />
                    <span>30-Day Market Price Trend</span>
                  </div>
                  <h3 className="text-lg font-semibold text-[#18221D] mt-0.5">
                    {cropPriceTrend ? cropPriceTrend.cropName : 'Crop Price Trajectory'}
                  </h3>
                  <p className="text-xs text-[#4A5A52]">
                    {cropPriceTrend && cropPriceTrend.historySource === 'settled_trades'
                      ? `Derived from ${cropPriceTrend.totalSettledTrades} settled wholesale deliver${
                          cropPriceTrend.totalSettledTrades === 1 ? 'y' : 'ies'
                        } (${cropPriceTrend.totalSettledKg.toLocaleString()} kg across ${
                          cropPriceTrend.settledDaysCount
                        } active day${cropPriceTrend.settledDaysCount === 1 ? '' : 's'}) vs. regional benchmark.`
                      : 'No completed deliveries recorded for this commodity yet — displaying current active listing spot parity against benchmark.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="trend-crop-select" className="sr-only">
                    Select crop for 30-day price trend
                  </label>
                  <select
                    id="trend-crop-select"
                    value={activeTrendOption?.cropKey || ''}
                    onChange={(e) => setSelectedCropKey(e.target.value)}
                    disabled={trendCropOptions.length === 0}
                    className="px-3 py-2 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg text-[#18221D] focus:outline-none focus:border-[#1B4332] max-w-[290px] truncate"
                  >
                    {trendCropOptions.map((opt) => (
                      <option key={opt.cropKey} value={opt.cropKey}>
                        {opt.cropName} ({opt.currentAvgPi.toFixed(2)} π/kg
                        {opt.settledTradeCount > 0 ? ` · ${opt.settledTradeCount} settled` : ''})
                      </option>
                    ))}
                  </select>

                  {cropPriceTrend && (
                    <button
                      type="button"
                      onClick={prefillSellTargetFromTrend}
                      className="px-3 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors whitespace-nowrap shrink-0"
                    >
                      Set Sell Target
                    </button>
                  )}
                </div>
              </div>

              {cropPriceTrend ? (
                <>
                  {/* Clean hairline-separated summary metrics */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-y border-[#E2E5DF]">
                    <div>
                      <div className="text-xs text-[#4A5A52]">Live Spot Average</div>
                      <div className="font-mono text-lg font-semibold text-[#18221D] tabular-nums mt-0.5">
                        {cropPriceTrend.currentAvgPi.toFixed(2)} π/kg
                      </div>
                      <div className="text-xs text-[#6B7280] font-mono tabular-nums">
                        Benchmark {cropPriceTrend.benchmarkPi.toFixed(2)} π/kg
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-[#4A5A52]">
                        {cropPriceTrend.historySource === 'settled_trades'
                          ? '30-Day Settled Range'
                          : 'Active Spot Baseline'}
                      </div>
                      <div className="font-mono text-lg font-semibold text-[#18221D] tabular-nums mt-0.5">
                        {cropPriceTrend.thirtyDayMinPi.toFixed(2)} – {cropPriceTrend.thirtyDayMaxPi.toFixed(2)} π
                      </div>
                      <div className="text-xs text-[#6B7280] font-mono tabular-nums">
                        {cropPriceTrend.historySource === 'settled_trades'
                          ? `VWAP avg ${cropPriceTrend.thirtyDayAvgPi.toFixed(2)} π/kg · ${cropPriceTrend.totalSettledTrades} trades`
                          : '0 settled trades yet'}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-[#4A5A52]">30-Day / 7-Day Change</div>
                      <div
                        className={`font-mono text-lg font-semibold tabular-nums mt-0.5 inline-flex items-center gap-1 ${
                          cropPriceTrend.change30dPct >= 0 ? 'text-[#1B4332]' : 'text-[#B45309]'
                        }`}
                      >
                        {cropPriceTrend.change30dPct >= 0 ? (
                          <TrendingUp className="w-4 h-4" />
                        ) : (
                          <TrendingDown className="w-4 h-4" />
                        )}
                        <span>
                          {cropPriceTrend.change30dPct > 0
                            ? `+${cropPriceTrend.change30dPct}%`
                            : `${cropPriceTrend.change30dPct}%`}
                        </span>
                      </div>
                      <div className="text-xs text-[#6B7280] font-mono tabular-nums">
                        7d:{' '}
                        {cropPriceTrend.change7dPct > 0
                          ? `+${cropPriceTrend.change7dPct}%`
                          : `${cropPriceTrend.change7dPct}%`}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-[#4A5A52]">Farmer Sales Timing</div>
                      <div
                        className={`text-sm font-semibold mt-1 ${
                          cropPriceTrend.timingSignal === 'Peak Sell Window'
                            ? 'text-[#1B4332]'
                            : cropPriceTrend.timingSignal === 'Hold for Recovery'
                            ? 'text-[#B45309]'
                            : 'text-[#18221D]'
                        }`}
                      >
                        {cropPriceTrend.timingSignal}
                      </div>
                      <div className="text-xs text-[#4A5A52] leading-snug mt-0.5">
                        {cropPriceTrend.timingGuidance}
                      </div>
                    </div>
                  </div>

                  {/* Recharts 30-Day LineChart */}
                  <div className="w-full h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={cropPriceTrend.points}
                        margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#ECEEE8" vertical={false} />
                        <XAxis
                          dataKey="shortDate"
                          interval={4}
                          tick={{ fill: '#4A5A52', fontSize: 11 }}
                          tickLine={false}
                          axisLine={{ stroke: '#E2E5DF' }}
                        />
                        <YAxis
                          domain={['auto', 'auto']}
                          width={64}
                          tick={{ fill: '#4A5A52', fontSize: 11 }}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(value: number) => `${Number(value).toFixed(2)} π`}
                        />
                        <Tooltip content={<CropTrendTooltip />} />
                        <Legend
                          verticalAlign="top"
                          align="right"
                          wrapperStyle={{ fontSize: '12px', paddingBottom: '8px' }}
                        />
                        <Line
                          type="monotone"
                          dataKey="avgPricePi"
                          name={
                            cropPriceTrend.historySource === 'settled_trades'
                              ? 'Settled Trade Price (π/kg)'
                              : 'Active Listing Spot (π/kg)'
                          }
                          stroke="#1B4332"
                          strokeWidth={2.5}
                          dot={(dotProps) => {
                            const { cx, cy, payload, index } = dotProps as {
                              cx?: number;
                              cy?: number;
                              payload?: CropPriceTrendPoint;
                              index?: number;
                            };
                            if (
                              payload &&
                              payload.tradeCount > 0 &&
                              typeof cx === 'number' &&
                              typeof cy === 'number'
                            ) {
                              return (
                                <circle
                                  key={`settled-dot-${payload.dateIso}-${index}`}
                                  cx={cx}
                                  cy={cy}
                                  r={4.5}
                                  fill="#1B4332"
                                  stroke="#FFFFFF"
                                  strokeWidth={1.75}
                                />
                              );
                            }
                            return <g key={`empty-dot-${index}`} />;
                          }}
                          activeDot={{
                            r: 5,
                            fill: '#1B4332',
                            stroke: '#FFFFFF',
                            strokeWidth: 2,
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="benchmarkPi"
                          name="Regional Benchmark (π/kg)"
                          stroke="#B45309"
                          strokeWidth={1.75}
                          strokeDasharray="4 4"
                          dot={false}
                          activeDot={{ r: 4, fill: '#B45309' }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </>
              ) : (
                <div className="p-8 bg-[#F8F8F6] rounded-xl text-center text-xs text-[#4A5A52]">
                  No active crop listings or settled trades available yet to plot a 30-day price trend.
                </div>
              )}

              {/* Collapsible Verified Settled Trade Ledger */}
              <div className="pt-4 border-t border-[#E2E5DF] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSettledHistory((prev) => !prev)}
                    aria-expanded={showSettledHistory}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-[#18221D] hover:text-[#1B4332] transition-colors"
                  >
                    <span>
                      Recent Settled Trade History ({visibleSettledTrades.length})
                    </span>
                    <span className="text-[#1B4332] font-medium">
                      {showSettledHistory ? 'Hide' : 'Show'}
                    </span>
                  </button>
                  {showSettledHistory && activeTrendOption && settledTrades.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllSettledCrops((prev) => !prev)}
                      className="text-xs font-medium text-[#1B4332] hover:underline whitespace-nowrap"
                    >
                      {showAllSettledCrops
                        ? `Filter to ${activeTrendOption.cropName}`
                        : 'Show All Commodities'}
                    </button>
                  )}
                </div>

                {showSettledHistory && (
                  visibleSettledTrades.length === 0 ? (
                    <div className="p-4 bg-[#F8F8F6] rounded-xl text-xs text-[#4A5A52]">
                      No completed wholesale deliveries recorded yet
                      {!showAllSettledCrops && activeTrendOption
                        ? ` for ${activeTrendOption.cropName}`
                        : ''}
                      . When buyers or distributors confirm delivery, settled prices populate this feed automatically.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-[#E2E5DF] rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#F8F8F6] border-b border-[#E2E5DF] text-[11px] text-[#4A5A52] uppercase tracking-wider">
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Commodity</th>
                            <th className="py-2.5 px-3">Corridor</th>
                            <th className="py-2.5 px-3 text-right">Volume</th>
                            <th className="py-2.5 px-3 text-right">Settled Price</th>
                            <th className="py-2.5 px-3 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECEEE8]">
                          {visibleSettledTrades.map((trade) => (
                            <tr key={trade.id} className="hover:bg-[#F8F8F6]/60">
                              <td className="py-2.5 px-3 font-mono tabular-nums text-[#4A5A52] whitespace-nowrap">
                                {formatDayLabel(trade.dateIso)}
                              </td>
                              <td className="py-2.5 px-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedCropKey(normalizeCropKey(trade.cropKey || trade.cropName))
                                  }
                                  className="font-medium text-[#18221D] hover:text-[#1B4332] hover:underline text-left"
                                >
                                  {trade.cropName}
                                </button>
                                <div className="text-[11px] font-mono text-[#6B7280]">
                                  {trade.orderNumber}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-[#4A5A52]">{trade.region}</td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#18221D] whitespace-nowrap">
                                {trade.quantityKg.toLocaleString()} kg
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-[#1B4332] whitespace-nowrap">
                                {trade.unitPricePi.toFixed(2)} π/kg
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#4A5A52] whitespace-nowrap">
                                {trade.totalPi.toFixed(2)} π
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-[#18221D]">
                  Live Market Pricing Alerts
                </h3>
                <p className="text-xs text-[#4A5A52]">
                  Computed from verified farm-gate harvest lots against regional wholesale benchmarks in Pi (π/kg).
                </p>
              </div>
            </div>

            <div className="bg-white border border-[#E2E5DF] rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E5DF] bg-[#F8F8F6] text-[11px] font-semibold text-[#4A5A52] uppercase tracking-wider">
                      <th className="py-3 px-4">Commodity &amp; Corridor</th>
                      <th className="py-3 px-4">Farm-Gate Spot</th>
                      <th className="py-3 px-4">Regional Benchmark</th>
                      <th className="py-3 px-4">Spread</th>
                      <th className="py-3 px-4">Alert Signal</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E5DF] text-sm">
                    {pricingIntel.quotes.map((quote) => {
                      const isDiscount = quote.variancePct < 0;
                      const rowCropKey = normalizeCropKey(quote.listing.cropName);
                      const isChartFocused = activeTrendOption?.cropKey === rowCropKey;
                      const signalAccent =
                        quote.signalType === 'Watchlist Match'
                          ? 'text-[#1B4332] font-semibold'
                          : quote.signalType === 'Buyer Opportunity'
                          ? 'text-[#1B4332] font-semibold'
                          : quote.signalType === 'Low Supply Alert'
                          ? 'text-[#B45309] font-semibold'
                          : 'text-[#18221D] font-medium';

                      return (
                        <tr key={quote.listing.id} className="hover:bg-[#F8F8F6]/70">
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => setSelectedCropKey(rowCropKey)}
                              className="text-left font-medium text-[#18221D] hover:text-[#1B4332] hover:underline"
                            >
                              {quote.listing.cropName}
                            </button>
                            <div className="text-xs text-[#4A5A52]">
                              {getMarketplaceSectionLabel(quote.listing.category)} · {quote.listing.farmName} · {quote.listing.region}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono font-semibold text-[#B45309] tabular-nums whitespace-nowrap">
                            {quote.listing.pricePerKgPi.toFixed(2)} π/kg
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[#4A5A52] tabular-nums whitespace-nowrap">
                            {quote.benchmarkPiPerKg.toFixed(2)} π/kg
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-medium ${
                                isDiscount ? 'text-[#1B4332]' : 'text-[#B45309]'
                              }`}
                            >
                              {isDiscount ? (
                                <TrendingDown className="w-3.5 h-3.5" />
                              ) : (
                                <TrendingUp className="w-3.5 h-3.5" />
                              )}
                              {quote.variancePct > 0 ? `+${quote.variancePct}%` : `${quote.variancePct}%`}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 max-w-xs">
                            <div className={`text-xs ${signalAccent}`}>{quote.signalType}</div>
                            <div className="text-xs text-[#4A5A52] leading-snug mt-0.5">
                              {quote.signalSummary}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedCropKey(rowCropKey)}
                                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                                  isChartFocused
                                    ? 'bg-[#ECEEE8] border-[#1B4332] text-[#1B4332]'
                                    : 'bg-[#F8F8F6] border-[#D4D8D0] text-[#18221D] hover:border-[#1B4332]'
                                }`}
                              >
                                {isChartFocused ? 'Charted' : '30d Trend'}
                              </button>
                              <button
                                type="button"
                                onClick={() => prefillWatchlistFromQuote(quote)}
                                className="px-2.5 py-1.5 text-xs font-medium text-[#18221D] bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg hover:border-[#1B4332] transition-colors"
                              >
                                Watch Price
                              </button>
                              <button
                                type="button"
                                onClick={() => onInspectListing(quote.listing)}
                                className="px-2.5 py-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors"
                              >
                                Inspect Lot
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* REGIONAL WEATHER FORECAST & ADVISORIES */}
        {showWeather && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-[#18221D]">
                  Agricultural Weather Forecast · {activeHubLabel}
                </h3>
                <p className="text-xs text-[#4A5A52]">
                  5-day field moisture, temperature, and road-freight outlook for harvest scheduling.
                </p>
              </div>
              {weather && (
                <div className="text-xs font-mono text-[#6B7280]">
                  Feed: {weather.source === 'google_weather' ? 'Google Weather API' : 'Open-Meteo Live'}
                </div>
              )}
            </div>

            {weatherError && (
              <div className="p-4 bg-white border border-amber-300 rounded-xl text-xs text-amber-900 flex items-center justify-between gap-4">
                <span>Weather feed note: {weatherError}</span>
                <button
                  type="button"
                  onClick={onRefreshWeather}
                  className="underline font-medium shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {weather && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Current Metrics & Advisories */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="bg-white border border-[#E2E5DF] rounded-2xl p-5 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="text-xs text-[#4A5A52]">Current Corridor Conditions</div>
                        <div className="font-mono text-3xl font-bold text-[#18221D] tabular-nums mt-1">
                          {weather.current.tempC.toFixed(1)}°C
                        </div>
                        <div className="text-sm font-medium text-[#1B4332] mt-0.5">
                          {weather.current.conditionText}
                        </div>
                      </div>
                      <div className="text-right text-xs text-[#4A5A52] font-mono tabular-nums space-y-1">
                        <div className="flex items-center justify-end gap-1.5">
                          <Thermometer className="w-3.5 h-3.5 text-[#B45309]" />
                          <span>Feels {weather.current.feelsLikeC.toFixed(1)}°C</span>
                        </div>
                        <div className="flex items-center justify-end gap-1.5">
                          <Droplets className="w-3.5 h-3.5 text-[#1B4332]" />
                          <span>{weather.current.humidityPct}% RH</span>
                        </div>
                        <div className="flex items-center justify-end gap-1.5">
                          <Wind className="w-3.5 h-3.5 text-[#4A5A52]" />
                          <span>{Math.round(weather.current.windKmh)} km/h</span>
                        </div>
                      </div>
                    </div>

                    {/* Official Weather Alerts (if returned by Google Public Alerts) */}
                    {weather.publicAlerts.length > 0 && (
                      <div className="pt-3 border-t border-[#E2E5DF] space-y-2.5">
                        {weather.publicAlerts.map((alert) => {
                          const safeSourceUrl = sanitizeSafeUrl(alert.dataSourceUri);
                          return (
                            <div
                              key={alert.alertId || alert.title}
                              className="p-3 bg-amber-50 rounded-xl space-y-1"
                            >
                              <div className="text-xs font-semibold text-amber-950">
                                {alert.title} ({alert.severity})
                              </div>
                              {alert.areaName && (
                                <div className="text-[11px] text-amber-900">{alert.areaName}</div>
                              )}
                              {alert.description && (
                                <p className="text-xs text-amber-900 leading-relaxed">
                                  {alert.description}
                                </p>
                              )}
                              {alert.dataSourceName && (
                                <p className="text-[11px] text-amber-950 pt-1">
                                  Source:{' '}
                                  {safeSourceUrl ? (
                                    <a
                                      href={safeSourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="underline font-medium"
                                    >
                                      {alert.dataSourceName}
                                    </a>
                                  ) : (
                                    alert.dataSourceName
                                  )}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Automated Agri-Logistics Advisories */}
                    <div className="pt-3 border-t border-[#E2E5DF] space-y-2.5">
                      {weatherAdvisories.map((adv) => (
                        <div
                          key={adv.id}
                          className={`p-3 rounded-xl text-xs space-y-1 ${
                            adv.severity === 'high'
                              ? 'bg-amber-50 text-amber-950'
                              : 'bg-[#F8F8F6] text-[#18221D]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold">
                            <span>{adv.category}</span>
                            <span className="font-mono text-[11px] tabular-nums text-[#4A5A52]">
                              {adv.metricLabel}
                            </span>
                          </div>
                          <div className="font-medium">{adv.title}</div>
                          <p className="text-[#4A5A52] leading-relaxed">{adv.guidance}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 5-Day Daily Forecast Table */}
                <div className="lg:col-span-7 bg-white border border-[#E2E5DF] rounded-2xl overflow-hidden flex flex-col">
                  <div className="px-5 py-4 border-b border-[#E2E5DF] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#18221D]">
                      5-Day Harvest &amp; Logistics Forecast
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#4A5A52]">
                      <CloudRain className="w-3.5 h-3.5 text-[#1B4332]" />
                      <span>Daily precipitation &amp; thermal window</span>
                    </span>
                  </div>

                  <div className="divide-y divide-[#E2E5DF] flex-1">
                    {weather.daily.map((day) => (
                      <div
                        key={day.date}
                        className="px-5 py-3.5 grid grid-cols-12 items-center gap-3 text-xs"
                      >
                        <div className="col-span-4 sm:col-span-3 font-medium text-[#18221D]">
                          {formatDayLabel(day.date)}
                        </div>
                        <div className="col-span-4 sm:col-span-4 text-[#4A5A52]">
                          {day.conditionText}
                        </div>
                        <div className="col-span-4 sm:col-span-2 font-mono text-right sm:text-left tabular-nums text-[#18221D]">
                          {Math.round(day.tempMaxC)}° / {Math.round(day.tempMinC)}°C
                        </div>
                        <div className="col-span-12 sm:col-span-3 font-mono tabular-nums text-[#4A5A52] sm:text-right">
                          {day.precipMm.toFixed(1)} mm ({day.precipProbPct}%) · {Math.round(day.windMaxKmh)} km/h
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MY WATCHLIST & CUSTOM ALERTS (FIRESTORE) */}
        {showWatchlist && (
          <div id="watchlist-panel" className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
            {/* Create Alert Form */}
            <div className="lg:col-span-5 bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-[#18221D]">
                    Create Market &amp; Weather Alert
                  </h3>
                  <p className="text-xs text-[#4A5A52] mt-0.5">
                    Get notified when wholesale lots cross your Pi price target or rain risk rises.
                  </p>
                </div>
                <Bell className="w-4 h-4 text-[#1B4332] shrink-0" />
              </div>

              {!isSignedIn ? (
                <div className="p-4 bg-[#F8F8F6] rounded-xl space-y-3">
                  <p className="text-xs text-[#4A5A52] leading-relaxed">
                    Sign in to save personal commodity price alerts and corridor rain notifications to your account.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenAccount}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors"
                  >
                    Sign In to Save Alerts
                  </button>
                </div>
              ) : (
                <form onSubmit={handleRuleSubmit} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#18221D] mb-1">
                      Crop or Commodity Keyword
                    </label>
                    <input
                      type="text"
                      required
                      value={cropQuery}
                      onChange={(e) => setCropQuery(e.target.value)}
                      placeholder="e.g. Maize, Tomatoes, Coffee, Flour"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#18221D] mb-1">
                        Category
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as 'All' | CropCategory)}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      >
                        <option value="All">All Categories</option>
                        <option value="Grains & Cereals">Foods · Grains &amp; Cereals</option>
                        <option value="Fresh Produce">Foods · Fresh Produce</option>
                        <option value="Root & Tubers">Foods · Root &amp; Tubers</option>
                        <option value="Cash Crops">Foods · Cash Crops</option>
                        <option value="Finished Products">Finished Products</option>
                        <option value="Farm Inputs">Farm Inputs</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#18221D] mb-1">
                        Corridor Region
                      </label>
                      <select
                        value={ruleRegion}
                        onChange={(e) => setRuleRegion(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      >
                        <option value="All Regions">All Regions</option>
                        {watchlistRegions.map((regionOption) => (
                          <option key={regionOption} value={regionOption}>
                            {regionOption}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#18221D] mb-1">
                        Alert Condition
                      </label>
                      <select
                        value={condition}
                        onChange={(e) => setCondition(e.target.value as 'below' | 'above')}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      >
                        <option value="below">Drops at or below (Buy)</option>
                        <option value="above">Rises at or above (Sell)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#18221D] mb-1">
                        Target Price (π/kg)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={targetPricePi}
                        onChange={(e) => setTargetPricePi(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      />
                    </div>
                  </div>

                  {builderSparkline ? (
                    <CropPriceSparkline
                      resolved={builderSparkline}
                      targetPricePi={Number(targetPricePi)}
                      variant="builder"
                      onApplyTargetPrice={(price, suggestedCondition) => {
                        setTargetPricePi(price.toFixed(2));
                        if (suggestedCondition) {
                          setCondition(suggestedCondition);
                        }
                      }}
                    />
                  ) : cropQuery.trim().length >= 2 ? (
                    <p className="text-[11px] text-[#6B7280] pt-1">
                      No historical price trend available yet for &ldquo;{cropQuery.trim()}&rdquo; in this category.
                    </p>
                  ) : null}

                  <label className="flex items-center gap-2 text-xs text-[#18221D] pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rainAlertEnabled}
                      onChange={(e) => setRainAlertEnabled(e.target.checked)}
                      className="rounded border-[#D4D8D0] text-[#1B4332] focus:ring-[#1B4332]"
                    />
                    <span>Also alert me when 48h heavy rain (&ge;60% prob.) threatens this corridor</span>
                  </label>

                  {ruleError && (
                    <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {ruleError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingRule}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-60 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{savingRule ? 'Saving Watchlist Rule...' : 'Save Price & Weather Alert'}</span>
                  </button>
                </form>
              )}
            </div>

            {/* Active Watchlist Rules */}
            <div className="lg:col-span-7 bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#18221D]">
                  My Price &amp; Weather Watchlist
                </h3>
                <span className="text-xs font-mono text-[#4A5A52] tabular-nums">
                  {triggeredWatchlistCount} triggered / {priceAlerts.length} saved
                </span>
              </div>

              {priceAlerts.length === 0 ? (
                <div className="p-8 bg-[#F8F8F6] rounded-xl text-center space-y-1.5">
                  <div className="text-sm font-medium text-[#18221D]">
                    No custom price alerts configured yet
                  </div>
                  <p className="text-xs text-[#4A5A52]">
                    Click &ldquo;Watch Price&rdquo; on any commodity above or create a target rule on the left.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {pricingIntel.watchlistResults.map(({ rule, priceMatches, rainWarning, isTriggered }) => {
                    const ruleSparkline = resolveCropTrendForQuery(
                      listings,
                      rule.cropQuery,
                      rule.category,
                      rule.region,
                      settledTrades
                    );

                    return (
                      <div
                        key={rule.id}
                        className={`p-4 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                          isTriggered
                            ? 'bg-amber-50/80 ring-1 ring-inset ring-amber-300'
                            : 'bg-[#F8F8F6]'
                        }`}
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#18221D]">
                              {rule.cropQuery}
                            </span>
                            <span className="text-xs font-mono text-[#B45309] tabular-nums">
                              {rule.condition === 'below' ? '≤' : '≥'} {rule.targetPricePi.toFixed(2)} π/kg
                            </span>
                            <span className="text-xs text-[#4A5A52]">· {rule.region}</span>
                          </div>

                          <div className="text-xs text-[#4A5A52]">
                            {!rule.active ? (
                              'Paused'
                            ) : isTriggered ? (
                              <span className="text-[#1B4332] font-medium">
                                Triggered: {priceMatches.length} matching lot
                                {priceMatches.length === 1 ? '' : 's'}
                                {rainWarning ? ' · Rain disruption warning in corridor' : ''}
                              </span>
                            ) : (
                              `Watching ${rule.category === 'All' ? 'all categories' : rule.category}${
                                rule.rainAlertEnabled ? ' + rain alerts' : ''
                              }`
                            )}
                          </div>

                          {priceMatches.length > 0 && rule.active && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {priceMatches.slice(0, 2).map((lot) => (
                                <button
                                  key={lot.id}
                                  type="button"
                                  onClick={() => onInspectListing(lot)}
                                  className="text-[11px] font-medium underline text-[#1B4332] hover:text-[#2D6A4F]"
                                >
                                  {lot.farmName} ({lot.pricePerKgPi.toFixed(2)} π/kg)
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 shrink-0">
                          {ruleSparkline && (
                            <CropPriceSparkline
                              resolved={ruleSparkline}
                              targetPricePi={rule.targetPricePi}
                              variant="compact"
                              onFocusTrendChart={focusChartForCrop}
                            />
                          )}

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void onTogglePriceAlert(rule)}
                              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] transition-colors whitespace-nowrap"
                            >
                              {rule.active ? 'Pause' : 'Resume'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeletePriceAlert(rule.id)}
                              aria-label={`Delete alert for ${rule.cropQuery}`}
                              className="p-1.5 text-[#4A5A52] hover:text-red-700 bg-white border border-[#D4D8D0] rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* BACKGROUND & OFFLINE PUSH / EMAIL / SMS ALERT DELIVERY */}
        {showWatchlist && (
          <div
            id="offline-alert-delivery"
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2"
          >
            {/* Left: Delivery Channels & Subscription Controls */}
            <div className="lg:col-span-5 bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#4A5A52]">
                    <BellRing className="w-3.5 h-3.5 text-[#1B4332]" />
                    <span>Background Alert Delivery</span>
                  </div>
                  <h3 className="text-base font-semibold text-[#18221D] mt-0.5">
                    Offline Push, Email &amp; SMS Triggers
                  </h3>
                  <p className="text-xs text-[#4A5A52] mt-0.5">
                    Server checks active watchlist rules every{' '}
                    {Math.round((pushConfig?.evaluatorIntervalMs || 300000) / 60000)} minutes even when this tab is closed.
                  </p>
                </div>
              </div>

              {!isSignedIn ? (
                <div className="p-4 bg-[#F8F8F6] rounded-xl space-y-3">
                  <p className="text-xs text-[#4A5A52] leading-relaxed">
                    Sign in to subscribe this browser for background Web Push alerts and configure email/SMS triggers.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenAccount}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors"
                  >
                    Sign In for Offline Alerts
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Browser Web Push Status */}
                  <div className="p-4 bg-[#F8F8F6] rounded-xl space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#18221D]">
                          Browser Web Push Notifications
                        </div>
                        <div className="text-[11px] text-[#4A5A52] mt-0.5">
                          {!pushSupported
                            ? 'Web Push is not supported in this browser context.'
                            : pushPermission === 'denied'
                            ? 'Permission blocked in browser settings — allow notifications to enable.'
                            : browserPushSubscribed
                            ? `Active on this device (${serverPushCount} subscribed device${
                                serverPushCount === 1 ? '' : 's'
                              })`
                            : serverPushCount > 0
                            ? `${serverPushCount} other device${
                                serverPushCount === 1 ? '' : 's'
                              } subscribed · Not enabled on this browser`
                            : 'Not yet subscribed on this browser'}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-mono font-semibold whitespace-nowrap ${
                          browserPushSubscribed
                            ? 'text-[#1B4332]'
                            : pushPermission === 'denied'
                            ? 'text-red-700'
                            : 'text-[#B45309]'
                        }`}
                      >
                        {browserPushSubscribed
                          ? 'Active'
                          : pushPermission === 'denied'
                          ? 'Blocked'
                          : 'Standby'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {browserPushSubscribed ? (
                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={async () => {
                            setPushBusy(true);
                            setDeliveryFeedback(null);
                            try {
                              await onDisableBrowserPush();
                              setDeliveryFeedback({
                                type: 'ok',
                                text: 'Disabled background Web Push on this browser.',
                              });
                            } catch (err) {
                              setDeliveryFeedback({
                                type: 'error',
                                text:
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to disable Web Push.',
                              });
                            } finally {
                              setPushBusy(false);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] disabled:opacity-60 whitespace-nowrap shrink-0"
                        >
                          {pushBusy ? 'Updating...' : 'Disable Push'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={pushBusy || !pushSupported || pushPermission === 'denied'}
                          onClick={async () => {
                            setPushBusy(true);
                            setDeliveryFeedback(null);
                            try {
                              await onEnableBrowserPush();
                              setDeliveryFeedback({
                                type: 'ok',
                                text: 'Subscribed this browser to background price & rain push alerts.',
                              });
                            } catch (err) {
                              setDeliveryFeedback({
                                type: 'error',
                                text:
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to subscribe to Web Push.',
                              });
                            } finally {
                              setPushBusy(false);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-60 whitespace-nowrap shrink-0"
                        >
                          {pushBusy ? 'Subscribing...' : 'Enable Browser Push'}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={testBusy}
                        onClick={async () => {
                          setTestBusy(true);
                          setDeliveryFeedback(null);
                          try {
                            await onSendTestNotification();
                            setDeliveryFeedback({
                              type: 'ok',
                              text: 'Dispatched test alert across configured notification channels.',
                            });
                          } catch (err) {
                            setDeliveryFeedback({
                              type: 'error',
                              text:
                                err instanceof Error
                                  ? err.message
                                  : 'Unable to send test notification.',
                            });
                          } finally {
                            setTestBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {testBusy ? 'Sending...' : 'Send Test Alert'}
                      </button>

                      <button
                        type="button"
                        disabled={checkBusy}
                        onClick={async () => {
                          setCheckBusy(true);
                          setDeliveryFeedback(null);
                          try {
                            await onRunBackgroundCheckNow();
                            setDeliveryFeedback({
                              type: 'ok',
                              text: 'Evaluated your watchlist against live prices and corridor weather.',
                            });
                          } catch (err) {
                            setDeliveryFeedback({
                              type: 'error',
                              text:
                                err instanceof Error
                                  ? err.message
                                  : 'Unable to run background check.',
                            });
                          } finally {
                            setCheckBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {checkBusy ? 'Checking...' : 'Check Rules Now'}
                      </button>
                    </div>
                  </div>

                  {/* Email & SMS Channel Configuration */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setChannelBusy(true);
                      setDeliveryFeedback(null);
                      try {
                        await onSaveNotificationPrefs({
                          emailEnabled: emailEnabledDraft,
                          email: emailDraft.trim(),
                          smsEnabled: smsEnabledDraft,
                          phone: phoneDraft.trim(),
                          corridorHubId: corridorHubDraft,
                          orderLifecycleEnabled: orderLifecycleDraft,
                          rfqChatEnabled: rfqChatDraft,
                          coldChainDisputeEnabled: coldChainDisputeDraft,
                        });
                        setDeliveryFeedback({
                          type: 'ok',
                          text: 'Saved background notification channel & trade lifecycle preferences.',
                        });
                      } catch (err) {
                        setDeliveryFeedback({
                          type: 'error',
                          text:
                            err instanceof Error
                              ? err.message
                              : 'Unable to save channel preferences.',
                        });
                      } finally {
                        setChannelBusy(false);
                      }
                    }}
                    className="space-y-3 pt-1"
                  >
                    <div className="space-y-1.5">
                      <label className="flex items-center justify-between gap-2 text-xs font-medium text-[#18221D] cursor-pointer">
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-[#1B4332]" />
                          <span>Email Triggers</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={emailEnabledDraft}
                          onChange={(e) => setEmailEnabledDraft(e.target.checked)}
                          className="rounded border-[#D4D8D0] text-[#1B4332] focus:ring-[#1B4332]"
                        />
                      </label>
                      <input
                        type="email"
                        value={emailDraft}
                        onChange={(e) => setEmailDraft(e.target.value)}
                        placeholder="trader@cooperative.org"
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      />
                      <div className="text-[11px] text-[#6B7280]">
                        {pushConfig?.emailConfigured
                          ? 'Server Resend email gateway is ready.'
                          : 'Configure RESEND_API_KEY in server Secrets for outbound email; alerts still log offline.'}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="flex items-center justify-between gap-2 text-xs font-medium text-[#18221D] cursor-pointer">
                        <span className="inline-flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-[#1B4332]" />
                          <span>SMS Alerts (E.164)</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={smsEnabledDraft}
                          onChange={(e) => setSmsEnabledDraft(e.target.checked)}
                          className="rounded border-[#D4D8D0] text-[#1B4332] focus:ring-[#1B4332]"
                        />
                      </label>
                      <input
                        type="tel"
                        value={phoneDraft}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        placeholder="+233241234567"
                        className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      />
                      <div className="text-[11px] text-[#6B7280]">
                        {pushConfig?.smsConfigured
                          ? 'Server Twilio SMS gateway is ready.'
                          : 'Configure TWILIO_* credentials in server Secrets for SMS delivery.'}
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#ECEEE8]">
                      <div className="text-xs font-medium text-[#18221D]">
                        Order, RFQ &amp; Trade Event Triggers
                      </div>
                      <label className="flex items-start gap-2 text-xs text-[#18221D] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={orderLifecycleDraft}
                          onChange={(e) => setOrderLifecycleDraft(e.target.checked)}
                          className="mt-0.5 rounded border-[#D4D8D0] text-[#1B4332] focus:ring-[#1B4332]"
                        />
                        <span>
                          <span className="font-medium">Wholesale Orders &amp; Pi Escrow</span>
                          <span className="block text-[11px] text-[#6B7280]">
                            New contracts, escrow funded, QR delivery &amp; Pi A2U payouts
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 text-xs text-[#18221D] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rfqChatDraft}
                          onChange={(e) => setRfqChatDraft(e.target.checked)}
                          className="mt-0.5 rounded border-[#D4D8D0] text-[#1B4332] focus:ring-[#1B4332]"
                        />
                        <span>
                          <span className="font-medium">RFQ Quotes, Counter-Offers &amp; Chat</span>
                          <span className="block text-[11px] text-[#6B7280]">
                            Incoming messages, new RFQs, counter-offers, accepted or declined quotes
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 text-xs text-[#18221D] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={coldChainDisputeDraft}
                          onChange={(e) => setColdChainDisputeDraft(e.target.checked)}
                          className="mt-0.5 rounded border-[#D4D8D0] text-[#1B4332] focus:ring-[#1B4332]"
                        />
                        <span>
                          <span className="font-medium">Dispatches, Cold-Chain &amp; Disputes</span>
                          <span className="block text-[11px] text-[#6B7280]">
                            Transit waypoints, thermal/humidity excursions, and dispute escalations
                          </span>
                        </span>
                      </label>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="default-rain-corridor"
                        className="block text-xs font-medium text-[#18221D]"
                      >
                        Default Rain Corridor (&ldquo;All Regions&rdquo; Rules)
                      </label>
                      <select
                        id="default-rain-corridor"
                        value={corridorHubDraft}
                        onChange={(e) => setCorridorHubDraft(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      >
                        {GLOBAL_WEATHER_HUBS.map((hub) => (
                          <option key={hub.id} value={hub.id}>
                            {hub.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {deliveryFeedback && (
                      <div
                        className={`text-xs px-3 py-2 rounded-lg border ${
                          deliveryFeedback.type === 'ok'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-red-50 border-red-200 text-red-700'
                        }`}
                      >
                        {deliveryFeedback.text}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={channelBusy}
                      className="w-full py-2 px-4 text-xs font-medium bg-[#18221D] text-white rounded-lg hover:bg-[#1B4332] disabled:opacity-60 transition-colors"
                    >
                      {channelBusy ? 'Saving Channels...' : 'Save Delivery Channels'}
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Right: Background Notification Dispatch Log */}
            <div className="lg:col-span-7 bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-[#18221D]">
                    Trade &amp; Market Alert Dispatch History
                  </h3>
                  <p className="text-xs text-[#4A5A52]">
                    Order &amp; escrow milestones, RFQ counter-offers, chat messages, cold-chain breaches, and price/rain triggers.
                  </p>
                </div>
                {isSignedIn && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={notificationsLoading}
                      onClick={() => void onRefreshNotificationLogs()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] disabled:opacity-60 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${notificationsLoading ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh</span>
                    </button>
                    {notificationLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void onClearNotificationLogs()}
                        className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#4A5A52] hover:text-red-700 rounded-lg whitespace-nowrap"
                      >
                        Clear Log
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!isSignedIn ? (
                <div className="p-6 bg-[#F8F8F6] rounded-xl text-xs text-[#4A5A52] text-center">
                  Sign in to inspect notifications dispatched while offline.
                </div>
              ) : notificationLogs.length === 0 ? (
                <div className="p-8 bg-[#F8F8F6] rounded-xl text-center space-y-1.5">
                  <div className="text-sm font-medium text-[#18221D]">
                    No background alerts dispatched yet
                  </div>
                  <p className="text-xs text-[#4A5A52]">
                    Click &ldquo;Check Rules Now&rdquo; or &ldquo;Send Test Alert&rdquo; to verify delivery, or keep your watchlist rules active for 5-minute background sweeps.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {notificationLogs.map((log) => {
                    const channelLabel =
                      log.channel === 'web_push'
                        ? 'Web Push'
                        : log.channel === 'email'
                        ? 'Email'
                        : log.channel === 'sms'
                        ? 'SMS'
                        : 'Offline Log';
                    const statusText =
                      log.status === 'sent'
                        ? 'Delivered'
                        : log.status === 'logged'
                        ? 'Captured Offline'
                        : log.status === 'unconfigured'
                        ? 'Gateway Unconfigured'
                        : 'Delivery Failed';
                    const statusAccent =
                      log.status === 'sent'
                        ? 'text-[#1B4332]'
                        : log.status === 'logged'
                        ? 'text-[#18221D]'
                        : log.status === 'unconfigured'
                        ? 'text-[#B45309]'
                        : 'text-red-700';

                    const triggerCategoryLabel =
                      log.triggerType === 'chat_message'
                        ? 'Trade Chat'
                        : log.triggerType === 'rfq_update'
                        ? 'RFQ Quote'
                        : log.triggerType === 'order_escrow'
                        ? 'Escrow & Order'
                        : log.triggerType === 'shipment_tracking'
                        ? 'Transit Waypoint'
                        : log.triggerType === 'dispute_alert'
                        ? 'Dispute / Cold-Chain'
                        : log.triggerType === 'sla_enforcement'
                        ? 'SLA Enforcement'
                        : log.triggerType === 'rain_warning'
                        ? 'Weather Alert'
                        : log.triggerType === 'price_match'
                        ? 'Price Target'
                        : 'Test Alert';
                    const targetUrl =
                      log.metadata && typeof log.metadata.url === 'string'
                        ? log.metadata.url
                        : '';
                    const jumpLabel =
                      targetUrl === '/#orders'
                        ? 'Open Orders'
                        : targetUrl === '/#network'
                        ? 'Open Partners & Chat'
                        : targetUrl === '/#admin'
                        ? 'Open Arbitration'
                        : '';

                    return (
                      <div
                        key={log.id}
                        className="p-3.5 bg-[#F8F8F6] rounded-xl border border-[#ECEEE8] space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {log.triggerType === 'rain_warning' ? (
                              <CloudRain className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                            ) : log.triggerType === 'dispute_alert' ||
                              log.triggerType === 'sla_enforcement' ? (
                              <ShieldAlert className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                            ) : log.triggerType === 'shipment_tracking' ? (
                              <Truck className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                            ) : log.triggerType === 'order_escrow' ? (
                              <PackageCheck className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                            ) : log.triggerType === 'chat_message' ||
                              log.triggerType === 'rfq_update' ? (
                              <MessageSquare className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                            ) : log.status === 'sent' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                            ) : (
                              <Bell className="w-3.5 h-3.5 text-[#4A5A52] shrink-0" />
                            )}
                            <span className="text-xs font-semibold text-[#18221D] truncate">
                              {log.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums shrink-0">
                            <span className="text-[#4A5A52]">{triggerCategoryLabel}</span>
                            <span className="text-[#D4D8D0]">·</span>
                            <span className="text-[#4A5A52]">{channelLabel}</span>
                            <span className={statusAccent}>{statusText}</span>
                            <span className="text-[#6B7280]">
                              {new Date(log.dispatchedAtMs).toLocaleString('en-GB', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-[#4A5A52] leading-relaxed">{log.body}</p>
                        {(log.detail || (jumpLabel && onNavigateWorkspace)) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <span className="text-[11px] text-[#6B7280]">{log.detail || ''}</span>
                            {jumpLabel && onNavigateWorkspace && (
                              <button
                                type="button"
                                onClick={() => onNavigateWorkspace(targetUrl)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1B4332] hover:underline"
                              >
                                <span>{jumpLabel}</span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
