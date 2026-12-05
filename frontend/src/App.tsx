import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/Navbar';
import { LocationSelector } from './components/LocationSelector';
import { MarketDashboard } from './components/MarketDashboard';
import { CommodityComparisonView } from './components/CommodityComparisonView';
import { VoiceAssistantPanel } from './components/VoiceAssistantPanel';
import { CommoditiesExplorer } from './components/CommoditiesExplorer';
import { FeedbackModal } from './components/FeedbackModal';
import { fetchDashboard, fetchCommodityComparison, recordVisit, getMetrics } from './services/api';
import { DashboardResponse, CommodityComparisonResponse } from './types';
import { useLanguage } from './context/LanguageContext';
import { AlertCircle, Loader2, MessageSquare } from 'lucide-react';

export default function App() {
  const { t } = useLanguage();
  const [pincode, setPincode] = useState<string>('563116');
  const [marketId, setMarketId] = useState<number | undefined>(undefined);
  const [selectedArrivalDate, setSelectedArrivalDate] = useState<string | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<'market-prices' | 'commodities' | 'ai-assistant'>('market-prices');
  const [isFeedbackOpen, setIsFeedbackOpen] = useState<boolean>(false);
  
  const [dashboardData, setDashboardData] = useState<DashboardResponse | null>(null);
  const [comparisonData, setComparisonData] = useState<CommodityComparisonResponse | null>(null);
  const [selectedCommodity, setSelectedCommodity] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [metrics, setMetrics] = useState<{ page_hits: number; requests_served: number; unique_visitors: number } | null>(null);
  const visitRecordedRef = useRef(false);

  useEffect(() => {
    if (!visitRecordedRef.current) {
      visitRecordedRef.current = true;
      try {
        let visitorId = localStorage.getItem('visitor_id');
        if (!visitorId) {
          visitorId = crypto.randomUUID();
          localStorage.setItem('visitor_id', visitorId);
        }
        recordVisit(visitorId).then((data) => {
          if (data) setMetrics(data);
        }).catch((err) => {
          console.error('Failed to record visit:', err);
        });
      } catch (e) {
        console.error('LocalStorage/crypto error:', e);
      }
    }

    const interval = setInterval(async () => {
      try {
        const data = await getMetrics();
        if (data) setMetrics(data);
      } catch (err) {
        console.error('Failed to fetch metrics:', err);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    loadDashboard(pincode, marketId, selectedArrivalDate);
  }, [pincode, marketId, selectedArrivalDate]);

  const loadDashboard = async (pin?: string, mId?: number, arrDate?: string) => {
    try {
      setLoading(true);
      setError(null);
      if (!arrDate) {
        setSelectedCommodity(null);
        setComparisonData(null);
      }

      const data = await fetchDashboard(pin, mId, arrDate);
      setDashboardData(data);
    } catch {
      setError(t('common.fetchError'));
    } finally {
      setLoading(false);
    }
  };

  const handleSelectByPincode = (newPin: string) => {
    setPincode(newPin);
    setMarketId(undefined);
    setSelectedArrivalDate(undefined);
  };

  const handleSelectByMarket = (mId: number) => {
    setMarketId(mId);
    setSelectedArrivalDate(undefined);
  };

  const handleSelectDate = (date: string) => {
    setSelectedArrivalDate(date);
  };

  const handleSelectCommodity = async (commodity: string) => {
    try {
      setSelectedCommodity(commodity);
      setLoading(true);
      setError(null);

      const currentPin = dashboardData?.resolved_market?.pincode || pincode;
      const compData = await fetchCommodityComparison(commodity, currentPin, 1);
      setComparisonData(compData);
    } catch {
      setError(t('common.fetchError'));
      setSelectedCommodity(null);
      setComparisonData(null);
    } finally {
      setLoading(false);
    }
  };

  const handleBackToDashboard = () => {
    setSelectedCommodity(null);
    setComparisonData(null);
  };

  const currentPinForAgent = dashboardData?.resolved_market?.pincode || pincode;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans text-gray-900">
      <div className="sticky top-0 z-50 bg-emerald-950 text-amber-200 border-b border-emerald-700 py-2 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 text-xs font-medium uppercase tracking-wider">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span>{t('metrics.pageHits')}</span>
            <strong className="text-amber-100 font-bold text-xs sm:text-sm">{metrics?.page_hits ?? '...'}</strong>
          </span>
          <span className="text-amber-500">•</span>
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span>{t('metrics.requestsServed')}</span>
            <strong className="text-amber-100 font-bold text-xs sm:text-sm">{metrics?.requests_served ?? '...'}</strong>
          </span>
          <span className="text-amber-500">•</span>
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span>{t('metrics.uniqueVisitors')}</span>
            <strong className="text-amber-100 font-bold text-xs sm:text-sm">{metrics?.unique_visitors ?? '...'}</strong>
          </span>
        </div>
      </div>

      <Navbar onOpenFeedback={() => setIsFeedbackOpen(true)} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">
        <LocationSelector
          onSelectByPincode={handleSelectByPincode}
          onSelectByMarket={handleSelectByMarket}
          currentPincode={pincode}
          currentMarketId={marketId}
        />

        {/* Tab Navigation */}
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1.5 sm:gap-2 border-b border-gray-200 mb-6">
          <button
            onClick={() => setActiveTab('market-prices')}
            className={`py-2.5 sm:py-3 px-2 sm:px-6 font-semibold text-xs sm:text-sm border-b-2 transition-colors flex items-center justify-center gap-1.5 sm:gap-2 text-center leading-snug break-words min-w-0 ${
              activeTab === 'market-prices'
                ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50 rounded-t-lg'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <span>📊</span>
            <span>{t('tabs.mandiRate')}</span>
          </button>
          <button
            onClick={() => setActiveTab('commodities')}
            className={`py-2.5 sm:py-3 px-2 sm:px-6 font-semibold text-xs sm:text-sm border-b-2 transition-colors flex items-center justify-center gap-1.5 sm:gap-2 text-center leading-snug break-words min-w-0 ${
              activeTab === 'commodities'
                ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50 rounded-t-lg'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <span>🌾</span>
            <span>{t('tabs.crops')}</span>
          </button>
          <button
            onClick={() => setActiveTab('ai-assistant')}
            className={`py-2.5 sm:py-3 px-2 sm:px-6 font-semibold text-xs sm:text-sm border-b-2 transition-colors flex items-center justify-center gap-1.5 sm:gap-2 text-center leading-snug break-words min-w-0 ${
              activeTab === 'ai-assistant'
                ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50 rounded-t-lg'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <span>✨</span>
            <span>{t('tabs.aiAssistant')}</span>
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-center gap-3 text-red-800">
            <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-600" />
            <div className="text-sm">
              <strong className="font-semibold">{t('common.errorPrefix')} </strong> {error}
            </div>
          </div>
        )}

        {activeTab === 'ai-assistant' ? (
          <VoiceAssistantPanel userPincode={currentPinForAgent} />
        ) : activeTab === 'commodities' ? (
          <CommoditiesExplorer
            userPincode={currentPinForAgent}
            onOpenAiAssistant={() => setActiveTab('ai-assistant')}
          />
        ) : loading && !dashboardData ? (
          <div className="flex flex-col items-center justify-center py-20 text-emerald-700">
            <Loader2 className="h-10 w-10 animate-spin mb-3" />
            <p className="text-sm font-medium">{t('common.loadingDashboard')}</p>
          </div>
        ) : selectedCommodity && comparisonData ? (
          <CommodityComparisonView
            data={comparisonData}
            onBack={handleBackToDashboard}
          />
        ) : dashboardData ? (
          <MarketDashboard
            data={dashboardData}
            onSelectCommodity={handleSelectCommodity}
            onSelectDate={handleSelectDate}
            onOpenAiAssistant={() => setActiveTab('ai-assistant')}
          />
        ) : null}
      </main>

      <footer className="bg-white border-t border-gray-200 py-4 mt-12 text-center text-xs text-gray-500 px-4">
        <p>{t('footer.tagline')}</p>
        <p className="mt-1">
          Data sources: AGMARKNET via <span className="font-medium text-gray-600">data.gov.in</span>{' '}
          (GODL-India, Resource ID: <code className="text-[11px] text-gray-600">35985678-0d79-46b4-9ed6-6f13308a1d24</code>), OpenStreetMap (ODbL), India Post.
        </p>
        <p className="mt-1 text-[11px] text-gray-400 max-w-3xl mx-auto">
          Published under the Government Open Data License – India (GODL-India). Independent open-source project; not affiliated with or endorsed by data.gov.in, AGMARKNET, or the Government of India.
        </p>
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setIsFeedbackOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1 rounded-full transition-colors"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {t('header.shareFeedback')}
          </button>
        </div>
      </footer>

      <FeedbackModal
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
      />
    </div>
  );
}
