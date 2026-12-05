import React, { useState, useEffect } from 'react';
import { MapPin, Building, Search, RotateCcw } from 'lucide-react';
import { fetchDistricts, fetchMarkets } from '../services/api';
import { Market } from '../types';
import { useLanguage } from '../context/LanguageContext';

interface LocationSelectorProps {
  onSelectByPincode: (pincode: string) => void;
  onSelectByMarket: (marketId: number) => void;
  currentPincode?: string;
  currentMarketId?: number;
}

export const LocationSelector: React.FC<LocationSelectorProps> = ({
  onSelectByPincode,
  onSelectByMarket,
  currentPincode,
  currentMarketId
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<'pincode' | 'market'>('pincode');
  const [pincodeInput, setPincodeInput] = useState(currentPincode || '563116');
  
  const [districts, setDistricts] = useState<string[]>([]);
  const [selectedDistrict, setSelectedDistrict] = useState<string>('');
  const [markets, setMarkets] = useState<Market[]>([]);
  const [selectedMarketId, setSelectedMarketId] = useState<number | ''>('');
  
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadingMarkets, setLoadingMarkets] = useState(false);

  useEffect(() => {
    loadDistricts();
  }, []);

  useEffect(() => {
    if (selectedDistrict) {
      loadMarkets(selectedDistrict);
    } else {
      setMarkets([]);
      setSelectedMarketId('');
    }
  }, [selectedDistrict]);

  const loadDistricts = async () => {
    try {
      setLoadingDistricts(true);
      const data = await fetchDistricts();
      setDistricts(data);
    } catch (err) {
      console.error('Failed to load districts:', err);
    } finally {
      setLoadingDistricts(false);
    }
  };

  const loadMarkets = async (district: string) => {
    try {
      setLoadingMarkets(true);
      const data = await fetchMarkets(district);
      setMarkets(data);
    } catch (err) {
      console.error('Failed to load markets:', err);
    } finally {
      setLoadingMarkets(false);
    }
  };

  const handlePincodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pincodeInput.trim().length === 6) {
      onSelectByPincode(pincodeInput.trim());
    } else {
      alert(t('location.invalidPincode'));
    }
  };

  const handleMarketChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value ? Number(e.target.value) : '';
    setSelectedMarketId(val);
    if (val) {
      onSelectByMarket(val);
    }
  };

  const quickPins = [
    { code: '563116', name: 'Kolar' },
    { code: '560001', name: 'Bengaluru' },
    { code: '570001', name: 'Mysuru' },
    { code: '584101', name: 'Raichur' },
    { code: '580001', name: 'Dharwad' },
  ];

  return (
    <div className="bg-white rounded-xl shadow-md p-5 border border-emerald-100 mb-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 pb-3 border-b border-gray-100 gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <MapPin className="h-5 w-5 text-emerald-600" />
            {t('location.title')}
          </h2>
          <p className="text-xs text-gray-500">{t('location.subtitle')}</p>
        </div>
        <div className="flex bg-gray-100 p-1 rounded-lg text-xs font-medium">
          <button
            onClick={() => setMode('pincode')}
            className={`px-3 py-1.5 rounded-md transition-all ${mode === 'pincode' ? 'bg-emerald-600 text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
          >
            {t('location.modePincode')}
          </button>
          <button
            onClick={() => setMode('market')}
            className={`px-3 py-1.5 rounded-md transition-all ${mode === 'market' ? 'bg-emerald-600 text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
          >
            {t('location.modeMarket')}
          </button>
        </div>
      </div>

      {mode === 'pincode' ? (
        <div>
          <form onSubmit={handlePincodeSubmit} className="flex flex-col sm:flex-row gap-3 items-center">
            <div className="relative flex-1 w-full">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                <Search className="h-4 w-4" />
              </span>
              <input
                type="text"
                maxLength={6}
                value={pincodeInput}
                onChange={(e) => setPincodeInput(e.target.value.replace(/\D/g, ''))}
                placeholder={t('location.pincodePlaceholder')}
                className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full sm:w-auto px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-lg text-sm shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              <Search className="h-4 w-4" /> {t('location.findPrices')}
            </button>
          </form>
          
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-gray-600">
            <span className="font-medium text-gray-500">{t('location.quickPincodes')}</span>
            {quickPins.map((qp) => (
              <button
                key={qp.code}
                onClick={() => {
                  setPincodeInput(qp.code);
                  onSelectByPincode(qp.code);
                }}
                className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-md border border-emerald-200 transition-colors"
              >
                {qp.name} ({qp.code})
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('location.selectDistrict')}</label>
            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              className="w-full p-2 bg-gray-50 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm"
            >
              <option value="">-- {t('location.chooseDistrict')} ({districts.length}) --</option>
              {districts.map((dist) => (
                <option key={dist} value={dist}>{dist}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('location.selectApmc')}</label>
            <select
              value={selectedMarketId}
              onChange={handleMarketChange}
              disabled={!selectedDistrict || loadingMarkets}
              className="w-full p-2 bg-gray-50 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm disabled:opacity-50"
            >
              <option value="">{loadingMarkets ? t('location.loadingMarkets') : `-- ${t('location.chooseApmc')} --`}</option>
              {markets.map((m) => (
                <option key={m.market_id} value={m.market_id}>
                  {m.market_name} {m.pincode ? `(${m.pincode})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  );
};
