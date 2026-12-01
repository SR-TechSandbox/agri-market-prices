import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Send, Edit3, CheckCircle, RotateCcw, Sparkles, AlertCircle, Loader2, BarChart2, Table, TrendingUp, Trash2 } from 'lucide-react';
import { sendAgentQuery, transcribeAudio } from '../services/api';
import { AgentQueryResponse } from '../types';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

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

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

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
                <div className="bg-emerald-950 p-3 rounded-xl border border-emerald-800">
                  <h4 className="text-xs font-semibold text-emerald-300 uppercase tracking-wider mb-3">Price Trend Over Time (₹/Quintal)</h4>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={turn.response.data.prices}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#065f46" />
                        <XAxis dataKey="arrival_date" stroke="#a7f3d0" fontSize={11} />
                        <YAxis stroke="#a7f3d0" fontSize={11} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#022c22', borderColor: '#059669', borderRadius: '0.5rem', color: '#fff' }}
                        />
                        <Line type="monotone" dataKey="modal_price" stroke="#34d399" strokeWidth={3} name="Modal Price" dot={{ r: 4 }} />
                        <Line type="monotone" dataKey="max_price" stroke="#6ee7b7" strokeWidth={1.5} name="Max Price" />
                        <Line type="monotone" dataKey="min_price" stroke="#10b981" strokeWidth={1.5} name="Min Price" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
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
                            <td className="p-2.5 text-emerald-300">{p.distance_km} km</td>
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
