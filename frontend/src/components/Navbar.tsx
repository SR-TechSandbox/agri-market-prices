import React from 'react';
import { Sprout, ShieldCheck, MessageSquare } from 'lucide-react';

interface NavbarProps {
  onOpenFeedback?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenFeedback }) => {
  return (
    <header className="bg-emerald-800 text-white shadow-md">
      <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col sm:flex-row justify-between items-center gap-3">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-emerald-700 rounded-lg shadow-inner">
            <Sprout className="h-7 w-7 text-emerald-200" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Karnataka APMC Mandi Price Platform</h1>
            <p className="text-xs text-emerald-200">Daily agricultural market prices & geospatial analytics across Karnataka</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="flex items-center space-x-2 text-xs bg-emerald-900/60 px-3 py-1.5 rounded-full border border-emerald-700">
            <ShieldCheck className="h-4 w-4 text-emerald-300" />
            <span>Data: AGMARKNET & data.gov.in (GODL-India)</span>
          </div>
          {onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-full border border-emerald-500 shadow-sm transition-colors"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Share Feedback
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
