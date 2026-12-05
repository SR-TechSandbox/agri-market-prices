import React, { useEffect, useMemo, useState } from 'react';
import { CommodityComparisonResponse, PriceComparisonItem } from '../types';
import { fetchCommodityComparison } from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import {
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  MapPin,
  Building2,
  Calendar,
  Plus,
  X,
  RotateCcw,
  Loader2,
  BarChart2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

interface CommodityComparisonViewProps {
  data: CommodityComparisonResponse;
  onBack: () => void;
}

type PriceMetric = 'modal_price' | 'min_price' | 'max_price';

interface MarketOption {
  market_name: string;
  district_name: string;
  distance_km: number;
}

interface ComparedMarketEntry {
  marketName: string;
  color: string;
}

interface ChartSeries {
  key: string;
  marketName: string;
  label: string;
  distanceKm: number | null;
  color: string;
  isPrimary: boolean;
}

interface TooltipPayloadEntry {
  dataKey?: string | number;
  name?: string;
  value?: number;
  color?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
  metricLabel: string;
  seriesByKey: Map<string, ChartSeries>;
}

const SERIES_COLORS = [
  '#059669', // Primary - Emerald
  '#2563eb', // Blue
  '#d97706', // Amber
  '#dc2626', // Red
  '#7c3aed', // Violet
  '#0891b2', // Cyan
  '#db2777', // Pink
  '#ea580c', // Orange
  '#4f46e5', // Indigo
  '#65a30d', // Lime
];

const DAY_OPTIONS = [7, 14, 30, 60];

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

function parseArrivalDateMs(dateStr: string): number {
  const trimmed = dateStr.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const dmyMatch = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    return Date.UTC(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
}

function formatDistanceKm(distanceKm?: number | null): string {
  if (distanceKm === null || distanceKm === undefined || Number.isNaN(Number(distanceKm))) {
    return '-';
  }
  return `${Number(distanceKm).toFixed(1)} km`;
}

function getMetricValue(item: PriceComparisonItem, metric: PriceMetric): number | null {
  if (metric === 'modal_price') {
    const val = item.modal_price ?? item.max_price ?? item.min_price;
    return val != null ? val : null;
  }
  const val = item[metric];
  return val != null ? val : null;
}

const CustomComparisonTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  label,
  metricLabel,
  seriesByKey,
}) => {
  const { t } = useLanguage();
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="bg-white/95 backdrop-blur-sm border border-gray-200 rounded-xl shadow-lg p-3 text-xs min-w-[230px]">
      <div className="font-semibold text-gray-800 pb-1.5 mb-2 border-b border-gray-100 flex items-center justify-between gap-3">
        <span>{label}</span>
        <span className="text-[11px] font-medium text-gray-500">{metricLabel}</span>
      </div>
      <div className="space-y-1.5">
        {payload.map((entry, idx) => {
          const series = seriesByKey.get(String(entry.dataKey ?? ''));
          const val = entry.value;
          const distText = formatDistanceKm(series?.distanceKm);
          return (
            <div key={`${entry.dataKey ?? idx}`} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: series?.color || entry.color || '#059669' }}
                />
                <span className="text-gray-700 font-medium truncate">{series?.label || entry.name}</span>
                <span className="text-[10px] text-gray-500 whitespace-nowrap">({distText})</span>
              </div>
              <div className="font-bold text-gray-900 whitespace-nowrap">
                {val != null ? `₹${Number(val).toLocaleString('en-IN')}${t('crops.quintalUnit')}` : '-'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CommodityComparisonView: React.FC<CommodityComparisonViewProps> = ({ data, onBack }) => {
  const { t } = useLanguage();
  const { commodity, pincode, prices, highest_price, lowest_price } = data;

  const [daysWindow, setDaysWindow] = useState<number>(30);
  const [selectedMetric, setSelectedMetric] = useState<PriceMetric>('modal_price');
  const [historyPrices, setHistoryPrices] = useState<PriceComparisonItem[]>(prices);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [comparedMarkets, setComparedMarkets] = useState<ComparedMarketEntry[]>([]);

  useEffect(() => {
    setHistoryPrices(prices);
    setHistoryError(null);
    setComparedMarkets([]);
  }, [commodity, pincode, prices]);

  useEffect(() => {
    let cancelled = false;

    const loadHistory = async () => {
      try {
        setLoadingHistory(true);
        setHistoryError(null);
        const res = await fetchCommodityComparison(commodity, pincode, daysWindow);
        if (!cancelled && res && Array.isArray(res.prices)) {
          setHistoryPrices(res.prices);
        }
      } catch {
        if (!cancelled) {
          setHistoryError('Could not fetch price data right now. Please try again in a moment.');
        }
      } finally {
        if (!cancelled) {
          setLoadingHistory(false);
        }
      }
    };

    loadHistory();

    return () => {
      cancelled = true;
    };
  }, [commodity, pincode, daysWindow]);

  const availableMarkets = useMemo<MarketOption[]>(() => {
    const map = new Map<string, MarketOption>();
    const combined = [...prices, ...historyPrices];

    for (const item of combined) {
      const existing = map.get(item.market_name);
      if (!existing || item.distance_km < existing.distance_km) {
        map.set(item.market_name, {
          market_name: item.market_name,
          district_name: item.district_name,
          distance_km: item.distance_km,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.distance_km - b.distance_km);
  }, [prices, historyPrices]);

  const primaryMarket = useMemo<MarketOption | null>(() => {
    if (prices.length > 0) {
      const firstName = prices[0].market_name;
      return (
        availableMarkets.find((m) => m.market_name === firstName) || {
          market_name: prices[0].market_name,
          district_name: prices[0].district_name,
          distance_km: prices[0].distance_km,
        }
      );
    }
    return availableMarkets[0] || null;
  }, [prices, availableMarkets]);

  const addableMarkets = useMemo<MarketOption[]>(() => {
    const selectedSet = new Set<string>(comparedMarkets.map((m) => m.marketName));
    if (primaryMarket) {
      selectedSet.add(primaryMarket.market_name);
    }
    return availableMarkets.filter((m) => !selectedSet.has(m.market_name));
  }, [availableMarkets, comparedMarkets, primaryMarket]);

  const metricShortLabel = (metric: PriceMetric) => {
    if (metric === 'min_price') return t('crops.metricMin');
    if (metric === 'max_price') return t('crops.metricMax');
    return t('crops.metricModal');
  };

  const metricFullLabel = (metric: PriceMetric) => {
    if (metric === 'min_price') return t('comparison.metricMinFull');
    if (metric === 'max_price') return t('comparison.metricMaxFull');
    return t('comparison.metricModalFull');
  };

  const selectedSeries = useMemo<ChartSeries[]>(() => {
    const series: ChartSeries[] = [];
    if (primaryMarket) {
      series.push({
        key: 'apmc_0',
        marketName: primaryMarket.market_name,
        label: `${primaryMarket.market_name} (${t('comparison.primary')})`,
        distanceKm: primaryMarket.distance_km ?? null,
        color: SERIES_COLORS[0],
        isPrimary: true,
      });
    }

    comparedMarkets.forEach((entry, idx) => {
      const info = availableMarkets.find((m) => m.market_name === entry.marketName);
      series.push({
        key: `apmc_${idx + 1}`,
        marketName: entry.marketName,
        label: entry.marketName,
        distanceKm: info?.distance_km ?? null,
        color: entry.color,
        isPrimary: false,
      });
    });

    return series;
  }, [primaryMarket, comparedMarkets, availableMarkets, t]);

  const seriesByKey = useMemo<Map<string, ChartSeries>>(() => {
    const map = new Map<string, ChartSeries>();
    for (const s of selectedSeries) {
      map.set(s.key, s);
    }
    return map;
  }, [selectedSeries]);

  const marketColorLookup = useMemo<Map<string, string>>(() => {
    const lookup = new Map<string, string>();
    for (const s of selectedSeries) {
      lookup.set(s.marketName, s.color);
    }
    return lookup;
  }, [selectedSeries]);

  const chartData = useMemo(() => {
    if (selectedSeries.length === 0) return [];

    const selectedMarketNames = new Set(selectedSeries.map((s) => s.marketName));
    const byDate = new Map<string, Map<string, number[]>>();

    for (const item of historyPrices) {
      if (!selectedMarketNames.has(item.market_name)) continue;
      const val = getMetricValue(item, selectedMetric);
      if (val == null) continue;

      let marketMap = byDate.get(item.arrival_date);
      if (!marketMap) {
        marketMap = new Map<string, number[]>();
        byDate.set(item.arrival_date, marketMap);
      }
      const list = marketMap.get(item.market_name) || [];
      list.push(val);
      marketMap.set(item.market_name, list);
    }

    const sortedDates = Array.from(byDate.keys()).sort(
      (a, b) => parseArrivalDateMs(a) - parseArrivalDateMs(b) || a.localeCompare(b)
    );

    return sortedDates.map((arrivalDate) => {
      const marketMap = byDate.get(arrivalDate)!;
      const row: Record<string, string | number> = {
        arrival_date: arrivalDate,
        displayDate: formatShortDate(arrivalDate),
      };

      for (const s of selectedSeries) {
        const vals = marketMap.get(s.marketName);
        if (vals && vals.length > 0) {
          const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
          row[s.key] = Math.round(avg * 100) / 100;
        }
      }

      return row;
    });
  }, [historyPrices, selectedSeries, selectedMetric]);

  const handleAddMarket = (marketName: string) => {
    if (!marketName) return;
    if (primaryMarket && marketName === primaryMarket.market_name) return;
    if (comparedMarkets.some((m) => m.marketName === marketName)) return;

    const secondaryPalette = SERIES_COLORS.slice(1);
    const usedColors = new Set(comparedMarkets.map((m) => m.color));
    const nextColor =
      secondaryPalette.find((c) => !usedColors.has(c)) ||
      secondaryPalette[comparedMarkets.length % secondaryPalette.length];

    setComparedMarkets((prev) => [...prev, { marketName, color: nextColor }]);
  };

  const handleRemoveMarket = (marketName: string) => {
    setComparedMarkets((prev) => prev.filter((m) => m.marketName !== marketName));
  };

  const handleClearCompared = () => {
    setComparedMarkets([]);
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Back Button */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white rounded-xl shadow-md p-4 sm:p-5 border border-emerald-100">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="px-3 py-2 bg-gray-100 hover:bg-emerald-100 hover:text-emerald-800 text-gray-700 rounded-lg transition-colors inline-flex items-center gap-1.5 text-xs font-medium leading-snug break-words"
          >
            <ArrowLeft className="h-4 w-4 flex-shrink-0" />
            <span>{t('comparison.backToDashboard')}</span>
          </button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-gray-800 flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-snug">
              <span>{t('comparison.statewideTitle')}</span>
              <span className="text-emerald-700">{commodity}</span>
            </h2>
            <p className="text-xs text-gray-500 leading-snug">
              {t('comparison.orderedByPincode')} <strong>{pincode}</strong>
            </p>
          </div>
        </div>
        <div className="text-xs bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-lg border border-emerald-200 font-medium leading-snug">
          {t('comparison.totalMarkets')} {prices.length}
        </div>
      </div>

      {/* Highest & Lowest Highlight Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Highest Price Card */}
        {highest_price ? (
          <div className="bg-gradient-to-br from-red-50 to-orange-50 rounded-xl shadow-md p-5 border border-red-200 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800 leading-snug">
                  <TrendingUp className="h-3.5 w-3.5 flex-shrink-0" />
                  <span>{t('comparison.highestRecorded')}</span>
                </span>
                <span className="text-xs text-gray-500 flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> {highest_price.arrival_date}
                </span>
              </div>
              <div className="text-3xl font-extrabold text-red-700 mt-2">
                ₹{highest_price.price.toLocaleString('en-IN')} <span className="text-xs font-normal text-gray-600">{t('comparison.perQuintal')}</span>
              </div>
              <div className="text-xs text-gray-600 mt-1">₹{(highest_price.price / 100).toFixed(2)} {t('dashboard.perKgSuffix')}</div>
            </div>

            <div className="mt-4 pt-3 border-t border-red-200/60 flex items-center gap-2 text-gray-800">
              <Building2 className="h-4 w-4 text-red-600 flex-shrink-0" />
              <div>
                <span className="font-semibold">{highest_price.market_name}</span>
                <span className="text-xs text-gray-500 block">{t('dashboard.district')}: {highest_price.district_name} {highest_price.variety ? `• ${t('dashboard.varietyPrefix')} ${highest_price.variety}` : ''}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-gray-50 rounded-xl p-5 border border-gray-200 text-gray-500 text-sm flex items-center justify-center">
            {t('common.dataUnavailableSelection')}
          </div>
        )}

        {/* Lowest Price Card */}
        {lowest_price ? (
          <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-xl shadow-md p-5 border border-emerald-200 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 leading-snug">
                  <TrendingDown className="h-3.5 w-3.5 flex-shrink-0" />
                  <span>{t('comparison.lowestRecorded')}</span>
                </span>
                <span className="text-xs text-gray-500 flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> {lowest_price.arrival_date}
                </span>
              </div>
              <div className="text-3xl font-extrabold text-emerald-700 mt-2">
                ₹{lowest_price.price.toLocaleString('en-IN')} <span className="text-xs font-normal text-gray-600">{t('comparison.perQuintal')}</span>
              </div>
              <div className="text-xs text-gray-600 mt-1">₹{(lowest_price.price / 100).toFixed(2)} {t('dashboard.perKgSuffix')}</div>
            </div>

            <div className="mt-4 pt-3 border-t border-emerald-200/60 flex items-center gap-2 text-gray-800">
              <Building2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
              <div>
                <span className="font-semibold">{lowest_price.market_name}</span>
                <span className="text-xs text-gray-500 block">{t('dashboard.district')}: {lowest_price.district_name} {lowest_price.variety ? `• ${t('dashboard.varietyPrefix')} ${lowest_price.variety}` : ''}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-gray-50 rounded-xl p-5 border border-gray-200 text-gray-500 text-sm flex items-center justify-center">
            {t('common.dataUnavailableSelection')}
          </div>
        )}
      </div>

      {/* Multi-APMC Price Comparison Chart & Market Selector */}
      <div className="bg-white rounded-xl shadow-md border border-gray-100 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pb-3 border-b border-gray-100">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-gray-800 flex flex-wrap items-center gap-2 leading-snug">
              <BarChart2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
              <span>{t('comparison.chartTitle')} ({commodity})</span>
            </h3>
            <p className="text-xs text-gray-500 leading-snug">
              {t('comparison.chartSubtitle', { metric: metricFullLabel(selectedMetric).toLowerCase() })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Metric Toggle */}
            <div className="flex flex-wrap bg-gray-100 p-0.5 rounded-lg text-xs font-medium">
              {(['modal_price', 'min_price', 'max_price'] as PriceMetric[]).map((metric) => (
                <button
                  key={metric}
                  type="button"
                  onClick={() => setSelectedMetric(metric)}
                  className={`px-2.5 py-1 rounded-md transition-colors leading-snug ${
                    selectedMetric === metric
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {metricShortLabel(metric)}
                </button>
              ))}
            </div>

            {/* Days Window Selector */}
            <div className="flex flex-wrap bg-gray-100 p-0.5 rounded-lg text-xs font-medium">
              {DAY_OPTIONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setDaysWindow(days)}
                  className={`px-2.5 py-1 rounded-md transition-colors leading-snug whitespace-nowrap ${
                    daysWindow === days
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {t('comparison.daysShort', { days })}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* APMC Selector Dropdown + Chips + Clear Action */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <label htmlFor="add-apmc-select" className="sr-only">
                {t('comparison.addApmcLabel')}
              </label>
              <div className="relative flex items-center">
                <Plus className="h-4 w-4 text-emerald-600 absolute left-3 pointer-events-none" />
                <select
                  id="add-apmc-select"
                  aria-label={t('comparison.addApmcLabel')}
                  value=""
                  onChange={(e) => handleAddMarket(e.target.value)}
                  disabled={addableMarkets.length === 0}
                  className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-300 rounded-lg text-sm text-gray-800 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 disabled:opacity-50"
                >
                  <option value="">
                    {addableMarkets.length === 0
                      ? t('comparison.allSelected')
                      : t('comparison.addApmcPlaceholder')}
                  </option>
                  {addableMarkets.map((m) => (
                    <option key={m.market_name} value={m.market_name}>
                      {m.market_name} ({m.district_name} • {formatDistanceKm(m.distance_km)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {comparedMarkets.length > 0 && (
              <button
                type="button"
                onClick={handleClearCompared}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-red-50 hover:text-red-700 border border-gray-200 hover:border-red-200 rounded-lg transition-colors self-start sm:self-auto leading-snug"
              >
                <RotateCcw className="h-3.5 w-3.5 flex-shrink-0" />
                <span>{t('comparison.clear')} ({comparedMarkets.length})</span>
              </button>
            )}
          </div>

          {/* Selected APMC Chips */}
          {selectedSeries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {selectedSeries.map((series) => {
                const marketInfo = availableMarkets.find((m) => m.market_name === series.marketName);
                return (
                  <div
                    key={series.marketName}
                    className={`inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border max-w-full leading-snug ${
                      series.isPrimary
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-gray-50 border-gray-200 text-gray-800'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: series.color }}
                    />
                    <span className="font-semibold break-words">{series.marketName}</span>
                    {marketInfo && (
                      <span className="text-[11px] text-gray-500">
                        {formatDistanceKm(marketInfo.distance_km)}
                      </span>
                    )}
                    {series.isPrimary ? (
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-emerald-600 text-white rounded-full leading-snug">
                        {t('comparison.primary')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRemoveMarket(series.marketName)}
                        aria-label={t('comparison.removeMarket', { market: series.marketName })}
                        title={t('comparison.removeMarket', { market: series.marketName })}
                        className="p-0.5 rounded-full text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Chart Body */}
        <div className="relative h-72 w-full pt-2">
          {loadingHistory && (
            <div className="absolute top-2 right-2 z-10 inline-flex items-center gap-1.5 bg-white/90 border border-gray-200 px-2.5 py-1 rounded-full text-[11px] text-gray-600 shadow-sm">
              <Loader2 className="h-3 w-3 animate-spin text-emerald-600" />
              {t('comparison.updatingHistory')}
            </div>
          )}

          {historyError ? (
            <div className="h-full flex items-center justify-center bg-red-50 rounded-lg border border-red-200 px-4 text-sm text-red-800 text-center">
              {t('common.fetchError')}
            </div>
          ) : chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center bg-gray-50 rounded-lg border border-dashed border-gray-200 text-sm text-gray-500">
              {t('common.dataUnavailableSelection')}
            </div>
          ) : chartData.length === 1 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="displayDate" tick={{ fontSize: 11, fill: '#4b5563' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#4b5563' }}
                  tickFormatter={(val: number) => `₹${val.toLocaleString('en-IN')}`}
                />
                <Tooltip
                  content={
                    <CustomComparisonTooltip
                      metricLabel={`${metricFullLabel(selectedMetric)} (₹${t('crops.quintalUnit')})`}
                      seriesByKey={seriesByKey}
                    />
                  }
                />
                <Legend
                  content={() => (
                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-2 text-xs">
                      {selectedSeries.map((series) => {
                        const latestRow = [...chartData].reverse().find((r) => r[series.key] != null);
                        const latestVal = latestRow ? latestRow[series.key] : null;
                        return (
                          <div key={series.key} className="inline-flex items-center gap-1.5 text-gray-700">
                            <span
                              className="inline-block w-3 h-3 rounded-sm flex-shrink-0"
                              style={{ backgroundColor: series.color }}
                            />
                            <span className="font-semibold">{series.label}</span>
                            <span className="text-gray-500">• {formatDistanceKm(series.distanceKm)}</span>
                            <span className="font-medium text-gray-900">
                              • {latestVal != null ? `₹${Number(latestVal).toLocaleString('en-IN')}${t('crops.quintalUnit')}` : '-'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                />
                {selectedSeries.map((series) => (
                  <Bar
                    key={series.key}
                    dataKey={series.key}
                    name={series.label}
                    fill={series.color}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={56}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="displayDate" tick={{ fontSize: 11, fill: '#4b5563' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#4b5563' }}
                  tickFormatter={(val: number) => `₹${val.toLocaleString('en-IN')}`}
                />
                <Tooltip
                  content={
                    <CustomComparisonTooltip
                      metricLabel={`${metricFullLabel(selectedMetric)} (₹${t('crops.quintalUnit')})`}
                      seriesByKey={seriesByKey}
                    />
                  }
                />
                <Legend
                  content={() => (
                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-2 text-xs">
                      {selectedSeries.map((series) => {
                        const latestRow = [...chartData].reverse().find((r) => r[series.key] != null);
                        const latestVal = latestRow ? latestRow[series.key] : null;
                        return (
                          <div key={series.key} className="inline-flex items-center gap-1.5 text-gray-700">
                            <span
                              className="inline-block w-3 h-3 rounded-sm flex-shrink-0"
                              style={{ backgroundColor: series.color }}
                            />
                            <span className="font-semibold">{series.label}</span>
                            <span className="text-gray-500">• {formatDistanceKm(series.distanceKm)}</span>
                            <span className="font-medium text-gray-900">
                              • {latestVal != null ? `₹${Number(latestVal).toLocaleString('en-IN')}${t('crops.quintalUnit')}` : '-'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                />
                {selectedSeries.map((series) => (
                  <Line
                    key={series.key}
                    type="monotone"
                    dataKey={series.key}
                    name={series.label}
                    stroke={series.color}
                    strokeWidth={series.isPrimary ? 3 : 2}
                    dot={{ r: 4, fill: series.color }}
                    activeDot={{ r: 6 }}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Nearest-to-Farthest Price Table */}
      <div className="bg-white rounded-xl shadow-md border border-gray-100 overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <h3 className="text-base font-semibold text-gray-800">{t('comparison.tableTitle')}</h3>
          <p className="text-xs text-gray-500">{t('comparison.tableSubtitle')}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                <th className="py-3 px-4 font-semibold">{t('dashboard.distance')}</th>
                <th className="py-3 px-4 font-semibold">{t('crops.colMarket')}</th>
                <th className="py-3 px-4 font-semibold">{t('dashboard.district')}</th>
                <th className="py-3 px-4 font-semibold">{t('comparison.colVarietyGrade')}</th>
                <th className="py-3 px-4 font-semibold text-right">{t('dashboard.colMinPrice')}</th>
                <th className="py-3 px-4 font-semibold text-right">{t('dashboard.colModalPrice')}</th>
                <th className="py-3 px-4 font-semibold text-right">{t('dashboard.colMaxPrice')}</th>
                <th className="py-3 px-4 font-semibold">{t('dashboard.arrivalDate')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {prices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-gray-500">
                    {t('common.dataUnavailableSelection')}
                  </td>
                </tr>
              ) : (
                prices.map((item, idx) => {
                  const seriesColor = marketColorLookup.get(item.market_name);
                  return (
                    <tr
                      key={idx}
                      className={`hover:bg-emerald-50/40 transition-colors ${
                        seriesColor ? 'bg-emerald-50/20' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-bold text-emerald-700 flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-emerald-600" /> {formatDistanceKm(item.distance_km)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-gray-900">
                        <div className="flex items-center gap-2">
                          {seriesColor && (
                            <span
                              className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                              style={{ backgroundColor: seriesColor }}
                            />
                          )}
                          <span>{item.market_name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-gray-600 text-xs">
                        {item.district_name}
                      </td>
                      <td className="py-3 px-4 text-gray-500 text-xs">
                        {item.variety || '-'} {item.grade ? `(${item.grade})` : ''}
                      </td>
                      <td className="py-3 px-4 text-right text-gray-700">
                        ₹{item.min_price != null ? item.min_price.toLocaleString('en-IN') : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-800">
                        ₹{item.modal_price != null ? item.modal_price.toLocaleString('en-IN') : '-'}
                      </td>
                      <td className="py-3 px-4 text-right text-gray-700">
                        ₹{item.max_price != null ? item.max_price.toLocaleString('en-IN') : '-'}
                      </td>
                      <td className="py-3 px-4 text-xs text-gray-500">
                        {item.arrival_date}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
