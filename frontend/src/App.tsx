import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/Navbar';
import { LocationSelector } from './components/LocationSelector';
import { MarketDashboard } from './components/MarketDashboard';
import { CommodityComparisonView } from './components/CommodityComparisonView';
import { VoiceAssistantPanel } from './components/VoiceAssistantPanel';
import { fetchDashboard, fetchCommodityComparison, recordVisit, getMetrics } from './services/api';
import { DashboardResponse, CommodityComparisonResponse } from './types';
import { AlertCircle, Loader2 } from 'lucide-react';

export default function App() {
  const [pincode, setPincode] = useState<string>('563116');
  const [marketId, setMarketId] = useState<number | undefined>(undefined);
  const [selectedArrivalDate, setSelectedArrivalDate] = useState<string | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<'market-prices' | 'ai-assistant'>('market-prices');
  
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
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard data');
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
    } catch (err: any) {
      setError(err.message || 'Failed to load commodity comparison');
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
      <div className="sticky top-0 z-50 bg-emerald-950 text-amber-200 border-b border-emerald-700 py-2 overflow-hidden shadow-sm">
        <style>{`
          @keyframes marquee {
            0% { transform: translateX(0%); }
            100% { transform: translateX(-50%); }
          }
          .animate-marquee {
            display: flex;
            width: max-content;
            animation: marquee 25s linear infinite;
          }
          .animate-marquee:hover {
            animation-play-state: paused;
          }
        `}</style>
        <div className="flex overflow-hidden whitespace-nowrap">
          <div className="animate-marquee flex items-center gap-8 text-xs font-medium uppercase tracking-wider">
            {[...Array(2)].map((_, i) => (
              <div key={i} className="flex items-center gap-8 px-4">
                <span className="flex items-center gap-2">
                  <span>Page Hits:</span>
                  <strong className="text-amber-100 font-bold text-sm">{metrics?.page_hits ?? '...'}</strong>
                </span>
                <span className="text-amber-500">•</span>
                <span className="flex items-center gap-2">
                  <span>Requests Served:</span>
                  <strong className="text-amber-100 font-bold text-sm">{metrics?.requests_served ?? '...'}</strong>
                </span>
                <span className="text-amber-500">•</span>
                <span className="flex items-center gap-2">
                  <span>Unique Visitors:</span>
                  <strong className="text-amber-100 font-bold text-sm">{metrics?.unique_visitors ?? '...'}</strong>
                </span>
                <span className="text-amber-500">•</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">
        <LocationSelector
          onSelectByPincode={handleSelectByPincode}
          onSelectByMarket={handleSelectByMarket}
          currentPincode={pincode}
          currentMarketId={marketId}
        />

        {/* Tab Navigation */}
        <div className="flex border-b border-gray-200 mb-6">
          <button
            onClick={() => setActiveTab('market-prices')}
            className={`py-3 px-6 font-semibold text-sm border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'market-prices'
                ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50 rounded-t-lg'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            📊 Market Prices & Commodities
          </button>
          <button
            onClick={() => setActiveTab('ai-assistant')}
            className={`py-3 px-6 font-semibold text-sm border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'ai-assistant'
                ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50 rounded-t-lg'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            ✨ AI Assistant (Voice & Analytics)
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-center gap-3 text-red-800">
            <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-600" />
            <div className="text-sm">
              <strong className="font-semibold">Error: </strong> {error}
            </div>
          </div>
        )}

        {activeTab === 'ai-assistant' ? (
          <VoiceAssistantPanel userPincode={currentPinForAgent} />
        ) : loading && !dashboardData ? (
          <div className="flex flex-col items-center justify-center py-20 text-emerald-700">
            <Loader2 className="h-10 w-10 animate-spin mb-3" />
            <p className="text-sm font-medium">Loading APMC market data & geospatial prices...</p>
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
          />
        ) : null}
      </main>

      <footer className="bg-white border-t border-gray-200 py-4 mt-12 text-center text-xs text-gray-500">
        <p>Karnataka APMC Mandi Price & Voice Analytics Platform • Open Source MIT License</p>
        <p className="mt-1">Data sources: AGMARKNET, data.gov.in (GODL-India), OpenStreetMap (ODbL), India Post.</p>
      </footer>
    </div>
  );
}
