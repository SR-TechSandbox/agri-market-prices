import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Mic, MicOff, Send, Edit3, CheckCircle, RotateCcw, Sparkles, AlertCircle, Loader2, BarChart2, Table, TrendingUp, Trash2 } from 'lucide-react';
import { sendAgentQuery, transcribeAudio, fetchMarkets } from '../services/api';
import { AgentQueryResponse } from '../types';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';

function computeHaversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371.0;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatComparisonDistance(
  row: any,
  responseData: any,
  marketDistances: Record<string, number>
): string {
  const raw = row?.distance_km ?? row?.distance;
  if (raw !== null && raw !== undefined && raw !== '' && !Number.isNaN(Number(raw))) {
    return `${Number(raw).toFixed(1)} km`;
  }

  const refLat = responseData?.pincode_latitude ?? responseData?.reference_latitude ?? responseData?.lat;
  const refLon = responseData?.pincode_longitude ?? responseData?.reference_longitude ?? responseData?.lon;
  const rowLat = row?.latitude ?? row?.lat;
  const rowLon = row?.longitude ?? row?.lon;

  if (
    refLat != null &&
    refLon != null &&
    rowLat != null &&
    rowLon != null &&
    !Number.isNaN(Number(refLat)) &&
    !Number.isNaN(Number(refLon)) &&
    !Number.isNaN(Number(rowLat)) &&
    !Number.isNaN(Number(rowLon))
  ) {
    const km = computeHaversineKm(Number(refLat), Number(refLon), Number(rowLat), Number(rowLon));
    return `${km.toFixed(1)} km`;
  }

  const mName = typeof row?.market_name === 'string' ? row.market_name.trim().toLowerCase() : '';
  if (mName && marketDistances[mName] !== undefined) {
    return `${Number(marketDistances[mName]).toFixed(1)} km`;
  }

  return '-';
}

type AgentPriceMetric = 'modal_price' | 'min_price' | 'max_price';

interface ApmcSeriesMeta {
  key: string;
  marketName: string;
  distanceKm: number | null;
  color: string;
  latestPrice: number | null;
}

interface AgentTooltipPayloadItem {
  dataKey?: string | number;
  name?: string;
  value?: number;
  color?: string;
}

interface AgentCustomTooltipProps {
  active?: boolean;
  payload?: AgentTooltipPayloadItem[];
  label?: string;
  metricLabel: string;
  seriesByKey: Map<string, ApmcSeriesMeta>;
}

const AGENT_CHART_COLORS = [
  '#34d399', // Emerald
  '#60a5fa', // Blue
  '#fbbf24', // Amber
  '#f87171', // Red
  '#a78bfa', // Violet
  '#22d3ee', // Cyan
  '#f472b6', // Pink
  '#fb923c', // Orange
  '#818cf8', // Indigo
  '#a3e635', // Lime
];

const AGENT_METRIC_LABELS: Record<AgentPriceMetric, string> = {
  modal_price: 'Modal Price',
  min_price: 'Min Price',
  max_price: 'Max Price',
};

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

function resolveNumericDistanceKm(
  row: any,
  responseData: any,
  marketDistances: Record<string, number>
): number | null {
  const raw = row?.distance_km ?? row?.distance;
  if (raw !== null && raw !== undefined && raw !== '' && !Number.isNaN(Number(raw))) {
    return Number(raw);
  }

  const refLat = responseData?.pincode_latitude ?? responseData?.reference_latitude ?? responseData?.lat;
  const refLon = responseData?.pincode_longitude ?? responseData?.reference_longitude ?? responseData?.lon;
  const rowLat = row?.latitude ?? row?.lat;
  const rowLon = row?.longitude ?? row?.lon;

  if (
    refLat != null &&
    refLon != null &&
    rowLat != null &&
    rowLon != null &&
    !Number.isNaN(Number(refLat)) &&
    !Number.isNaN(Number(refLon)) &&
    !Number.isNaN(Number(rowLat)) &&
    !Number.isNaN(Number(rowLon))
  ) {
    return computeHaversineKm(Number(refLat), Number(refLon), Number(rowLat), Number(rowLon));
  }

  const mName = typeof row?.market_name === 'string' ? row.market_name.trim().toLowerCase() : '';
  if (mName && marketDistances[mName] !== undefined) {
    return Number(marketDistances[mName]);
  }

  return null;
}

function extractRowMetric(row: any, metric: AgentPriceMetric): number | null {
  if (!row) return null;
  if (metric === 'modal_price') {
    const val = row.modal_price ?? row.max_price ?? row.min_price;
    return val != null && !Number.isNaN(Number(val)) ? Number(val) : null;
  }
  const val = row[metric];
  return val != null && !Number.isNaN(Number(val)) ? Number(val) : null;
}

const AgentChartTooltip: React.FC<AgentCustomTooltipProps> = ({
  active,
  payload,
  label,
  metricLabel,
  seriesByKey,
}) => {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="bg-emerald-950/95 border border-emerald-600 rounded-xl shadow-xl p-3 text-xs text-white min-w-[230px]">
      <div className="font-semibold text-emerald-200 pb-1.5 mb-2 border-b border-emerald-800 flex items-center justify-between gap-3">
        <span>{label}</span>
        <span className="text-[11px] font-medium text-emerald-400">{metricLabel}</span>
      </div>
      <div className="space-y-1.5">
        {payload.map((entry, idx) => {
          const series = seriesByKey.get(String(entry.dataKey ?? ''));
          const displayName = series?.marketName || entry.name || 'APMC';
          const distLabel =
            series?.distanceKm != null ? `${series.distanceKm.toFixed(1)} km` : '-';
          const val = entry.value;
          return (
            <div key={`${entry.dataKey ?? idx}`} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: series?.color || entry.color || '#34d399' }}
                />
                <span className="font-medium text-emerald-50 truncate">{displayName}</span>
                <span className="text-[10px] text-emerald-400 whitespace-nowrap">({distLabel})</span>
              </div>
              <span className="font-bold text-emerald-200 whitespace-nowrap">
                {val != null ? `₹${Number(val).toLocaleString('en-IN')}/quintal` : '-'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface AgentPriceTrendChartProps {
  prices: any[];
  responseData: any;
  marketDistances: Record<string, number>;
}

const AgentPriceTrendChart: React.FC<AgentPriceTrendChartProps> = ({
  prices,
  responseData,
  marketDistances,
}) => {
  const [metric, setMetric] = useState<AgentPriceMetric>('modal_price');

  const { allMarkets, sortedDates, chartData, seriesByKey } = useMemo(() => {
    const marketMetaMap = new Map<string, { marketName: string; distanceKm: number | null }>();
    const byDate = new Map<string, Map<string, number[]>>();

    for (const row of prices) {
      if (!row || !row.arrival_date) continue;
      const arrivalDate = String(row.arrival_date).trim();
      if (!arrivalDate) continue;

      const marketName = String(
        row.market_name || responseData?.market_name || 'APMC Market'
      ).trim();
      const distKm = resolveNumericDistanceKm(row, responseData, marketDistances);

      const existingMeta = marketMetaMap.get(marketName);
      if (!existingMeta || (existingMeta.distanceKm === null && distKm !== null)) {
        marketMetaMap.set(marketName, { marketName, distanceKm: distKm });
      }

      const val = extractRowMetric(row, metric);
      if (val === null) continue;

      let marketMap = byDate.get(arrivalDate);
      if (!marketMap) {
        marketMap = new Map<string, number[]>();
        byDate.set(arrivalDate, marketMap);
      }
      const vals = marketMap.get(marketName) || [];
      vals.push(val);
      marketMap.set(marketName, vals);
    }

    const sortedDatesList = Array.from(byDate.keys()).sort(
      (a, b) => parseArrivalDateMs(a) - parseArrivalDateMs(b) || a.localeCompare(b)
    );

    const sortedMarkets = Array.from(marketMetaMap.values()).sort((a, b) => {
      if (a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm || a.marketName.localeCompare(b.marketName);
      }
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
      return a.marketName.localeCompare(b.marketName);
    });

    const seriesList: ApmcSeriesMeta[] = sortedMarkets.map((m, idx) => {
      let latestPrice: number | null = null;
      for (let i = sortedDatesList.length - 1; i >= 0; i--) {
        const vals = byDate.get(sortedDatesList[i])?.get(m.marketName);
        if (vals && vals.length > 0) {
          const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
          latestPrice = Math.round(avg * 100) / 100;
          break;
        }
      }
      return {
        key: `apmc_${idx}`,
        marketName: m.marketName,
        distanceKm: m.distanceKm,
        color: AGENT_CHART_COLORS[idx % AGENT_CHART_COLORS.length],
        latestPrice,
      };
    });

    const lookup = new Map<string, ApmcSeriesMeta>();
    for (const s of seriesList) {
      lookup.set(s.key, s);
    }

    const rows = sortedDatesList.map((arrivalDate) => {
      const marketMap = byDate.get(arrivalDate)!;
      const entry: Record<string, string | number> = { arrival_date: arrivalDate };
      for (const s of seriesList) {
        const vals = marketMap.get(s.marketName);
        if (vals && vals.length > 0) {
          const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
          entry[s.key] = Math.round(avg * 100) / 100;
        }
      }
      return entry;
    });

    return {
      allMarkets: seriesList,
      sortedDates: sortedDatesList,
      chartData: rows,
      seriesByKey: lookup,
    };
  }, [prices, responseData, marketDistances, metric]);

  const [visibleMarkets, setVisibleMarkets] = useState<Set<string>>(
    () => new Set(allMarkets.slice(0, 5).map((m) => m.marketName))
  );

  const marketSignature = allMarkets.map((m) => m.marketName).join('|');
  useEffect(() => {
    setVisibleMarkets(new Set(allMarkets.slice(0, 5).map((m) => m.marketName)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marketSignature]);

  const toggleMarket = (marketName: string) => {
    setVisibleMarkets((prev) => {
      const next = new Set(prev);
      if (next.has(marketName)) {
        next.delete(marketName);
      } else {
        next.add(marketName);
      }
      return next;
    });
  };

  const selectTopFive = () => {
    setVisibleMarkets(new Set(allMarkets.slice(0, 5).map((m) => m.marketName)));
  };

  const selectAllMarkets = () => {
    setVisibleMarkets(new Set(allMarkets.map((m) => m.marketName)));
  };

  return (
    <div className="bg-emerald-950 p-3.5 rounded-xl border border-emerald-800 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">
            Price Trend Over Time (₹/Quintal)
          </h4>
          <p className="text-[11px] text-emerald-400">
            Showing {visibleMarkets.size} of {allMarkets.length} APMC market{allMarkets.length === 1 ? '' : 's'} across {sortedDates.length} date{sortedDates.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Min / Modal / Max Price Metric Toggle */}
          <div className="flex bg-emerald-900/70 p-0.5 rounded-lg border border-emerald-700/60 text-[11px] font-medium">
            {(['min_price', 'modal_price', 'max_price'] as AgentPriceMetric[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMetric(m)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  metric === m
                    ? 'bg-emerald-500 text-emerald-950 font-bold shadow-sm'
                    : 'text-emerald-200 hover:text-white'
                }`}
              >
                {AGENT_METRIC_LABELS[m].replace(' Price', '')}
              </button>
            ))}
          </div>

          {allMarkets.length > 5 && (
            <div className="flex items-center gap-1 text-[11px]">
              <button
                type="button"
                onClick={selectTopFive}
                className="px-2 py-1 rounded-md bg-emerald-900/70 hover:bg-emerald-800 text-emerald-200 border border-emerald-700/60 transition-colors"
              >
                Top 5 Nearest
              </button>
              <button
                type="button"
                onClick={selectAllMarkets}
                className="px-2 py-1 rounded-md bg-emerald-900/70 hover:bg-emerald-800 text-emerald-200 border border-emerald-700/60 transition-colors"
              >
                All ({allMarkets.length})
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Clickable APMC Filter Chips */}
      {allMarkets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {allMarkets.map((s) => {
            const isVisible = visibleMarkets.has(s.marketName);
            const distText = s.distanceKm != null ? `${s.distanceKm.toFixed(1)} km` : '-';
            return (
              <button
                key={s.marketName}
                type="button"
                onClick={() => toggleMarket(s.marketName)}
                aria-pressed={isVisible}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all ${
                  isVisible
                    ? 'bg-emerald-900/80 border-emerald-500/70 text-emerald-50 shadow-sm'
                    : 'bg-emerald-950/60 border-emerald-800/60 text-emerald-500 opacity-60 hover:opacity-90'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span>{s.marketName}</span>
                <span className="text-[10px] text-emerald-300/90">({distText})</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="h-64 w-full">
        {chartData.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-emerald-400 border border-dashed border-emerald-800 rounded-lg">
            No {AGENT_METRIC_LABELS[metric].toLowerCase()} records available to plot.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 16, left: 6, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#065f46" />
              <XAxis dataKey="arrival_date" stroke="#a7f3d0" fontSize={11} />
              <YAxis
                stroke="#a7f3d0"
                fontSize={11}
                tickFormatter={(val: number) => `₹${Number(val).toLocaleString('en-IN')}`}
              />
              <Tooltip
                content={
                  <AgentChartTooltip
                    metricLabel={AGENT_METRIC_LABELS[metric]}
                    seriesByKey={seriesByKey}
                  />
                }
              />
              <Legend
                content={() => (
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-2 text-[11px]">
                    {allMarkets.map((s) => {
                      const isVisible = visibleMarkets.has(s.marketName);
                      const distText = s.distanceKm != null ? `${s.distanceKm.toFixed(1)} km` : '-';
                      const priceText =
                        s.latestPrice != null
                          ? `₹${s.latestPrice.toLocaleString('en-IN')}/quintal`
                          : '-';
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => toggleMarket(s.marketName)}
                          className={`inline-flex items-center gap-1.5 transition-opacity ${
                            isVisible ? 'opacity-100 text-emerald-100' : 'opacity-45 line-through text-emerald-500'
                          }`}
                        >
                          <span
                            className="inline-block w-3 h-0.5 rounded"
                            style={{ backgroundColor: s.color }}
                          />
                          <span className="font-semibold">{s.marketName}</span>
                          <span className="text-emerald-300">• {distText}</span>
                          <span className="text-emerald-200 font-medium">• {priceText}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              />
              {allMarkets.map((s) => {
                const isVisible = visibleMarkets.has(s.marketName);
                const distLabel = s.distanceKm != null ? `${s.distanceKm.toFixed(1)} km` : '-';
                const priceLabel =
                  s.latestPrice != null ? `₹${s.latestPrice.toLocaleString('en-IN')}/quintal` : '-';
                return (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={`${s.marketName} (${distLabel}) — ${priceLabel}`}
                    stroke={s.color}
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: s.color }}
                    activeDot={{ r: 6 }}
                    connectNulls
                    hide={!isVisible}
                  />
                );
              })}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};

interface VoiceAssistantPanelProps {
  userPincode: string;
}

interface ChatTurn {
  id: string;
  query: string;
  response: AgentQueryResponse;
}

export function VoiceAssistantPanel({ userPincode }: VoiceAssistantPanelProps) {
  const [language, setLanguage] = useState<string>('en-IN');
  const [queryText, setQueryText] = useState<string>('');
  const [step, setStep] = useState<'idle' | 'recording' | 'transcribing' | 'review' | 'loading'>('idle');
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isEditable, setIsEditable] = useState<boolean>(false);
  const [marketDistances, setMarketDistances] = useState<Record<string, number>>({});

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    if (!userPincode) {
      setMarketDistances({});
      return;
    }

    fetchMarkets(undefined, userPincode)
      .then((markets) => {
        if (cancelled || !Array.isArray(markets)) return;
        const map: Record<string, number> = {};
        for (const m of markets) {
          if (m.market_name && m.distance_km != null && !Number.isNaN(Number(m.distance_km))) {
            map[m.market_name.trim().toLowerCase()] = Number(m.distance_km);
          }
        }
        setMarketDistances(map);
      })
      .catch(() => {
        // Ignore background lookup failure; backend agent responses include distance_km directly
      });

    return () => {
      cancelled = true;
    };
  }, [userPincode]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, step]);

  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(t => t.stop());
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch (e) {}
      }
    };
  }, []);

  const MAX_USER_TURNS = 4;
  const isLimitReached = messages.length >= MAX_USER_TURNS;

  const startListening = async () => {
    if (isLimitReached) return;
    setError(null);
    setQueryText('');
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach(t => t.stop());
          mediaStreamRef.current = null;
        }

        const audioBlob = new Blob(audioChunksRef.current, { type: mediaRecorder.mimeType || 'audio/webm' });

        try {
          setStep('transcribing');
          const result = await transcribeAudio(audioBlob);

          if (result && result.transcript) {
            setQueryText(result.transcript);
          } else {
            setQueryText('');
          }

          if (result && result.language) {
            const langMap: Record<string, string> = {
              'en': 'en-IN',
              'kn': 'kn-IN',
              'te': 'te-IN'
            };
            const mappedLang = langMap[result.language] || result.language;
            setLanguage(mappedLang);
          }

          setStep('review');
        } catch (err: any) {
          console.error('Transcription error:', err);
          setError(err.message || 'Failed to transcribe audio. Please type your query.');
          setStep('idle');
        }
      };

      mediaRecorder.start();
      setStep('recording');
    } catch (err: any) {
      console.error('Microphone access error:', err);
      setError('Microphone access denied or not supported. Please type your query.');
      setStep('idle');
    }
  };

  const stopListening = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch (err) {
        console.error(err);
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(t => t.stop());
      mediaStreamRef.current = null;
    }
  };

  const handleConfirmAndSearch = async (textToSearch?: string) => {
    if (isLimitReached) return;
    const q = textToSearch !== undefined ? textToSearch : queryText;
    if (!q.trim()) {
      setError('Please provide a query.');
      return;
    }

    try {
      setStep('loading');
      setError(null);
      const langCode = language.split('-')[0]; // 'en', 'kn', 'te'
      
      const historyList: { role: 'user' | 'assistant'; text: string }[] = [];
      for (const m of messages) {
        historyList.push({ role: 'user', text: m.query });
        historyList.push({ role: 'assistant', text: m.response.summary_text });
      }
      const history = historyList.slice(-8);

      const res = await sendAgentQuery(q, langCode, userPincode, history);
      
      const newTurn: ChatTurn = {
        id: Date.now().toString(),
        query: q,
        response: res
      };

      setMessages(prev => [...prev, newTurn]);
      setQueryText('');
      setIsEditable(false);
      setStep('idle');
    } catch (err: any) {
      setError(err.message || 'Failed to process AI agent query');
      setStep('idle');
    }
  };

  const handleReset = () => {
    setQueryText('');
    setError(null);
    setStep('idle');
    setIsEditable(false);
  };

  const handleNewChat = () => {
    setMessages([]);
    setQueryText('');
    setError(null);
    setStep('idle');
    setIsEditable(false);
  };

  const loadPresetQuery = (preset: string) => {
    if (isLimitReached) return;
    setQueryText(preset);
    handleConfirmAndSearch(preset);
  };

  return (
    <div className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 rounded-2xl shadow-xl text-white p-6 mb-8 border border-emerald-700/55 flex flex-col h-[750px]">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-4 pb-4 border-b border-emerald-700/60 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="bg-emerald-500/20 p-3 rounded-xl border border-emerald-400/30">
            <Sparkles className="h-6 w-6 text-emerald-300" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight">Gemini AI Voice & Text Assistant</h2>
            <p className="text-xs text-emerald-200">Ask questions in English, Kannada (ಕನ್ನಡ), or Telugu (తెలుగు) powered by PostGIS tools.</p>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <button
            onClick={handleNewChat}
            className="flex items-center gap-1.5 bg-red-600/80 hover:bg-red-500 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border border-red-500"
            title="Clear chat thread and start new"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>New Chat</span>
          </button>
          <label className="text-xs font-medium text-emerald-200 whitespace-nowrap">Language:</label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            disabled={step === 'recording' || step === 'transcribing' || step === 'loading'}
            className="bg-emerald-950/80 border border-emerald-600 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            <option value="en-IN">English (en-IN)</option>
            <option value="kn-IN">Kannada (ಕನ್ನಡ)</option>
            <option value="te-IN">Telugu (తెలుగు)</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="bg-red-500/20 border border-red-500/40 rounded-xl p-3 mb-4 flex items-center gap-3 text-red-200 text-sm flex-shrink-0">
          <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {isLimitReached && (
        <div className="bg-amber-500/20 border border-amber-500/60 rounded-xl p-4 mb-4 flex flex-col md:flex-row items-center justify-between gap-4 text-amber-200 flex-shrink-0 shadow-lg">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-6 w-6 text-amber-400 flex-shrink-0" />
            <div>
              <p className="font-bold text-sm">Pilot / Prototype Limit Reached (4 User Turns)</p>
              <p className="text-xs text-amber-300">You have reached the maximum 4-turn limit for this pilot conversation thread. Please start a fresh conversation to continue.</p>
            </div>
          </div>
          <button
            onClick={handleNewChat}
            className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold px-4 py-2 rounded-xl text-xs shadow transition-transform transform hover:scale-105 flex-shrink-0"
          >
            <Sparkles className="h-4 w-4" />
            <span>Start Fresh Conversation</span>
          </button>
        </div>
      )}

      {/* Scrollable Messages Thread & Presets */}
      <div className="flex-1 overflow-y-auto pr-2 space-y-6 mb-4">
        {messages.length === 0 && step === 'idle' && (
          <div className="bg-emerald-950/40 rounded-xl p-4 border border-emerald-700/30 mb-4">
            <p className="text-xs font-semibold text-emerald-300 uppercase tracking-wider mb-2">Suggested Queries to Test:</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <button
                onClick={() => loadPresetQuery(`What are the tomato prices for the last 7 days near pincode ${userPincode}?`)}
                disabled={isLimitReached}
                className="text-left text-xs bg-emerald-900/60 hover:bg-emerald-800/80 disabled:opacity-50 p-2.5 rounded-lg border border-emerald-600/40 transition-colors"
              >
                🍅 Tomato 7-day trend near {userPincode}
              </button>
              <button
                onClick={() => loadPresetQuery(`Compare jasmine flower prices across 3 nearest markets from ${userPincode}`)}
                disabled={isLimitReached}
                className="text-left text-xs bg-emerald-900/60 hover:bg-emerald-800/80 disabled:opacity-50 p-2.5 rounded-lg border border-emerald-600/40 transition-colors"
              >
                🌸 Jasmine price comparison near markets
              </button>
              <button
                onClick={() => loadPresetQuery(`What is the 2-month apple price range and highest/lowest markets for pincode ${userPincode}?`)}
                disabled={isLimitReached}
                className="text-left text-xs bg-emerald-900/60 hover:bg-emerald-800/80 disabled:opacity-50 p-2.5 rounded-lg border border-emerald-600/40 transition-colors"
              >
                🍎 Apple 2-month price range & extremes
              </button>
            </div>
          </div>
        )}

        {messages.map((turn) => (
          <div key={turn.id} className="space-y-3 bg-emerald-950/50 rounded-2xl p-5 border border-emerald-700/40">
            {/* User Query Bubble */}
            <div className="flex items-start gap-3 justify-end">
              <div className="bg-teal-700 text-white px-4 py-2.5 rounded-2xl rounded-tr-sm text-sm font-medium max-w-[85%] shadow">
                {turn.query}
              </div>
            </div>

            {/* Assistant Response Card */}
            <div className="bg-emerald-950/90 rounded-xl p-5 border border-emerald-600/60 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-800/80">
                <div className="flex items-center gap-2">
                  <span className="bg-emerald-500/30 text-emerald-300 text-xs font-bold px-2.5 py-0.5 rounded-md uppercase">
                    Lang: {turn.response.language}
                  </span>
                  <span className="bg-teal-500/30 text-teal-300 text-xs font-bold px-2.5 py-0.5 rounded-md uppercase flex items-center gap-1">
                    {turn.response.display_type === 'line_chart' && <TrendingUp className="h-3 w-3" />}
                    {turn.response.display_type === 'comparison_table' && <Table className="h-3 w-3" />}
                    {turn.response.display_type === 'range_card' && <BarChart2 className="h-3 w-3" />}
                    {turn.response.display_type}
                  </span>
                </div>
              </div>

              {/* Summary Text */}
              <div className="bg-emerald-900/50 border border-emerald-700/50 rounded-xl p-3.5 text-emerald-100 text-sm leading-relaxed">
                <p className="font-medium">{turn.response.summary_text}</p>
              </div>

              {/* Visualizations */}
              {turn.response.display_type === 'line_chart' && turn.response.data?.prices && (
                <AgentPriceTrendChart
                  prices={turn.response.data.prices}
                  responseData={turn.response.data}
                  marketDistances={marketDistances}
                />
              )}

              {turn.response.display_type === 'comparison_table' && turn.response.data?.prices && (
                <div className="bg-emerald-950 rounded-xl overflow-hidden border border-emerald-800">
                  <div className="p-3 border-b border-emerald-800 flex justify-between items-center">
                    <h4 className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">APMC Market Comparison (Nearest to Farthest)</h4>
                    <span className="text-xs text-emerald-400">{turn.response.data.prices.length} records found</span>
                  </div>
                  <div className="overflow-x-auto max-h-72">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-emerald-900/80 text-emerald-200 sticky top-0">
                        <tr>
                          <th className="p-2.5">Market Name</th>
                          <th className="p-2.5">District</th>
                          <th className="p-2.5">Distance</th>
                          <th className="p-2.5">Variety</th>
                          {turn.response.data.prices.some((p: any) => p.arrival_date) && <th className="p-2.5">Arrival Date</th>}
                          <th className="p-2.5">Min (₹)</th>
                          <th className="p-2.5">Max (₹)</th>
                          <th className="p-2.5">Modal (₹/Q)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-900/60 text-emerald-100">
                        {turn.response.data.prices.slice(0, 15).map((p: any, pIdx: number) => (
                          <tr key={pIdx} className="hover:bg-emerald-900/30">
                            <td className="p-2.5 font-medium">{p.market_name}</td>
                            <td className="p-2.5">{p.district_name || p.district}</td>
                            <td className="p-2.5 text-emerald-300">
                              {formatComparisonDistance(p, turn.response.data, marketDistances)}
                            </td>
                            <td className="p-2.5 text-emerald-300">{p.variety || '-'}</td>
                            {turn.response.data.prices.some((item: any) => item.arrival_date) && (
                              <td className="p-2.5 text-emerald-300">{p.arrival_date || '-'}</td>
                            )}
                            <td className="p-2.5">₹{p.min_price ?? '-'}</td>
                            <td className="p-2.5">₹{p.max_price ?? '-'}</td>
                            <td className="p-2.5 font-bold text-emerald-300">₹{p.modal_price ?? p.max_price ?? '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {turn.response.display_type === 'range_card' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {turn.response.data?.highest_price && (
                    <div className="bg-emerald-900/60 border border-emerald-600/50 rounded-xl p-3.5">
                      <span className="text-xs font-semibold text-amber-300 uppercase tracking-wider">Highest Price Record</span>
                      <div className="mt-1.5">
                        <p className="text-lg font-bold text-white">₹{turn.response.data.highest_price.price} <span className="text-xs font-normal text-emerald-300">/Quintal</span></p>
                        <p className="text-xs font-semibold text-emerald-200 mt-0.5">{turn.response.data.highest_price.market_name}, {turn.response.data.highest_price.district_name}</p>
                        <p className="text-xs text-emerald-400 mt-0.5">Date: {turn.response.data.highest_price.arrival_date} {turn.response.data.highest_price.variety ? `• Variety: ${turn.response.data.highest_price.variety}` : ''}</p>
                      </div>
                    </div>
                  )}

                  {turn.response.data?.lowest_price && (
                    <div className="bg-emerald-900/60 border border-emerald-600/50 rounded-xl p-3.5">
                      <span className="text-xs font-semibold text-teal-300 uppercase tracking-wider">Lowest Price Record</span>
                      <div className="mt-1.5">
                        <p className="text-lg font-bold text-white">₹{turn.response.data.lowest_price.price} <span className="text-xs font-normal text-emerald-300">/Quintal</span></p>
                        <p className="text-xs font-semibold text-emerald-200 mt-0.5">{turn.response.data.lowest_price.market_name}, {turn.response.data.lowest_price.district_name}</p>
                        <p className="text-xs text-emerald-400 mt-0.5">Date: {turn.response.data.lowest_price.arrival_date} {turn.response.data.lowest_price.variety ? `• Variety: ${turn.response.data.lowest_price.variety}` : ''}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {/* Recording State Overlay / Box */}
        {step === 'recording' && (
          <div className="flex flex-col items-center justify-center py-8 bg-emerald-950/80 rounded-xl border border-emerald-600/40">
            <div className="relative mb-3">
              <div className="absolute -inset-4 bg-emerald-500/30 rounded-full animate-ping"></div>
              <div className="relative bg-emerald-500 text-emerald-950 p-4 rounded-full shadow-lg">
                <Mic className="h-7 w-7 animate-bounce" />
              </div>
            </div>
            <p className="text-base font-semibold text-emerald-200 mb-1">Listening... Speak now ({language})</p>
            <p className="text-xs italic text-emerald-300 max-w-md text-center px-4 min-h-[1.5rem]">
              {queryText ? `"${queryText}"` : "Waiting for voice input..."}
            </p>
            <button
              onClick={stopListening}
              className="mt-4 flex items-center gap-2 bg-red-600 hover:bg-red-500 text-white px-5 py-2 rounded-xl text-xs font-semibold transition-colors"
            >
              <MicOff className="h-4 w-4" />
              <span>Stop Recording</span>
            </button>
          </div>
        )}

        {/* Review Gate for Voice */}
        {step === 'review' && (
          <div className="bg-emerald-950/90 rounded-xl p-5 border border-emerald-600/60 shadow-lg">
            <h3 className="text-xs font-semibold text-emerald-200 uppercase tracking-wider mb-2.5 flex items-center gap-2">
              <Edit3 className="h-4 w-4 text-emerald-400" />
              Review & Confirm Transcribed Query:
            </h3>
            <div className="mb-3">
              {isEditable ? (
                <textarea
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  rows={2}
                  className="w-full bg-emerald-900/90 border border-emerald-500 rounded-xl p-3 text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                />
              ) : (
                <div className="bg-emerald-900/60 border border-emerald-700/60 rounded-xl p-3 text-white text-sm font-medium">
                  "{queryText || 'No query captured.'}"
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsEditable(!isEditable)}
                  className="flex items-center gap-1.5 bg-emerald-800/80 hover:bg-emerald-700 text-emerald-200 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border border-emerald-600"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>{isEditable ? 'Lock Edit' : 'Edit Query'}</span>
                </button>
                <button
                  onClick={startListening}
                  className="flex items-center gap-1.5 bg-amber-600/80 hover:bg-amber-500 text-amber-100 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border border-amber-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Re-record</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleReset}
                  className="bg-gray-700 hover:bg-gray-600 text-gray-200 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleConfirmAndSearch()}
                  disabled={!queryText.trim()}
                  className="flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-emerald-950 font-bold px-5 py-2 rounded-lg text-xs shadow transition-transform transform hover:scale-105"
                >
                  <CheckCircle className="h-4 w-4" />
                  <span>Confirm & Search</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Transcribing State Spinner */}
        {step === 'transcribing' && (
          <div className="flex flex-col items-center justify-center py-8 bg-emerald-950/60 rounded-xl border border-emerald-600/40">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-400 mb-2" />
            <p className="text-xs font-medium text-emerald-200">Transcribing...</p>
          </div>
        )}

        {/* Loading Spinner */}
        {step === 'loading' && (
          <div className="flex flex-col items-center justify-center py-8 bg-emerald-950/60 rounded-xl border border-emerald-600/40">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-400 mb-2" />
            <p className="text-xs font-medium text-emerald-200">Gemini AI Agent is querying PostGIS database tools...</p>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Pinned Text Input & Voice Trigger at Bottom */}
      <div className="flex items-center gap-3 pt-3 border-t border-emerald-700/60 flex-shrink-0 bg-emerald-900/40 p-3 rounded-xl">
        <button
          onClick={startListening}
          disabled={isLimitReached || step === 'recording' || step === 'loading'}
          className="flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white p-3 rounded-xl shadow transition-colors flex-shrink-0"
          title="Start Voice Search"
        >
          <Mic className="h-5 w-5" />
        </button>
        <input
          type="text"
          placeholder={isLimitReached ? "Pilot limit reached (4 turns). Start fresh conversation." : "Ask a follow-up question or type query..."}
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && queryText.trim() && !isLimitReached && step !== 'recording' && handleConfirmAndSearch()}
          disabled={isLimitReached || step === 'recording' || step === 'loading'}
          className="bg-emerald-950/90 border border-emerald-600 rounded-xl px-4 py-2.5 text-sm text-white placeholder-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 flex-1 disabled:opacity-50"
        />
        <button
          onClick={() => queryText.trim() && !isLimitReached && handleConfirmAndSearch()}
          disabled={!queryText.trim() || isLimitReached || step === 'recording' || step === 'loading'}
          className="flex items-center justify-center bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors flex-shrink-0 shadow"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
