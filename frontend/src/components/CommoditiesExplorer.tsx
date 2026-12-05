import React, { useEffect, useMemo, useState } from 'react';
import {
  CommodityCategoriesResponse,
  CommodityTopMarketDayEntry,
  CommodityTopMarketsResponse,
  TopMarketSummary,
} from '../types';
import { fetchCommodityCategories, fetchCommodityTopMarkets } from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { CropSearchHint } from './CropNameHelperModal';
import {
  AlertCircle,
  Building2,
  Calendar,
  Loader2,
  MapPin,
  RotateCcw,
  Sprout,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

type ExplorerMetric = 'modal_price' | 'min_price' | 'max_price';

interface TopMarketSeriesMeta {
  key: string;
  marketName: string;
  district: string;
  color: string;
  latestModalPrice: number | null;
  latestDayEntry: CommodityTopMarketDayEntry | null;
}

interface ExplorerChartRow {
  arrival_date: string;
  displayDate: string;
  details: Record<string, CommodityTopMarketDayEntry>;
  [seriesKey: string]: string | Record<string, CommodityTopMarketDayEntry> | number;
}

interface ExplorerTooltipPayloadEntry {
  dataKey?: string | number;
  name?: string;
  value?: number;
  color?: string;
  payload?: ExplorerChartRow;
}

interface ExplorerTooltipProps {
  active?: boolean;
  payload?: ExplorerTooltipPayloadEntry[];
  label?: string;
  seriesByKey: Map<string, TopMarketSeriesMeta>;
}

const EXPLORER_COLORS = [
  '#059669', // Emerald 600
  '#2563eb', // Blue 600
  '#d97706', // Amber 600
  '#dc2626', // Red 600
  '#7c3aed', // Violet 600
];

const METRIC_LABELS: Record<ExplorerMetric, string> = {
  modal_price: 'Modal Price',
  min_price: 'Min Price',
  max_price: 'Max Price',
};

const STANDARD_CATEGORIES = [
  'Vegetables',
  'Fruits',
  'Cereals',
  'Pulses',
  'Oilseeds',
  'Spices',
  'Plantation Crops',
  'Flowers',
  'Others',
];

function parseDateMs(dateStr: string): number {
  const trimmed = dateStr.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(day).padStart(2, '0')} ${months[month - 1] || parts[1]}`;
}

function formatInrQuintal(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(Number(val))) {
    return '-';
  }
  return `₹${Number(val).toLocaleString('en-IN')}/quintal`;
}

const ExplorerChartTooltip: React.FC<ExplorerTooltipProps> = ({
  active,
  payload,
  label,
  seriesByKey,
}) => {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const row = payload[0]?.payload;
  const fullDate = row?.arrival_date || label;

  return (
    <div className="bg-white/95 backdrop-blur-sm border border-gray-200 rounded-xl shadow-lg p-3.5 text-xs min-w-[270px]">
      <div className="font-semibold text-gray-800 pb-2 mb-2 border-b border-gray-100 flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 text-emerald-600" />
          {fullDate}
        </span>
        <span className="text-[11px] font-medium text-gray-500">₹/quintal</span>
      </div>
      <div className="space-y-2.5">
        {payload.map((entry, idx) => {
          const key = String(entry.dataKey ?? '');
          const series = seriesByKey.get(key);
          const dayDetail = row?.details?.[key];
          const modalVal = dayDetail?.modal_price ?? (entry.value != null ? Number(entry.value) : null);
          const minVal = dayDetail?.min_price ?? null;
          const maxVal = dayDetail?.max_price ?? null;

          return (
            <div key={`${key}-${idx}`} className="space-y-0.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: series?.color || entry.color || '#059669' }}
                  />
                  <span className="font-semibold text-gray-900 truncate">
                    {series?.marketName || entry.name}
                  </span>
                  {series?.district && (
                    <span className="text-[10px] text-gray-500 truncate">({series.district})</span>
                  )}
                </div>
                <span className="font-bold text-emerald-700 whitespace-nowrap">
                  {formatInrQuintal(modalVal)}
                </span>
              </div>
              <div className="pl-4 flex items-center gap-3 text-[11px] text-gray-600">
                <span>Modal: <strong className="text-gray-800">{formatInrQuintal(modalVal)}</strong></span>
                <span>Min: <strong className="text-gray-800">{formatInrQuintal(minVal)}</strong></span>
                <span>Max: <strong className="text-gray-800">{formatInrQuintal(maxVal)}</strong></span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface CommoditiesExplorerProps {
  userPincode?: string;
  onOpenAiAssistant?: () => void;
}

export const CommoditiesExplorer: React.FC<CommoditiesExplorerProps> = ({ userPincode, onOpenAiAssistant }) => {
  const { t } = useLanguage();
  const [categoriesData, setCategoriesData] = useState<CommodityCategoriesResponse | null>(null);
  const [loadingCategories, setLoadingCategories] = useState<boolean>(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedCommodity, setSelectedCommodity] = useState<string | null>(null);
  const [pincodeInput, setPincodeInput] = useState<string>(userPincode || '');

  const [topMarketsData, setTopMarketsData] = useState<CommodityTopMarketsResponse | null>(null);
  const [loadingTopMarkets, setLoadingTopMarkets] = useState<boolean>(false);
  const [topMarketsError, setTopMarketsError] = useState<string | null>(null);

  const [metric, setMetric] = useState<ExplorerMetric>('modal_price');
  const [hiddenMarkets, setHiddenMarkets] = useState<Set<string>>(new Set());

  useEffect(() => {
    setPincodeInput(userPincode || '');
  }, [userPincode]);

  const activePincode = pincodeInput.trim().length === 6 ? pincodeInput.trim() : undefined;

  const loadCategories = async () => {
    try {
      setLoadingCategories(true);
      setCategoriesError(null);
      const data = await fetchCommodityCategories();
      setCategoriesData(data);

      const allCommodities = data.categories.flatMap((g) => g.commodities);
      const tomatoMatch = allCommodities.find((c) => c.toLowerCase() === 'tomato');
      const defaultCommodity = tomatoMatch || allCommodities[0] || null;
      if (defaultCommodity) {
        setSelectedCommodity((prev) => prev || defaultCommodity);
      }
    } catch {
      setCategoriesError(t('common.fetchError'));
    } finally {
      setLoadingCategories(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  useEffect(() => {
    if (!selectedCommodity) return;
    let cancelled = false;

    const loadTopMarkets = async () => {
      try {
        setLoadingTopMarkets(true);
        setTopMarketsError(null);
        const res = await fetchCommodityTopMarkets(selectedCommodity, activePincode);
        if (!cancelled) {
          setTopMarketsData(res);
          setHiddenMarkets(new Set());
        }
      } catch {
        if (!cancelled) {
          setTopMarketsError(t('common.fetchError'));
          setTopMarketsData(null);
        }
      } finally {
        if (!cancelled) {
          setLoadingTopMarkets(false);
        }
      }
    };

    loadTopMarkets();

    return () => {
      cancelled = true;
    };
  }, [selectedCommodity, activePincode]);

  const categoryOptions = useMemo(() => {
    if (!categoriesData) return [];
    const byName = new Map(categoriesData.categories.map((g) => [g.category, g.commodities]));
    const ordered: Array<{ category: string; commodities: string[] }> = [];

    for (const cat of STANDARD_CATEGORIES) {
      ordered.push({ category: cat, commodities: byName.get(cat) || [] });
    }
    for (const g of categoriesData.categories) {
      if (!STANDARD_CATEGORIES.includes(g.category)) {
        ordered.push({ category: g.category, commodities: g.commodities });
      }
    }
    return ordered;
  }, [categoriesData]);

  const commoditiesInCategory = useMemo(() => {
    if (!categoriesData) return [];
    if (selectedCategory === 'ALL') {
      const unique = new Set<string>();
      for (const group of categoriesData.categories) {
        for (const c of group.commodities) {
          unique.add(c);
        }
      }
      return Array.from(unique).sort((a, b) => a.localeCompare(b));
    }
    const found = categoryOptions.find((g) => g.category === selectedCategory);
    return found ? found.commodities : [];
  }, [categoriesData, categoryOptions, selectedCategory]);

  const handleCategoryChange = (newCategory: string) => {
    setSelectedCategory(newCategory);
    if (!categoriesData) return;

    const nextList =
      newCategory === 'ALL'
        ? Array.from(
            new Set(categoriesData.categories.flatMap((g) => g.commodities))
          ).sort((a, b) => a.localeCompare(b))
        : categoryOptions.find((g) => g.category === newCategory)?.commodities || [];

    if (nextList.length > 0 && (!selectedCommodity || !nextList.includes(selectedCommodity))) {
      const tomatoMatch = nextList.find((c) => c.toLowerCase() === 'tomato');
      setSelectedCommodity(tomatoMatch || nextList[0]);
    }
  };

  const { seriesMeta, seriesByKey, chartData, marketSummaryMap } = useMemo(() => {
    if (!topMarketsData) {
      return {
        seriesMeta: [] as TopMarketSeriesMeta[],
        seriesByKey: new Map<string, TopMarketSeriesMeta>(),
        chartData: [] as ExplorerChartRow[],
        marketSummaryMap: new Map<string, TopMarketSummary & { latestDay: CommodityTopMarketDayEntry | null }>(),
      };
    }

    const sortedSeries = [...topMarketsData.series].sort(
      (a, b) => parseDateMs(a.arrival_date) - parseDateMs(b.arrival_date) || a.arrival_date.localeCompare(b.arrival_date)
    );

    const dedupedSeries: typeof sortedSeries = [];
    const seenDates = new Set<string>();
    for (const point of sortedSeries) {
      if (seenDates.has(point.arrival_date)) continue;
      seenDates.add(point.arrival_date);
      dedupedSeries.push(point);
    }

    const metas: TopMarketSeriesMeta[] = topMarketsData.top_markets.map((m, idx) => {
      let latestDayEntry: CommodityTopMarketDayEntry | null = null;
      for (let i = dedupedSeries.length - 1; i >= 0; i--) {
        const entry = dedupedSeries[i].markets?.[m.market_name];
        if (entry) {
          latestDayEntry = entry;
          break;
        }
      }
      return {
        key: `apmc_${idx}`,
        marketName: m.market_name,
        district: m.district,
        color: EXPLORER_COLORS[idx % EXPLORER_COLORS.length],
        latestModalPrice: m.latest_modal_price,
        latestDayEntry,
      };
    });

    const keyMap = new Map<string, TopMarketSeriesMeta>();
    for (const meta of metas) {
      keyMap.set(meta.key, meta);
    }

    const rows: ExplorerChartRow[] = dedupedSeries.map((point) => {
      const details: Record<string, CommodityTopMarketDayEntry> = {};
      const row: ExplorerChartRow = {
        arrival_date: point.arrival_date,
        displayDate: formatShortDate(point.arrival_date),
        details,
      };

      for (const meta of metas) {
        const dayEntry = point.markets?.[meta.marketName];
        if (dayEntry) {
          details[meta.key] = dayEntry;
          const val = dayEntry[metric] ?? dayEntry.modal_price ?? dayEntry.max_price ?? dayEntry.min_price;
          if (val !== null && val !== undefined) {
            row[meta.key] = val;
          }
        }
      }

      return row;
    });

    const summaryLookup = new Map<
      string,
      TopMarketSummary & { latestDay: CommodityTopMarketDayEntry | null }
    >();
    topMarketsData.top_markets.forEach((m, idx) => {
      summaryLookup.set(m.market_name, {
        ...m,
        latestDay: metas[idx]?.latestDayEntry || null,
      });
    });

    return {
      seriesMeta: metas,
      seriesByKey: keyMap,
      chartData: rows,
      marketSummaryMap: summaryLookup,
    };
  }, [topMarketsData, metric]);

  const toggleMarketVisibility = (marketName: string) => {
    setHiddenMarkets((prev) => {
      const next = new Set(prev);
      if (next.has(marketName)) {
        next.delete(marketName);
      } else {
        next.add(marketName);
      }
      return next;
    });
  };

  if (loadingCategories) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-emerald-700 bg-white rounded-xl shadow-md border border-emerald-100">
        <Loader2 className="h-9 w-9 animate-spin mb-3" />
        <p className="text-sm font-medium">{t('crops.loadingCategories')}</p>
      </div>
    );
  }

  if (categoriesError) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-5 flex items-center justify-between gap-4 text-red-800">
        <div className="flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-red-600 flex-shrink-0" />
          <div className="text-sm">
            <strong className="font-semibold">{t('common.errorPrefix')} </strong>
            {categoriesError}
          </div>
        </div>
        <button
          type="button"
          onClick={loadCategories}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-900 rounded-lg text-xs font-semibold transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" /> {t('common.retry')}
        </button>
      </div>
    );
  }

  const handleHelperSelectCrop = (englishName: string) => {
    if (!categoriesData) return;
    const allComms = Array.from(new Set(categoriesData.categories.flatMap((g) => g.commodities)));
    const lower = englishName.toLowerCase();
    const match =
      allComms.find((c) => c.toLowerCase() === lower) ||
      allComms.find((c) => c.toLowerCase().includes(lower) || lower.includes(c.toLowerCase()));

    if (match) {
      if (!commoditiesInCategory.includes(match)) {
        setSelectedCategory('ALL');
      }
      setSelectedCommodity(match);
    }
  };

  const metricButtonLabel = (m: ExplorerMetric) => {
    if (m === 'modal_price') return t('crops.metricModal');
    if (m === 'min_price') return t('crops.metricMin');
    return t('crops.metricMax');
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Category & Searchable Commodity Selector Bar */}
      <div className="bg-white rounded-xl shadow-md border border-emerald-100 p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-bold text-gray-800 flex items-center gap-2">
            <Sprout className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600" />
            {t('crops.explorerTitle')}
          </h2>
          <span className="text-[11px] bg-emerald-50 text-emerald-800 px-2.5 py-0.5 rounded-full border border-emerald-200 font-medium">
            {t('crops.commoditiesCount', { count: categoriesData?.total_commodities ?? 0 })}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Category Dropdown */}
          <div>
            <label htmlFor="commodity-category-select" className="block text-[11px] font-semibold text-gray-600 uppercase tracking-wider mb-1">
              {t('crops.categoryLabel')}
            </label>
            <select
              id="commodity-category-select"
              aria-label={t('crops.categoryLabel')}
              value={selectedCategory}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg text-sm font-medium text-gray-800 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
            >
              <option value="ALL">
                {t('crops.allCategories', { count: categoriesData?.total_commodities ?? 0 })}
              </option>
              {categoryOptions.map((group) => (
                <option
                  key={group.category}
                  value={group.category}
                  disabled={group.commodities.length === 0}
                >
                  {group.category} ({group.commodities.length})
                </option>
              ))}
            </select>
          </div>

          {/* Commodity Dropdown */}
          <div>
            <label htmlFor="commodity-select" className="block text-[11px] font-semibold text-gray-600 uppercase tracking-wider mb-1">
              {t('crops.commodityLabel', { count: commoditiesInCategory.length })}
            </label>
            <select
              id="commodity-select"
              aria-label={t('crops.commodityLabel', { count: commoditiesInCategory.length })}
              value={selectedCommodity || ''}
              onChange={(e) => setSelectedCommodity(e.target.value || null)}
              disabled={commoditiesInCategory.length === 0}
              className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg text-sm font-semibold text-emerald-900 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 disabled:opacity-50"
            >
              {commoditiesInCategory.length === 0 ? (
                <option value="">{t('crops.noCommoditiesOption')}</option>
              ) : (
                commoditiesInCategory.map((comm) => (
                  <option key={comm} value={comm}>
                    {comm}
                  </option>
                ))
              )}
            </select>
            <CropSearchHint
              onSelectCrop={handleHelperSelectCrop}
              onAskAiAssistant={onOpenAiAssistant}
            />
          </div>
        </div>
      </div>

      {/* Selected Commodity 15-Day Top 5 APMC Trend Chart & Summary Table */}
      {selectedCommodity && (
        <div className="space-y-4 sm:space-y-5">
          <div className="bg-white rounded-xl shadow-md border border-gray-100 p-3 sm:p-5 space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-base font-bold text-gray-800 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                  {t('crops.trendTitle')} <span className="text-emerald-700">{topMarketsData?.commodity || selectedCommodity}</span>
                </h3>
                <p className="text-xs text-gray-500">
                  {t('crops.trendSubtitle', { count: topMarketsData?.dates.length ?? 15 })}
                </p>
              </div>

              <div className="flex bg-gray-100 p-0.5 rounded-lg text-xs font-medium">
                {(['modal_price', 'min_price', 'max_price'] as ExplorerMetric[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMetric(m)}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      metric === m
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {metricButtonLabel(m)}
                  </button>
                ))}
              </div>
            </div>

            {loadingTopMarkets ? (
              <div className="h-72 flex flex-col items-center justify-center text-emerald-700">
                <Loader2 className="h-8 w-8 animate-spin mb-2" />
                <p className="text-xs font-medium">{t('crops.loadingTrend', { commodity: selectedCommodity })}</p>
              </div>
            ) : topMarketsError ? (
              <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-2 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 text-red-600 flex-shrink-0" />
                <span>{topMarketsError}</span>
              </div>
            ) : chartData.length === 0 || seriesMeta.length === 0 ? (
              <div className="h-64 flex items-center justify-center bg-gray-50 rounded-lg border border-dashed border-gray-200 text-sm text-gray-500">
                {t('common.dataUnavailableSelection')}
              </div>
            ) : (
              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="displayDate" tick={{ fontSize: 11, fill: '#4b5563' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#4b5563' }}
                      tickFormatter={(val: number) => `₹${Number(val).toLocaleString('en-IN')}`}
                    />
                    <Tooltip content={<ExplorerChartTooltip seriesByKey={seriesByKey} />} />
                    <Legend
                      content={() => (
                        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-3 text-xs">
                          {seriesMeta.map((series) => {
                            const isHidden = hiddenMarkets.has(series.marketName);
                            return (
                              <button
                                key={series.key}
                                type="button"
                                onClick={() => toggleMarketVisibility(series.marketName)}
                                aria-pressed={!isHidden}
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border transition-all ${
                                  isHidden
                                    ? 'opacity-45 line-through border-gray-200 bg-gray-50 text-gray-500'
                                    : 'opacity-100 border-gray-200 bg-white text-gray-800 hover:bg-gray-50'
                                }`}
                              >
                                <span
                                  className="inline-block w-3 h-0.5 rounded flex-shrink-0"
                                  style={{ backgroundColor: series.color }}
                                />
                                <span className="font-semibold">{series.marketName}</span>
                                <span className="text-gray-500">
                                  ({formatInrQuintal(series.latestModalPrice)})
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    />
                    {seriesMeta.map((series) => (
                      <Line
                        key={series.key}
                        type="monotone"
                        dataKey={series.key}
                        name={series.marketName}
                        stroke={series.color}
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: series.color }}
                        activeDot={{ r: 6 }}
                        connectNulls
                        hide={hiddenMarkets.has(series.marketName)}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Nearby Best Selling Markets Within 100 km */}
          <div className="bg-white rounded-xl shadow-md border border-emerald-100 overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-emerald-600" />
                  {t('crops.nearbyTitle')}
                </h4>
                <p className="text-xs text-gray-500">
                  {t('crops.nearbySubtitle')}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="commodities-pincode-input" className="text-xs font-medium text-gray-600 whitespace-nowrap">
                  {t('crops.pincodeLabel')}
                </label>
                <div className="relative flex items-center">
                  <input
                    id="commodities-pincode-input"
                    type="text"
                    maxLength={6}
                    value={pincodeInput}
                    onChange={(e) => setPincodeInput(e.target.value.replace(/\D/g, ''))}
                    placeholder={t('crops.pincodePlaceholder')}
                    className="w-36 pl-3 pr-7 py-1.5 bg-gray-50 border border-gray-300 rounded-lg text-xs font-medium text-gray-800 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                  {pincodeInput && (
                    <button
                      type="button"
                      onClick={() => setPincodeInput('')}
                      aria-label={t('crops.clearPincode')}
                      title={t('crops.clearPincode')}
                      className="absolute right-1.5 p-0.5 text-gray-400 hover:text-gray-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {!activePincode ? (
              <div className="p-6 text-center text-sm text-gray-600 bg-gray-50/70">
                {t('crops.enterPincodePrompt')}
              </div>
            ) : loadingTopMarkets ? (
              <div className="p-6 flex items-center justify-center gap-2 text-xs text-emerald-700">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('crops.checkingNearby', { pincode: activePincode })}
              </div>
            ) : topMarketsError ? (
              <div className="p-4 m-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 text-red-600 flex-shrink-0" />
                <span>{topMarketsError}</span>
              </div>
            ) : !topMarketsData?.nearby_best_markets || topMarketsData.nearby_best_markets.length === 0 ? (
              <div className="p-6 text-center text-sm text-gray-600 bg-gray-50/70">
                {t('common.dataUnavailableSelection')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                      <th className="py-3 px-4 font-semibold">{t('crops.colMarket')}</th>
                      <th className="py-3 px-4 font-semibold">{t('crops.colDistrict')}</th>
                      <th className="py-3 px-4 font-semibold">{t('crops.colDistanceKm')}</th>
                      <th className="py-3 px-4 font-semibold">{t('crops.colLatestDate')}</th>
                      <th className="py-3 px-4 font-semibold text-right">{t('crops.colMinPrice')}</th>
                      <th className="py-3 px-4 font-semibold text-right">{t('crops.colMaxPrice')}</th>
                      <th className="py-3 px-4 font-semibold text-right">{t('crops.colModalQuintal')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {topMarketsData.nearby_best_markets.map((item, idx) => (
                      <tr key={`${item.market}-${idx}`} className="hover:bg-emerald-50/40 transition-colors">
                        <td className="py-3 px-4 font-semibold text-gray-900">
                          {item.market}
                        </td>
                        <td className="py-3 px-4 text-gray-600 text-xs">
                          {item.district || '-'}
                        </td>
                        <td className="py-3 px-4 font-semibold text-emerald-700">
                          {item.distance_km != null ? `${Number(item.distance_km).toFixed(1)} km` : '-'}
                        </td>
                        <td className="py-3 px-4 text-xs text-gray-500">
                          {item.latest_arrival_date || '-'}
                        </td>
                        <td className="py-3 px-4 text-right text-gray-700">
                          {item.min_price != null ? `₹${item.min_price.toLocaleString('en-IN')}` : '-'}
                        </td>
                        <td className="py-3 px-4 text-right text-gray-700">
                          {item.max_price != null ? `₹${item.max_price.toLocaleString('en-IN')}` : '-'}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-700">
                          {item.modal_price != null ? `₹${item.modal_price.toLocaleString('en-IN')}` : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Compact Summary Table of Top 5 APMC Markets */}
          {!loadingTopMarkets && topMarketsData && topMarketsData.top_markets.length > 0 && (
            <div className="bg-white rounded-xl shadow-md border border-gray-100 overflow-hidden">
              <div className="p-4 border-b border-gray-100 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-emerald-600" />
                    {t('crops.summaryTitle', { commodity: topMarketsData.commodity })}
                  </h4>
                  <p className="text-xs text-gray-500">
                    {t('crops.summarySubtitle')}
                  </p>
                </div>
                <span className="text-xs bg-emerald-50 text-emerald-800 px-2.5 py-1 rounded-full font-medium border border-emerald-200">
                  {t('crops.dayWindow', { count: topMarketsData.dates.length })}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                      <th className="py-3 px-4 font-semibold">{t('crops.colMarket')}</th>
                      <th className="py-3 px-4 font-semibold">{t('crops.colDistrict')}</th>
                      <th className="py-3 px-4 font-semibold text-right">{t('crops.colLatestMin')}</th>
                      <th className="py-3 px-4 font-semibold text-right">{t('crops.colLatestModal')}</th>
                      <th className="py-3 px-4 font-semibold text-right">{t('crops.colLatestMax')}</th>
                      <th className="py-3 px-4 font-semibold text-center">{t('crops.colReportingDays')}</th>
                      <th className="py-3 px-4 font-semibold">{t('crops.colLatestDate')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {seriesMeta.map((series, idx) => {
                      const summary = marketSummaryMap.get(series.marketName);
                      const latestDay = summary?.latestDay;
                      const minVal = latestDay?.min_price ?? null;
                      const maxVal = latestDay?.max_price ?? null;
                      const modalVal = latestDay?.modal_price ?? summary?.latest_modal_price ?? null;

                      return (
                        <tr key={series.marketName} className="hover:bg-emerald-50/40 transition-colors">
                          <td className="py-3 px-4 font-semibold text-gray-900">
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-gray-400 font-medium w-4">#{idx + 1}</span>
                              <span
                                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                style={{ backgroundColor: series.color }}
                              />
                              <span>{series.marketName}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-gray-600 text-xs">
                            {summary?.district || '-'}
                          </td>
                          <td className="py-3 px-4 text-right text-gray-700">
                            {minVal != null ? `₹${minVal.toLocaleString('en-IN')}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-emerald-700">
                            {modalVal != null ? `₹${modalVal.toLocaleString('en-IN')}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-right text-gray-700">
                            {maxVal != null ? `₹${maxVal.toLocaleString('en-IN')}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-center text-xs text-gray-600">
                            {summary?.reporting_days ?? 0} / {topMarketsData.dates.length}
                          </td>
                          <td className="py-3 px-4 text-xs text-gray-500">
                            {summary?.latest_arrival_date || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
