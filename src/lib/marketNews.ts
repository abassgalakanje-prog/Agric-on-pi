import {
  CropCategory,
  HarvestListing,
  LivePiFiatRates,
  PriceAlertRule,
  TradePriceRecord,
  WholesaleOrder,
} from '../types';
import { getOrderCommoditySubtotalPi } from './escrowSplits';

export interface WeatherHub {
  id: string;
  label: string;
  region: string;
  latitude: number;
  longitude: number;
  corridorFocus: string;
}

export const GLOBAL_WEATHER_HUBS: WeatherHub[] = [
  {
    id: 'des-moines',
    label: 'Iowa Corn Belt (Des Moines, USA)',
    region: 'Iowa, USA',
    latitude: 41.5868,
    longitude: -93.625,
    corridorFocus: 'Bulk maize, soy grain elevators & rail-freight loading corridors',
  },
  {
    id: 'rotterdam',
    label: 'Rotterdam Agri-Port (Netherlands)',
    region: 'South Holland, Netherlands',
    latitude: 51.9244,
    longitude: 4.4777,
    corridorFocus: 'European cold-chain terminal, seed vaults & maritime import/export staging',
  },
  {
    id: 'nakuru',
    label: 'Rift Valley Hub (Nakuru, Kenya)',
    region: 'Nakuru, Kenya',
    latitude: -0.3031,
    longitude: 36.08,
    corridorFocus: 'Highland Arabica coffee drying decks & East African produce dispatch',
  },
  {
    id: 'tamale',
    label: 'Northern Savanna (Tamale, Ghana)',
    region: 'Northern Region, Ghana',
    latitude: 9.4034,
    longitude: -0.8424,
    corridorFocus: 'Grains, shea extraction yards & West African dry-bulk silo corridors',
  },
  {
    id: 'ludhiana',
    label: 'Punjab Grain Belt (Ludhiana, India)',
    region: 'Punjab, India',
    latitude: 30.901,
    longitude: 75.8573,
    corridorFocus: 'Milled flours, cereals & South Asian wholesale clearing yards',
  },
  {
    id: 'ribeirao-preto',
    label: 'São Paulo Interior (Brazil)',
    region: 'São Paulo, Brazil',
    latitude: -21.1775,
    longitude: -47.8103,
    corridorFocus: 'Processed cassava/tapioca, coffee & South American agro-logistics',
  },
  {
    id: 'almeria',
    label: 'Andalusia Greenhouses (Almería, Spain)',
    region: 'Andalusia, Spain',
    latitude: 36.834,
    longitude: -2.4637,
    corridorFocus: 'Mediterranean irrigated tomatoes, produce crates & drip hardware',
  },
  {
    id: 'korat',
    label: 'Central Plains (Nakhon Ratchasima, Thailand)',
    region: 'Nakhon Ratchasima, Thailand',
    latitude: 14.9799,
    longitude: 102.0978,
    corridorFocus: 'Southeast Asian bio-inputs, cassava starch & wholesale grain depots',
  },
];

export interface WeatherForecastDay {
  date: string;
  tempMaxC: number;
  tempMinC: number;
  precipMm: number;
  precipProbPct: number;
  windMaxKmh: number;
  conditionText: string;
}

export interface OfficialWeatherAlert {
  alertId: string;
  title: string;
  severity: string;
  areaName: string;
  description: string;
  instruction: string[];
  dataSourceName: string;
  dataSourceUri: string;
}

export interface WeatherSnapshot {
  source: 'google_weather' | 'open_meteo';
  quotaExceeded: boolean;
  fetchedAt: string;
  current: {
    tempC: number;
    feelsLikeC: number;
    humidityPct: number;
    windKmh: number;
    precipMm: number;
    precipProbPct: number;
    conditionText: string;
  };
  daily: WeatherForecastDay[];
  publicAlerts: OfficialWeatherAlert[];
}

export interface AgriWeatherAdvisory {
  id: string;
  severity: 'high' | 'moderate' | 'normal';
  category: string;
  title: string;
  guidance: string;
  metricLabel: string;
}

export interface MarketPriceQuote {
  listing: HarvestListing;
  benchmarkPiPerKg: number;
  variancePct: number;
  supplyStatus: 'Low Stock' | 'Healthy Stock' | 'Surplus';
  signalType: 'Buyer Opportunity' | 'Low Supply Alert' | 'Producer Premium' | 'Watchlist Match' | 'At Benchmark';
  signalSummary: string;
  matchedRuleIds: string[];
}

export interface WatchlistMatchResult {
  rule: PriceAlertRule;
  priceMatches: HarvestListing[];
  rainWarning: boolean;
  isTriggered: boolean;
}

const REGIONAL_BENCHMARK_PI: Record<CropCategory, number> = {
  'Grains & Cereals': 0.48,
  'Fresh Produce': 0.72,
  'Root & Tubers': 0.58,
  'Cash Crops': 3.05,
  'Finished Products': 1.45,
  'Farm Inputs': 1.85,
};

export function getBenchmarkPiForListing(listing: HarvestListing): number {
  const cropLower = listing.cropName.toLowerCase();
  if (cropLower.includes('flour')) return 1.12;
  if (cropLower.includes('gari') || cropLower.includes('farinha')) return 0.96;
  if (cropLower.includes('shea') || cropLower.includes('oil')) return 2.85;
  if (cropLower.includes('seed')) return 1.75;
  if (cropLower.includes('fertilizer') || cropLower.includes('compost') || cropLower.includes('npk')) return 1.38;
  if (cropLower.includes('drip') || cropLower.includes('irrigation') || cropLower.includes('sprayer')) return 2.95;
  if (cropLower.includes('maize') || cropLower.includes('corn')) return 0.48;
  if (cropLower.includes('wheat')) return 0.44;
  if (cropLower.includes('soy')) return 0.56;
  if (cropLower.includes('tomato')) return 0.72;
  if (cropLower.includes('coffee')) return 3.05;
  if (cropLower.includes('yam') || cropLower.includes('cassava') || cropLower.includes('potato')) return 0.58;
  if (cropLower.includes('rice')) return 0.85;
  if (cropLower.includes('cocoa')) return 3.4;
  return REGIONAL_BENCHMARK_PI[listing.category] ?? 0.65;
}

export async function fetchRegionalWeather(
  latitude: number,
  longitude: number
): Promise<WeatherSnapshot> {
  const url = new URL('/api/weather', window.location.origin);
  url.searchParams.set('lat', String(latitude));
  url.searchParams.set('lng', String(longitude));

  const res = await fetch(url.toString());
  const payload = (await res.json().catch(() => ({}))) as Partial<WeatherSnapshot> & {
    error?: string;
  };
  if (!res.ok || !payload.current || !Array.isArray(payload.daily)) {
    throw new Error(payload.error || 'Unable to load weather forecast.');
  }

  if (payload.quotaExceeded) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }

  return payload as WeatherSnapshot;
}

export function deriveAgriWeatherAdvisories(
  weather: WeatherSnapshot,
  regionName: string
): AgriWeatherAdvisory[] {
  const advisories: AgriWeatherAdvisory[] = [];
  const next48hRainMm = weather.daily
    .slice(0, 2)
    .reduce((sum, d) => sum + (Number.isFinite(d.precipMm) ? d.precipMm : 0), 0);
  const maxRainProb = weather.daily
    .slice(0, 3)
    .reduce((max, d) => Math.max(max, d.precipProbPct || 0), weather.current.precipProbPct || 0);
  const peakTempC = weather.daily
    .slice(0, 3)
    .reduce((max, d) => Math.max(max, d.tempMaxC || 0), weather.current.tempC || 0);
  const peakWindKmh = weather.daily
    .slice(0, 3)
    .reduce((max, d) => Math.max(max, d.windMaxKmh || 0), weather.current.windKmh || 0);

  if (next48hRainMm >= 12 || maxRainProb >= 60) {
    advisories.push({
      id: 'rain-drying',
      severity: next48hRainMm >= 25 || maxRainProb >= 75 ? 'high' : 'moderate',
      category: 'Grain Moisture & Hauling',
      title: `Wet-weather window in ${regionName}`,
      guidance:
        'Cover open maize, cocoa, and coffee drying decks with waterproof tarpaulins and prioritize sealed containers on feeder roads.',
      metricLabel: `${next48hRainMm.toFixed(1)} mm (48h) · ${maxRainProb}% prob.`,
    });
  } else {
    advisories.push({
      id: 'dry-harvest',
      severity: 'normal',
      category: 'Open-Air Drying & Dispatch',
      title: `Favorable dry window in ${regionName}`,
      guidance:
        'Low precipitation supports field harvesting, solar grain drying below 13% moisture, and reliable feeder-road loading.',
      metricLabel: `${next48hRainMm.toFixed(1)} mm (48h) · ${weather.current.humidityPct}% RH`,
    });
  }

  if (peakTempC >= 33) {
    advisories.push({
      id: 'heat-coldchain',
      severity: peakTempC >= 36 ? 'high' : 'moderate',
      category: 'Cold-Chain Priority',
      title: 'Elevated daytime heat stress for fresh produce',
      guidance:
        'Schedule tomato and leafy produce pickups before 08:30 local time and assign refrigerated distributors for inter-regional transit.',
      metricLabel: `Peak ${peakTempC.toFixed(1)}°C`,
    });
  }

  if (peakWindKmh >= 30) {
    advisories.push({
      id: 'wind-transit',
      severity: 'moderate',
      category: 'Flatbed & Deck Security',
      title: 'High gust alert on open haulage corridors',
      guidance:
        'Double-strap stacked root-crop crates and grain pallets before highway or port departure.',
      metricLabel: `Up to ${Math.round(peakWindKmh)} km/h`,
    });
  }

  return advisories;
}

export function evaluateRuleMatchesListing(
  rule: PriceAlertRule,
  listing: HarvestListing
): boolean {
  if (!rule.active) return false;
  if (rule.category !== 'All' && listing.category !== rule.category) return false;
  if (
    rule.region &&
    rule.region !== 'All Regions' &&
    !listing.region.toLowerCase().includes(rule.region.toLowerCase()) &&
    !rule.region.toLowerCase().includes(listing.region.toLowerCase())
  ) {
    return false;
  }

  const queryText = rule.cropQuery.trim().toLowerCase();
  if (
    queryText &&
    !listing.cropName.toLowerCase().includes(queryText) &&
    !listing.category.toLowerCase().includes(queryText) &&
    !listing.farmName.toLowerCase().includes(queryText)
  ) {
    return false;
  }

  if (rule.condition === 'below') {
    return listing.pricePerKgPi <= rule.targetPricePi;
  }
  return listing.pricePerKgPi >= rule.targetPricePi;
}

export function computeMarketPricingIntelligence(
  listings: HarvestListing[],
  rules: PriceAlertRule[],
  weather?: WeatherSnapshot | null,
  selectedWeatherRegion?: string
): {
  quotes: MarketPriceQuote[];
  watchlistResults: WatchlistMatchResult[];
  triggeredAlertCount: number;
} {
  const quotes: MarketPriceQuote[] = listings.map((listing) => {
    const benchmark = getBenchmarkPiForListing(listing);
    const variancePct = Number(
      (((listing.pricePerKgPi - benchmark) / benchmark) * 100).toFixed(1)
    );
    const supplyStatus: MarketPriceQuote['supplyStatus'] =
      listing.availableKg <= Math.max(listing.moqKg * 4, 2500)
        ? 'Low Stock'
        : listing.availableKg >= 12000
        ? 'Surplus'
        : 'Healthy Stock';

    const matchedRuleIds = rules
      .filter((r) => evaluateRuleMatchesListing(r, listing))
      .map((r) => r.id);

    let signalType: MarketPriceQuote['signalType'] = 'At Benchmark';
    let signalSummary = 'Trading near regional wholesale spot parity.';

    if (matchedRuleIds.length > 0) {
      signalType = 'Watchlist Match';
      signalSummary = `Matches ${matchedRuleIds.length} active watchlist target${
        matchedRuleIds.length > 1 ? 's' : ''
      } at ${listing.pricePerKgPi.toFixed(2)} π/kg.`;
    } else if (variancePct <= -5) {
      signalType = 'Buyer Opportunity';
      signalSummary = `${Math.abs(variancePct).toFixed(1)}% below regional spot benchmark (${benchmark.toFixed(
        2
      )} π/kg).`;
    } else if (supplyStatus === 'Low Stock') {
      signalType = 'Low Supply Alert';
      signalSummary = `Only ${listing.availableKg.toLocaleString()} kg remaining — contract early before lot closes.`;
    } else if (variancePct >= 3) {
      signalType = 'Producer Premium';
      signalSummary = `Trading +${variancePct.toFixed(1)}% above regional spot for ${listing.qualityGrade}.`;
    } else if (supplyStatus === 'Surplus') {
      signalType = 'Buyer Opportunity';
      signalSummary = `High bulk availability (${listing.availableKg.toLocaleString()} kg) supports multi-ton staging.`;
    }

    return {
      listing,
      benchmarkPiPerKg: benchmark,
      variancePct,
      supplyStatus,
      signalType,
      signalSummary,
      matchedRuleIds,
    };
  });

  const hasForecastRain = Boolean(
    weather &&
      (weather.daily.slice(0, 2).some((d) => d.precipProbPct >= 60 || d.precipMm >= 10) ||
        weather.current.precipProbPct >= 60)
  );

  const watchlistResults: WatchlistMatchResult[] = rules.map((rule) => {
    const priceMatches = listings.filter((l) => evaluateRuleMatchesListing(rule, l));
    const matchesWeatherRegion =
      !selectedWeatherRegion ||
      rule.region === 'All Regions' ||
      selectedWeatherRegion.toLowerCase().includes(rule.region.toLowerCase()) ||
      rule.region.toLowerCase().includes(selectedWeatherRegion.toLowerCase());
    const rainWarning = Boolean(rule.active && rule.rainAlertEnabled && hasForecastRain && matchesWeatherRegion);
    return {
      rule,
      priceMatches,
      rainWarning,
      isTriggered: rule.active && (priceMatches.length > 0 || rainWarning),
    };
  });

  const marketSignalCount = quotes.filter((q) => q.signalType !== 'At Benchmark').length;
  const watchlistTriggeredCount = watchlistResults.filter((w) => w.isTriggered).length;
  const officialOrHighWeatherCount = weather
    ? weather.publicAlerts.length +
      deriveAgriWeatherAdvisories(weather, selectedWeatherRegion || 'Global Corridors').filter(
        (a) => a.severity === 'high'
      ).length
    : 0;

  return {
    quotes,
    watchlistResults,
    triggeredAlertCount: watchlistTriggeredCount > 0 ? watchlistTriggeredCount + officialOrHighWeatherCount : marketSignalCount + officialOrHighWeatherCount,
  };
}

export interface CropTrendOption {
  cropKey: string;
  cropName: string;
  category: CropCategory;
  currentAvgPi: number;
  benchmarkPi: number;
  listingCount: number;
  totalAvailableKg: number;
}

export function normalizeCropKey(cropName: string): string {
  const cleaned = cropName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return cleaned.length >= 2 ? cleaned : 'commodity_lot';
}

const VALID_TRADE_CATEGORIES = new Set<CropCategory>([
  'Grains & Cereals',
  'Fresh Produce',
  'Root & Tubers',
  'Cash Crops',
  'Finished Products',
  'Farm Inputs',
]);

function inferCategoryFromCropName(cropName: string): CropCategory {
  const lower = cropName.toLowerCase();
  if (/flour|gari|farinha|shea|oil|butter|roasted|milled|paste/.test(lower)) {
    return 'Finished Products';
  }
  if (/seed|fertilizer|compost|npk|drip|irrigation|sprayer|tool|input/.test(lower)) {
    return 'Farm Inputs';
  }
  if (/tomato|onion|pepper|mango|pineapple|okra|cabbage|lettuce|plantain|banana/.test(lower)) {
    return 'Fresh Produce';
  }
  if (/cassava|yam|ginger|potato|cocoyam|taro/.test(lower)) {
    return 'Root & Tubers';
  }
  if (/cocoa|coffee|cashew|sesame|cotton|tea|tobacco/.test(lower)) {
    return 'Cash Crops';
  }
  return 'Grains & Cereals';
}

export function resolveTimestampMs(ts: unknown): number | null {
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) return ts;
  if (ts && typeof ts === 'object') {
    const maybe = ts as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const ms = maybe.toMillis();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    if (typeof maybe.seconds === 'number' && Number.isFinite(maybe.seconds)) {
      return maybe.seconds * 1000;
    }
  }
  return null;
}

export function buildTradePriceRecordFromOrder(
  order: WholesaleOrder,
  listings: HarvestListing[],
  settledAtMsOverride?: number
): TradePriceRecord | null {
  if (order.status !== 'delivered') return null;
  if (
    !Number.isFinite(order.unitPricePi) ||
    order.unitPricePi <= 0 ||
    !Number.isFinite(order.quantityKg) ||
    order.quantityKg <= 0 ||
    !Number.isFinite(order.totalPi) ||
    order.totalPi <= 0
  ) {
    return null;
  }

  const matchedListing = listings.find((l) => l.id === order.listingId);
  const category =
    matchedListing && VALID_TRADE_CATEGORIES.has(matchedListing.category)
      ? matchedListing.category
      : inferCategoryFromCropName(order.cropName);

  const settledAtMs =
    (settledAtMsOverride && settledAtMsOverride > 0 ? settledAtMsOverride : null) ||
    resolveTimestampMs(order.escrowClosedAt) ||
    resolveTimestampMs(order.updatedAt) ||
    resolveTimestampMs(order.createdAt) ||
    Date.now();

  const dateIso = new Date(settledAtMs).toISOString().slice(0, 10);
  return {
    id: `trade-${order.id}`,
    orderId: order.id,
    orderNumber: order.orderNumber || order.id,
    listingId: order.listingId,
    cropName: order.cropName,
    cropKey: normalizeCropKey(order.cropName),
    category,
    region: (order.deliveryRegion || matchedListing?.region || 'Ghana').slice(0, 100),
    unitPricePi: Number(order.unitPricePi),
    quantityKg: Number(order.quantityKg),
    totalPi: getOrderCommoditySubtotalPi(order),
    dateIso,
    settledAtMs,
  };
}

export async function fetchLivePiFiatRates(forceRefresh = false): Promise<LivePiFiatRates> {
  const res = await fetch(`/api/market/rates${forceRefresh ? '?refresh=1' : ''}`);
  if (!res.ok) {
    throw new Error('Unable to load live Pi exchange rates.');
  }
  const data = (await res.json()) as Partial<LivePiFiatRates>;
  if (
    typeof data.usdPerPi !== 'number' ||
    !Number.isFinite(data.usdPerPi) ||
    data.usdPerPi <= 0 ||
    typeof data.eurPerPi !== 'number' ||
    !Number.isFinite(data.eurPerPi) ||
    data.eurPerPi <= 0
  ) {
    throw new Error('Invalid exchange rate response received from server.');
  }
  return {
    usdPerPi: data.usdPerPi,
    eurPerPi: data.eurPerPi,
    change24hUsdPct:
      typeof data.change24hUsdPct === 'number' && Number.isFinite(data.change24hUsdPct)
        ? data.change24hUsdPct
        : null,
    source: data.source || 'reference_fallback',
    sourceLabel: data.sourceLabel || 'Exchange Feed',
    isLive: Boolean(data.isLive),
    fetchedAtMs: typeof data.fetchedAtMs === 'number' ? data.fetchedAtMs : Date.now(),
    fetchedAt: data.fetchedAt || new Date().toISOString(),
    ...(typeof data.cacheAgeSeconds === 'number' ? { cacheAgeSeconds: data.cacheAgeSeconds } : {}),
    ...(data.upstreamNote ? { upstreamNote: data.upstreamNote } : {}),
  };
}

export async function fetchServerMarketPriceHistory(days = 90): Promise<TradePriceRecord[]> {
  const res = await fetch(`/api/market/price-history?days=${encodeURIComponent(String(days))}`);
  if (!res.ok) {
    throw new Error('Unable to load settled commodity trade history.');
  }
  const data = (await res.json().catch(() => ({}))) as { trades?: TradePriceRecord[] };
  return Array.isArray(data.trades) ? data.trades : [];
}

export interface CropTrendOption {
  cropKey: string;
  cropName: string;
  category: CropCategory;
  currentAvgPi: number;
  benchmarkPi: number;
  listingCount: number;
  totalAvailableKg: number;
  settledTradeCount: number;
  settledVolumeKg: number;
  latestSettledPi: number | null;
}

export interface CropPriceTrendPoint {
  dateIso: string;
  shortDate: string;
  avgPricePi: number;
  benchmarkPi: number;
  settledAvgPi: number | null;
  tradeCount: number;
  settledVolumeKg: number;
  isCarryForward: boolean;
}

export interface CropPriceTrendSummary {
  cropKey: string;
  cropName: string;
  category: CropCategory;
  currentAvgPi: number;
  benchmarkPi: number;
  thirtyDayAvgPi: number;
  thirtyDayMinPi: number;
  thirtyDayMaxPi: number;
  change30dPct: number;
  change7dPct: number;
  historySource: 'settled_trades' | 'listing_spot_only';
  totalSettledTrades: number;
  totalSettledKg: number;
  settledDaysCount: number;
  latestSettledAtMs: number | null;
  timingSignal: 'Peak Sell Window' | 'Hold for Recovery' | 'Steady Selling Parity';
  timingGuidance: string;
  points: CropPriceTrendPoint[];
}

export function getTrendCropOptions(
  listings: HarvestListing[],
  settledTrades: TradePriceRecord[] = []
): CropTrendOption[] {
  const grouped = new Map<
    string,
    {
      cropName: string;
      category: CropCategory;
      prices: number[];
      benchmarks: number[];
      totalAvailableKg: number;
      settledTrades: TradePriceRecord[];
    }
  >();

  for (const lot of listings) {
    const cleanName = lot.cropName.trim();
    const cropKey = normalizeCropKey(cleanName);
    const existing = grouped.get(cropKey);
    const benchmark = getBenchmarkPiForListing(lot);
    if (existing) {
      existing.prices.push(lot.pricePerKgPi);
      existing.benchmarks.push(benchmark);
      existing.totalAvailableKg += lot.availableKg;
    } else {
      grouped.set(cropKey, {
        cropName: cleanName,
        category: lot.category,
        prices: [lot.pricePerKgPi],
        benchmarks: [benchmark],
        totalAvailableKg: lot.availableKg,
        settledTrades: [],
      });
    }
  }

  for (const trade of settledTrades) {
    const cropKey = normalizeCropKey(trade.cropKey || trade.cropName);
    const existing = grouped.get(cropKey);
    if (existing) {
      existing.settledTrades.push(trade);
    } else {
      const fallbackBenchmark = getBenchmarkPiForListing({
        id: trade.listingId,
        farmerId: '',
        farmName: '',
        cropName: trade.cropName,
        category: trade.category,
        qualityGrade: 'Standard Bulk',
        pricePerKgPi: trade.unitPricePi,
        moqKg: 100,
        availableKg: trade.quantityKg,
        harvestDate: trade.dateIso,
        region: trade.region,
        imageKey: 'maize',
        packagingNotes: '',
        status: 'active',
      });
      grouped.set(cropKey, {
        cropName: trade.cropName,
        category: trade.category,
        prices: [trade.unitPricePi],
        benchmarks: [fallbackBenchmark],
        totalAvailableKg: 0,
        settledTrades: [trade],
      });
    }
  }

  return Array.from(grouped.entries())
    .map(([cropKey, group]) => {
      const sortedTrades = [...group.settledTrades].sort((a, b) => b.settledAtMs - a.settledAtMs);
      const latestSettled = sortedTrades[0] ?? null;
      const settledVolumeKg = sortedTrades.reduce((sum, t) => sum + t.quantityKg, 0);
      const currentAvgPi = Number(
        (group.prices.length > 0
          ? group.prices.reduce((sum, p) => sum + p, 0) / group.prices.length
          : latestSettled?.unitPricePi || 0.5
        ).toFixed(2)
      );
      const benchmarkPi = Number(
        (group.benchmarks.length > 0
          ? group.benchmarks.reduce((sum, b) => sum + b, 0) / group.benchmarks.length
          : currentAvgPi
        ).toFixed(2)
      );
      return {
        cropKey,
        cropName: group.cropName,
        category: group.category,
        currentAvgPi,
        benchmarkPi,
        listingCount: group.prices.length,
        totalAvailableKg: group.totalAvailableKg,
        settledTradeCount: sortedTrades.length,
        settledVolumeKg: Number(settledVolumeKg.toFixed(1)),
        latestSettledPi: latestSettled ? Number(latestSettled.unitPricePi.toFixed(2)) : null,
      };
    })
    .sort((a, b) => {
      if ((b.settledTradeCount > 0 ? 1 : 0) !== (a.settledTradeCount > 0 ? 1 : 0)) {
        return (b.settledTradeCount > 0 ? 1 : 0) - (a.settledTradeCount > 0 ? 1 : 0);
      }
      if (b.settledTradeCount !== a.settledTradeCount) {
        return b.settledTradeCount - a.settledTradeCount;
      }
      return b.totalAvailableKg - a.totalAvailableKg;
    });
}

export function buildCropPriceTrend30Days(
  option: CropTrendOption,
  settledTrades: TradePriceRecord[] = [],
  referenceDate: Date = new Date()
): CropPriceTrendSummary {
  const days = 30;
  const normalizedOptionKey = normalizeCropKey(option.cropKey || option.cropName);

  const matchingTrades = settledTrades
    .filter((trade) => {
      const tradeKey = normalizeCropKey(trade.cropKey || trade.cropName);
      return (
        tradeKey === normalizedOptionKey ||
        trade.cropName.trim().toLowerCase() === option.cropName.trim().toLowerCase()
      );
    })
    .sort((a, b) => a.settledAtMs - b.settledAtMs);

  const dateWindowIsos: { dateIso: string; shortDate: string }[] = [];
  for (let idx = 0; idx < days; idx += 1) {
    const dt = new Date(referenceDate);
    dt.setDate(referenceDate.getDate() - (days - 1 - idx));
    dateWindowIsos.push({
      dateIso: dt.toISOString().slice(0, 10),
      shortDate: dt.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
      }),
    });
  }

  const windowStartIso = dateWindowIsos[0]?.dateIso || '';
  const tradesInWindow = matchingTrades.filter((t) => t.dateIso >= windowStartIso);
  const tradesBeforeWindow = matchingTrades.filter((t) => t.dateIso < windowStartIso);

  const dailyBuckets = new Map<
    string,
    { totalPi: number; totalKg: number; count: number }
  >();
  for (const trade of tradesInWindow) {
    const existing = dailyBuckets.get(trade.dateIso);
    if (existing) {
      existing.totalPi += trade.totalPi;
      existing.totalKg += trade.quantityKg;
      existing.count += 1;
    } else {
      dailyBuckets.set(trade.dateIso, {
        totalPi: trade.totalPi,
        totalKg: trade.quantityKg,
        count: 1,
      });
    }
  }

  const hasRealHistory = matchingTrades.length > 0;
  const firstWindowSettled =
    tradesBeforeWindow.length > 0
      ? tradesBeforeWindow[tradesBeforeWindow.length - 1]
      : tradesInWindow[0] ?? null;

  let runningSettledPi = firstWindowSettled
    ? Number(firstWindowSettled.unitPricePi.toFixed(3))
    : option.currentAvgPi;

  const points: CropPriceTrendPoint[] = dateWindowIsos.map(({ dateIso, shortDate }) => {
    const bucket = dailyBuckets.get(dateIso);
    if (bucket && bucket.totalKg > 0) {
      const vwAvg = Number((bucket.totalPi / bucket.totalKg).toFixed(3));
      runningSettledPi = vwAvg;
      return {
        dateIso,
        shortDate,
        avgPricePi: vwAvg,
        benchmarkPi: Number(option.benchmarkPi.toFixed(2)),
        settledAvgPi: vwAvg,
        tradeCount: bucket.count,
        settledVolumeKg: Number(bucket.totalKg.toFixed(1)),
        isCarryForward: false,
      };
    }

    if (hasRealHistory) {
      return {
        dateIso,
        shortDate,
        avgPricePi: runningSettledPi,
        benchmarkPi: Number(option.benchmarkPi.toFixed(2)),
        settledAvgPi: null,
        tradeCount: 0,
        settledVolumeKg: 0,
        isCarryForward: true,
      };
    }

    return {
      dateIso,
      shortDate,
      avgPricePi: Number(option.currentAvgPi.toFixed(3)),
      benchmarkPi: Number(option.benchmarkPi.toFixed(2)),
      settledAvgPi: null,
      tradeCount: 0,
      settledVolumeKg: 0,
      isCarryForward: false,
    };
  });

  const settledPoints = points.filter((p) => p.settledAvgPi !== null);
  const settledPrices = settledPoints
    .map((p) => p.settledAvgPi)
    .filter((v): v is number => v !== null);
  const seriesPrices = settledPrices.length > 0 ? settledPrices : points.map((p) => p.avgPricePi);

  const thirtyDayAvgPi = Number(
    (seriesPrices.reduce((sum, p) => sum + p, 0) / seriesPrices.length).toFixed(2)
  );
  const thirtyDayMinPi = Number(Math.min(...seriesPrices).toFixed(2));
  const thirtyDayMaxPi = Number(Math.max(...seriesPrices).toFixed(2));

  const latestSettled = matchingTrades.length > 0 ? matchingTrades[matchingTrades.length - 1] : null;
  const referenceSpotPi =
    hasRealHistory && settledPoints.length === 0 && latestSettled
      ? latestSettled.unitPricePi
      : option.currentAvgPi;

  const firstPrice =
    settledPoints[0]?.settledAvgPi ?? points[0]?.avgPricePi ?? referenceSpotPi;
  const sevenDaysAgoPrice = points[Math.max(0, points.length - 8)]?.avgPricePi ?? firstPrice;
  const endPrice =
    settledPoints[settledPoints.length - 1]?.settledAvgPi ??
    points[points.length - 1]?.avgPricePi ??
    referenceSpotPi;

  const change30dPct = hasRealHistory
    ? Number((((endPrice - firstPrice) / Math.max(firstPrice, 0.01)) * 100).toFixed(1))
    : 0;
  const change7dPct = hasRealHistory
    ? Number((((endPrice - sevenDaysAgoPrice) / Math.max(sevenDaysAgoPrice, 0.01)) * 100).toFixed(1))
    : 0;

  const spreadVsAvgPct =
    ((option.currentAvgPi - thirtyDayAvgPi) / Math.max(thirtyDayAvgPi, 0.01)) * 100;
  const spreadVsBenchmarkPct =
    ((option.currentAvgPi - option.benchmarkPi) / Math.max(option.benchmarkPi, 0.01)) * 100;

  const totalSettledKg = Number(
    matchingTrades.reduce((sum, t) => sum + t.quantityKg, 0).toFixed(1)
  );
  const settledDaysCount = dailyBuckets.size;

  let timingSignal: CropPriceTrendSummary['timingSignal'] = 'Steady Selling Parity';
  let timingGuidance = hasRealHistory
    ? `${option.cropName} averaged ${thirtyDayAvgPi.toFixed(
        2
      )} π/kg across ${matchingTrades.length} settled delivery contract${
        matchingTrades.length === 1 ? '' : 's'
      } (${totalSettledKg.toLocaleString()} kg), trading near regional parity.`
    : `No settled deliveries recorded yet for ${option.cropName}. Active farm-gate listings sit at ${option.currentAvgPi.toFixed(
        2
      )} π/kg vs. ${option.benchmarkPi.toFixed(2)} π/kg regional benchmark.`;

  if (spreadVsBenchmarkPct >= 2 || (hasRealHistory && spreadVsAvgPct >= 2 && change7dPct >= 0)) {
    timingSignal = 'Peak Sell Window';
    timingGuidance = `Current spot (${option.currentAvgPi.toFixed(
      2
    )} π/kg) is ${Math.max(spreadVsAvgPct, spreadVsBenchmarkPct).toFixed(
      1
    )}% above ${hasRealHistory ? 'settled corridor average' : 'corridor benchmark'} (${(hasRealHistory
      ? thirtyDayAvgPi
      : option.benchmarkPi
    ).toFixed(2)} π/kg)—favorable window for farmers to lock harvest sales.`;
  } else if (spreadVsBenchmarkPct <= -4 || (hasRealHistory && spreadVsAvgPct <= -3.5)) {
    timingSignal = 'Hold for Recovery';
    timingGuidance = `Spot (${option.currentAvgPi.toFixed(
      2
    )} π/kg) sits below the ${hasRealHistory ? `30-day settled avg (${thirtyDayAvgPi.toFixed(2)} π/kg) and ` : ''}regional benchmark (${option.benchmarkPi.toFixed(
      2
    )} π/kg). Consider dry storage or setting an upside sell alert above ${option.benchmarkPi.toFixed(
      2
    )} π/kg.`;
  }

  return {
    cropKey: option.cropKey,
    cropName: option.cropName,
    category: option.category,
    currentAvgPi: option.currentAvgPi,
    benchmarkPi: option.benchmarkPi,
    thirtyDayAvgPi,
    thirtyDayMinPi,
    thirtyDayMaxPi,
    change30dPct,
    change7dPct,
    historySource: hasRealHistory ? 'settled_trades' : 'listing_spot_only',
    totalSettledTrades: matchingTrades.length,
    totalSettledKg,
    settledDaysCount,
    latestSettledAtMs: latestSettled ? latestSettled.settledAtMs : null,
    timingSignal,
    timingGuidance,
    points,
  };
}

export interface ResolvedCropSparkline {
  summary: CropPriceTrendSummary;
  matchedListingCount: number;
  scopeLabel: string;
}

export function resolveCropTrendForQuery(
  listings: HarvestListing[],
  cropQuery: string,
  category: 'All' | CropCategory = 'All',
  region: string = 'All Regions',
  settledTrades: TradePriceRecord[] = []
): ResolvedCropSparkline | null {
  const q = cropQuery.trim().toLowerCase();
  if (q.length < 2 || (listings.length === 0 && settledTrades.length === 0)) return null;

  const byCategoryAndCrop = listings.filter((lot) => {
    if (category !== 'All' && lot.category !== category) return false;
    return (
      lot.cropName.toLowerCase().includes(q) ||
      lot.category.toLowerCase().includes(q) ||
      lot.farmName.toLowerCase().includes(q)
    );
  });

  const matchingTradesByQuery = settledTrades.filter((trade) => {
    if (category !== 'All' && trade.category !== category) return false;
    return (
      trade.cropName.toLowerCase().includes(q) ||
      trade.category.toLowerCase().includes(q)
    );
  });

  if (byCategoryAndCrop.length === 0 && matchingTradesByQuery.length === 0) return null;

  const normalizedRegion = region.trim().toLowerCase();
  const hasSpecificRegion = Boolean(normalizedRegion && normalizedRegion !== 'all regions');
  const regionalMatches = hasSpecificRegion
    ? byCategoryAndCrop.filter(
        (lot) =>
          lot.region.toLowerCase().includes(normalizedRegion) ||
          normalizedRegion.includes(lot.region.toLowerCase())
      )
    : byCategoryAndCrop;

  const chosenPool = regionalMatches.length > 0 ? regionalMatches : byCategoryAndCrop;
  const scopedTrades = hasSpecificRegion
    ? matchingTradesByQuery.filter(
        (trade) =>
          trade.region.toLowerCase().includes(normalizedRegion) ||
          normalizedRegion.includes(trade.region.toLowerCase())
      )
    : matchingTradesByQuery;
  const chosenTrades = scopedTrades.length > 0 ? scopedTrades : matchingTradesByQuery;

  const options = getTrendCropOptions(chosenPool, chosenTrades);
  if (options.length === 0) return null;

  // Prefer closest cropName match, then settled trade count, then available tonnage
  const ranked = [...options].sort((a, b) => {
    const aExact = a.cropName.toLowerCase().startsWith(q) ? 1 : 0;
    const bExact = b.cropName.toLowerCase().startsWith(q) ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    if (b.settledTradeCount !== a.settledTradeCount) {
      return b.settledTradeCount - a.settledTradeCount;
    }
    return b.totalAvailableKg - a.totalAvailableKg;
  });

  const bestOption = ranked[0];
  const summary = buildCropPriceTrend30Days(bestOption, chosenTrades);

  return {
    summary,
    matchedListingCount: chosenPool.length,
    scopeLabel:
      regionalMatches.length > 0 && hasSpecificRegion ? region.trim() : 'All Corridors',
  };
}


