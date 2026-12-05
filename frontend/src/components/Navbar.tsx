import React from 'react';
import { Sprout, ShieldCheck, MessageSquare, Globe } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGE_OPTIONS, LanguageCode } from '../i18n/translations';

interface NavbarProps {
  onOpenFeedback?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenFeedback }) => {
  const { language, setLanguage, t } = useLanguage();

  return (
    <header className="bg-emerald-800 text-white shadow-md">
      <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col sm:flex-row justify-between items-center gap-3">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-emerald-700 rounded-lg shadow-inner">
            <Sprout className="h-7 w-7 text-emerald-200" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">{t('header.title')}</h1>
            <p className="text-xs text-emerald-200">{t('header.subtitle')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="flex items-center space-x-2 text-xs bg-emerald-900/60 px-3 py-1.5 rounded-full border border-emerald-700">
            <ShieldCheck className="h-4 w-4 text-emerald-300" />
            <span>{t('header.dataBadge')}</span>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs bg-emerald-900/80 hover:bg-emerald-900 px-2.5 py-1 rounded-full border border-emerald-600 shadow-sm">
            <Globe className="h-3.5 w-3.5 text-emerald-300 flex-shrink-0" />
            <span className="sr-only">{t('header.languageLabel')}</span>
            <select
              aria-label={t('header.languageLabel')}
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="bg-transparent text-white text-xs font-semibold focus:outline-none cursor-pointer pr-1 [&>option]:bg-emerald-900 [&>option]:text-white"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.nativeName}
                </option>
              ))}
            </select>
          </label>
          {onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-full border border-emerald-500 shadow-sm transition-colors"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {t('header.shareFeedback')}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
