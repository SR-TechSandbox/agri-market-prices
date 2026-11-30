import { DashboardResponse, CommodityComparisonResponse, Market, AgentQueryResponse } from '../types';

const API_BASE = '/api';

export async function fetchDistricts(): Promise<string[]> {
  const res = await fetch(`${API_BASE}/districts`);
  if (!res.ok) throw new Error('Failed to fetch districts');
  return res.json();
}

export async function fetchMarkets(district?: string): Promise<Market[]> {
  const url = district ? `${API_BASE}/markets?district=${encodeURIComponent(district)}` : `${API_BASE}/markets`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch markets');
  return res.json();
}

export async function fetchDashboard(pincode?: string, marketId?: number): Promise<DashboardResponse> {
  const params = new URLSearchParams();
  if (pincode) params.append('pincode', pincode);
  if (marketId) params.append('market_id', marketId.toString());
  
  const res = await fetch(`${API_BASE}/dashboard?${params.toString()}`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to fetch dashboard data');
  }
  return res.json();
}

export async function fetchCommodityComparison(commodity: string, pincode: string, days: number = 1): Promise<CommodityComparisonResponse> {
  const params = new URLSearchParams({
    commodity,
    pincode,
    days: days.toString()
  });
  const res = await fetch(`${API_BASE}/commodity-comparison?${params.toString()}`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to fetch commodity comparison');
  }
  return res.json();
}

export async function sendAgentQuery(query: string, language: string, userPincode: string, history?: { role: 'user' | 'model'; text: string }[]): Promise<AgentQueryResponse> {
  const res = await fetch(`${API_BASE}/agent/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, language, user_pincode: userPincode, history: history || [] })
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to process voice/agent query');
  }
  return res.json();
}

export async function transcribeAudio(audioBlob: Blob): Promise<{ transcript: string; language: string }> {
  const formData = new FormData();
  formData.append('file', audioBlob, 'recording.webm');
  const res = await fetch(`${API_BASE}/agent/transcribe`, {
    method: 'POST',
    body: formData
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to transcribe audio');
  }
  return res.json();
}

