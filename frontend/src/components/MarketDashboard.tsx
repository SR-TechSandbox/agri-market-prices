import React, { useState } from 'react';
import { DashboardResponse } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { CropSearchHint } from './CropNameHelperModal';
import { Building2, Calendar, MapPin, Search, ArrowUpDown, ExternalLink, TrendingUp, DollarSign } from 'lucide-react';

interface MarketDashboardProps {
  data: DashboardResponse;
  onSelectCommodity: (commodity: string) => void;
  onSelectDate: (date: string) => void;
  onOpenAiAssistant?: () => void;
}

export const MarketDashboard: React.FC<MarketDashboardProps> = ({ data, onSelectCommodity, onSelectDate, onOpenAiAssistant }) => {
  const { t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<'commodity' | 'modal_price' | 'max_price'>('commodity');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  const { resolved_market, arrival_date, earliest_date, latest_date, available_arrival_dates, prices, available_commodities } = data;

  const minSelectableDate =
    earliest_date ||
    (available_arrival_dates && available_arrival_dates.length > 0
      ? available_arrival_dates[available_arrival_dates.length - 1]
      : arrival_date);
  const maxSelectableDate =
    latest_date ||
    (available_arrival_dates && available_arrival_dates.length > 0
      ? available_arrival_dates[0]
      : arrival_date);

  const filteredPrices = prices.filter(p => 
    p.commodity.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (p.variety && p.variety.toLowerCase().includes(searchQuery.toLowerCase())) ||
    (p.grade && p.grade.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const sortedPrices = [...filteredPrices].sort((a, b) => {
    let valA = a[sortField] ?? 0;
    let valB = b[sortField] ?? 0;
    if (typeof valA === 'string' && typeof valB === 'string') {
      return sortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
    }
    return sortDirection === 'asc' ? (valA > valB ? 1 : -1) : (valA < valB ? 1 : -1);
  });

  const toggleSort = (field: 'commodity' | 'modal_price' | 'max_price') => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
      {/* Left/Main Section: APMC Prices (3 Cols) */}
      <div className="lg:col-span-3 space-y-6">
        {/* Market Info Banner */}
        <div className="bg-gradient-to-r from-emerald-700 to-teal-800 rounded-xl shadow-lg p-3 sm:p-6 text-white">
          <div className="flex flex-wrap md:flex-nowrap justify-between items-start md:items-center gap-3 sm:gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-emerald-200 text-[11px] sm:text-xs font-semibold uppercase tracking-wider mb-0.5 sm:mb-1">
                <Building2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 flex-shrink-0" /> {t('dashboard.apmcMarket')}
              </div>
              <h2 className="text-lg sm:text-2xl font-bold leading-tight">{resolved_market.market_name}</h2>
              <p className="text-xs sm:text-sm text-emerald-100 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1">
                <span>{t('dashboard.district')}: <strong className="text-white">{resolved_market.district_name}</strong></span>
                {resolved_market.pincode && <span>• {t('dashboard.pincode')}: <strong className="text-white">{resolved_market.pincode}</strong></span>}
              </p>
            </div>
            
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full md:w-auto">
              <div className="bg-emerald-900/60 border border-emerald-600/50 rounded-lg px-3 py-1.5 sm:px-4 sm:py-2.5 text-center">
                <div className="text-[11px] sm:text-xs text-emerald-200 flex items-center justify-center gap-1">
                  <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> {t('dashboard.distance')}
                </div>
                <div className="text-sm sm:text-lg font-bold">{resolved_market.distance_km} km</div>
              </div>

              <div className="bg-emerald-900/60 border border-emerald-600/50 rounded-lg px-3 py-1.5 sm:px-4 sm:py-2 text-center">
                <div className="text-[11px] sm:text-xs text-emerald-200 flex items-center justify-center gap-1 mb-0.5 sm:mb-1">
                  <Calendar className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> {t('dashboard.arrivalDate')}
                </div>
                <input
                  type="date"
                  aria-label={t('dashboard.arrivalDate')}
                  value={arrival_date}
                  min={minSelectableDate}
                  max={maxSelectableDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      onSelectDate(e.target.value);
                    }
                  }}
                  className="bg-emerald-950 border border-emerald-500 rounded px-2 py-0.5 sm:py-1 text-xs sm:text-sm font-bold text-white focus:outline-none focus:ring-1 focus:ring-emerald-300 [color-scheme:dark] min-w-[130px]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Non-English Search Hint Strip */}
        <CropSearchHint
          variant="banner"
          onSelectCrop={(englishName) => setSearchQuery(englishName)}
          onAskAiAssistant={onOpenAiAssistant}
        />

        {/* Price Table Container */}
        <div className="bg-white rounded-xl shadow-md border border-gray-100 overflow-hidden">
          <div className="p-3 sm:p-4 border-b border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h3 className="text-base font-semibold text-gray-800">{t('dashboard.commodityPrices')}</h3>
              <p className="text-xs text-gray-500">{t('dashboard.priceUnits')}</p>
            </div>
            
            <div className="relative w-full sm:w-72">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                <Search className="h-4 w-4" />
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('dashboard.searchPlaceholder')}
                className="w-full pl-9 pr-4 py-1.5 bg-gray-50 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="sm:hidden px-3 py-1.5 bg-emerald-50/70 border-b border-emerald-100 text-[11px] font-medium text-emerald-700 flex items-center justify-end">
            {t('dashboard.swipeHint')}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                  <th 
                    onClick={() => toggleSort('commodity')}
                    className="py-3 px-3 sm:px-4 font-semibold cursor-pointer hover:bg-gray-100 transition-colors"
                  >
                    <div className="flex items-center gap-1">
                      {t('dashboard.colCommodity')} <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th 
                    onClick={() => toggleSort('modal_price')}
                    className="py-3 px-3 sm:px-4 font-semibold text-right cursor-pointer hover:bg-gray-100 transition-colors whitespace-nowrap"
                  >
                    <div className="flex items-center justify-end gap-1">
                      {t('dashboard.colModalPrice')} <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th className="py-3 px-3 sm:px-4 font-semibold text-right whitespace-nowrap">{t('dashboard.colMinPrice')}</th>
                  <th 
                    onClick={() => toggleSort('max_price')}
                    className="py-3 px-3 sm:px-4 font-semibold text-right cursor-pointer hover:bg-gray-100 transition-colors whitespace-nowrap"
                  >
                    <div className="flex items-center justify-end gap-1">
                      {t('dashboard.colMaxPrice')} <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th className="py-3 px-3 sm:px-4 font-semibold">{t('dashboard.colGrade')}</th>
                  <th className="py-3 px-3 sm:px-4 font-center text-center">{t('dashboard.colCompare')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {prices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center">
                      <div className="max-w-md mx-auto space-y-2">
                        <p className="text-sm font-medium text-gray-700">
                          {t('dashboard.emptyPrimary', { market: resolved_market.market_name, date: arrival_date })}
                        </p>
                        <p className="text-xs text-gray-500">
                          {t('dashboard.emptySubtext')}
                        </p>
                        {available_arrival_dates && available_arrival_dates.length > 0 && available_arrival_dates[0] !== arrival_date && (
                          <button
                            type="button"
                            onClick={() => onSelectDate(available_arrival_dates[0])}
                            className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold transition-colors"
                          >
                            <Calendar className="h-3.5 w-3.5" />
                            {t('dashboard.jumpLatestDate', { latestDate: available_arrival_dates[0] })}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : sortedPrices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-gray-500">
                      {t('dashboard.noSearchMatches')}
                    </td>
                  </tr>
                ) : (
                  sortedPrices.map((item) => {
                    const modalPerKg = item.modal_price ? (item.modal_price / 100).toFixed(2) : '-';
                    return (
                      <tr key={item.id} className="hover:bg-emerald-50/40 transition-colors">
                        <td className="py-3 px-3 sm:px-4">
                          <div className="font-semibold text-gray-900">{item.commodity}</div>
                          {item.variety && <div className="text-xs text-gray-500">{t('dashboard.varietyPrefix')} {item.variety}</div>}
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-right whitespace-nowrap">
                          <div className="font-bold text-emerald-700">
                            ₹{item.modal_price != null ? item.modal_price.toLocaleString('en-IN') : '-'}
                          </div>
                          <div className="text-xs text-gray-500">₹{modalPerKg}{t('dashboard.perKgSuffix')}</div>
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-right text-gray-700 font-medium whitespace-nowrap">
                          ₹{item.min_price != null ? item.min_price.toLocaleString('en-IN') : '-'}
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-right text-gray-700 font-medium whitespace-nowrap">
                          ₹{item.max_price != null ? item.max_price.toLocaleString('en-IN') : '-'}
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-gray-600 text-xs">
                          {item.grade || 'FAQ'}
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-center">
                          <button
                            onClick={() => onSelectCommodity(item.commodity)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-medium rounded-md transition-colors"
                            title={t('dashboard.compareTitle')}
                          >
                            {t('dashboard.compareBtn')} <ExternalLink className="h-3 w-3" />
                          </button>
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

      {/* Right Sidebar: Available Commodities (1 Col) */}
      <div className="space-y-6">
        <div className="bg-white rounded-xl shadow-md p-5 border border-gray-100">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100">
            <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              {t('dashboard.availableCommodities')}
            </h3>
            <span className="text-xs bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-medium">
              {available_commodities.length}
            </span>
          </div>
          <p className="text-xs text-gray-500 mb-3">{t('dashboard.availableCommoditiesHint')}</p>
          
          <div className="max-h-[500px] overflow-y-auto space-y-1 pr-1">
            {available_commodities.length === 0 ? (
              <p className="text-xs text-gray-400 py-3 text-center">
                {t('common.dataUnavailableSelection')}
              </p>
            ) : (
              available_commodities.map((comm) => (
                <button
                  key={comm}
                  onClick={() => onSelectCommodity(comm)}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-gray-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg transition-colors flex items-center justify-between group"
                >
                  <span>{comm}</span>
                  <span className="text-gray-400 group-hover:text-emerald-600">→</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
