import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Search, Sparkles, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { CROP_GLOSSARY, CropGlossaryEntry } from '../i18n/cropGlossary';
import { LanguageCode } from '../i18n/translations';

interface CropNameHelperModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCrop: (englishName: string) => void;
  onAskAiAssistant?: () => void;
}

const SAMPLE_LOCAL_ONION: Record<LanguageCode, string> = {
  en: 'Onion',
  kn: 'ಈರುಳ್ಳಿ',
  te: 'ఉల్లిపాయ',
  ta: 'வெங்காயம்',
  hi: 'प्याज़',
  ml: 'സവാള',
};

function getLocalizedName(entry: CropGlossaryEntry, language: LanguageCode): string {
  return entry[language] || entry.en;
}

export const CropNameHelperModal: React.FC<CropNameHelperModalProps> = ({
  isOpen,
  onClose,
  onSelectCrop,
  onAskAiAssistant,
}) => {
  const { language, t } = useLanguage();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const filteredEntries = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return CROP_GLOSSARY;

    return CROP_GLOSSARY.filter((entry) => {
      const localName = getLocalizedName(entry, language).toLowerCase();
      if (entry.en.toLowerCase().includes(clean) || localName.includes(clean)) {
        return true;
      }
      return entry.aliases.some((alias) => alias.toLowerCase().includes(clean));
    });
  }, [query, language]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-helper-modal-title"
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-emerald-100 w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-emerald-800 text-white flex items-start justify-between gap-3">
          <div>
            <h3 id="crop-helper-modal-title" className="text-base font-bold flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-emerald-200" />
              {t('cropHelper.modalTitle')}
            </h3>
            <p className="text-xs text-emerald-100 mt-0.5">{t('cropHelper.modalSubtitle')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cropHelper.close')}
            className="p-1 rounded-lg text-emerald-100 hover:text-white hover:bg-emerald-700/70 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 border-b border-gray-100 bg-gray-50/70">
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
              <Search className="h-4 w-4" />
            </span>
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('cropHelper.searchPlaceholder')}
              className="w-full pl-9 pr-8 py-2 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
          {filteredEntries.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-gray-500">
              {t('cropHelper.noMatches')}
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const localName = getLocalizedName(entry, language);
              return (
                <button
                  key={entry.en}
                  type="button"
                  onClick={() => {
                    onSelectCrop(entry.en);
                    onClose();
                  }}
                  className="w-full px-5 py-3 text-left hover:bg-emerald-50/70 transition-colors flex items-center justify-between gap-3 group"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-gray-900 group-hover:text-emerald-800">
                      {entry.en}
                    </span>
                    <span className="text-emerald-600 font-bold">↔</span>
                    <span className="font-medium text-emerald-800">{localName}</span>
                  </div>
                  <span className="text-[11px] text-gray-400 group-hover:text-emerald-700 whitespace-nowrap">
                    {entry.aliases.slice(0, 2).join(', ')}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {onAskAiAssistant && (
          <div className="px-5 py-3 bg-emerald-50/70 border-t border-emerald-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-gray-600">{t('cropHelper.fallbackPrompt')}</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onAskAiAssistant();
              }}
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t('cropHelper.askAiLink')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

interface CropSearchHintProps {
  onSelectCrop: (englishName: string) => void;
  onAskAiAssistant?: () => void;
  variant?: 'inline' | 'banner';
}

export const CropSearchHint: React.FC<CropSearchHintProps> = ({
  onSelectCrop,
  onAskAiAssistant,
  variant = 'inline',
}) => {
  const { language, t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);

  if (language === 'en') return null;

  const sampleLocal = SAMPLE_LOCAL_ONION[language] || 'Onion';

  const helperButton = (
    <button
      type="button"
      onClick={() => setIsOpen(true)}
      className={
        variant === 'banner'
          ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-semibold shadow-sm transition-colors'
          : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold transition-colors'
      }
    >
      <BookOpen className={variant === 'banner' ? 'h-3.5 w-3.5' : 'h-3 w-3'} />
      <span>{t('cropHelper.buttonLabel', { sampleLocal })}</span>
    </button>
  );

  const askAiButton = onAskAiAssistant ? (
    <button
      type="button"
      onClick={onAskAiAssistant}
      className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
    >
      <Sparkles className={variant === 'banner' ? 'h-3.5 w-3.5' : 'h-3 w-3'} />
      <span>{t('cropHelper.askAiLink')}</span>
    </button>
  ) : null;

  return (
    <>
      {variant === 'banner' ? (
        <div className="bg-emerald-50/90 border border-emerald-200 text-emerald-900 text-xs flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl">
          <span className="font-medium text-emerald-800">{t('cropHelper.searchEnglishHint')}</span>
          <div className="flex flex-wrap items-center gap-3">
            {helperButton}
            {askAiButton}
          </div>
        </div>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-500">
          <span>{t('cropHelper.searchEnglishHint')}</span>
          {helperButton}
          {askAiButton}
        </div>
      )}

      <CropNameHelperModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onSelectCrop={onSelectCrop}
        onAskAiAssistant={onAskAiAssistant}
      />
    </>
  );
};
