import React from 'react';
import { Sprout, ShieldCheck } from 'lucide-react';

export const Navbar: React.FC = () => {
  return (
    <header className="bg-emerald-800 text-white shadow-md">
      <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col sm:flex-row justify-between items-center">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-emerald-700 rounded-lg shadow-inner">
            <Sprout className="h-7 w-7 text-emerald-200" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Karnataka APMC Mandi Price Platform</h1>
            <p className="text-xs text-emerald-200">Real-time agricultural market prices & geospatial analytics across Karnataka</p>
          </div>
        </div>
        <div className="mt-3 sm:mt-0 flex items-center space-x-3 text-xs bg-emerald-900/60 px-3 py-1.5 rounded-full border border-emerald-700">
          <ShieldCheck className="h-4 w-4 text-emerald-300" />
          <span>Data: AGMARKNET & data.gov.in (GODL-India)</span>
        </div>
      </div>
    </header>
  );
};
