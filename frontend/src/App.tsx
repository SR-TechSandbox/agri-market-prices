import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { LocationSelector } from './components/LocationSelector';
import { MarketDashboard } from './components/MarketDashboard';
import { CommodityComparisonView } from './components/CommodityComparisonView';
import { VoiceAssistantPanel } from './components/VoiceAssistantPanel';
import { fetchDashboard, fetchCommodityComparison } from './services/api';
import { DashboardResponse, CommodityComparisonResponse } from './types';
import { AlertCircle, Loader2 } from 'lucide-react';

export default function App() {
  const [pincode, setPincode] = useState<string>('563116');
  const [marketId, setMarketId] = useState<number | undefined>(undefined);
  
  const [dashboardData, setDashboardData] = useState<DashboardResponse | null>(null);
  const [comparisonData, setComparisonData] = useState<CommodityComparisonResponse | null>(null);
  const [selectedCommodity, setSelectedCommodity] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadDashboard(pincode, marketId);
  }, [pincode, marketId]);

  const loadDashboard = async (pin?: string, mId?: number) => {
    try {
      setLoading(true);
      setError(null);
      setSelectedCommodity(null);
      setComparisonData(null);

      const data = await fetchDashboard(pin, mId);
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
  };

  const handleSelectByMarket = (mId: number) => {
    setMarketId(mId);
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
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">
        <LocationSelector
          onSelectByPincode={handleSelectByPincode}
          onSelectByMarket={handleSelectByMarket}
          currentPincode={pincode}
          currentMarketId={marketId}
        />

        <VoiceAssistantPanel userPincode={currentPinForAgent} />

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-center gap-3 text-red-800">
            <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-600" />
            <div className="text-sm">
              <strong className="font-semibold">Error: </strong> {error}
            </div>
          </div>
        )}

        {loading && !dashboardData ? (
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

