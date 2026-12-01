import {
  DashboardResponse,
  CommodityComparisonResponse,
  Market,
  AgentQueryResponse,
  CommodityCategoriesResponse,
  CommodityTopMarketsResponse,
  FeedbackPayload,
  FeedbackResponse,
} from '../types';

const API_BASE = import.meta.env.VITE_API_URL || '';

export async function fetchDistricts(): Promise<string[]> {
  const res = await fetch(`${API_BASE}/api/districts`);
  if (!res.ok) throw new Error('Failed to fetch districts');
  return res.json();
}

export async function fetchMarkets(district?: string, pincode?: string): Promise<Market[]> {
  const params = new URLSearchParams();
  if (district) params.append('district', district);
  if (pincode) params.append('pincode', pincode);
  const queryString = params.toString();
  const url = queryString ? `${API_BASE}/api/markets?${queryString}` : `${API_BASE}/api/markets`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch markets');
  return res.json();
}

export async function fetchDashboard(pincode?: string, marketId?: number, arrivalDate?: string): Promise<DashboardResponse> {
  const params = new URLSearchParams();
  if (pincode) params.append('pincode', pincode);
  if (marketId) params.append('market_id', marketId.toString());
  if (arrivalDate) params.append('arrival_date', arrivalDate);
  
  const res = await fetch(`${API_BASE}/api/dashboard?${params.toString()}`);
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
  const res = await fetch(`${API_BASE}/api/commodity-comparison?${params.toString()}`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to fetch commodity comparison');
  }
  return res.json();
}

export async function sendAgentQuery(query: string, language: string, userPincode: string, history?: { role: 'user' | 'model'; text: string }[]): Promise<AgentQueryResponse> {
  const res = await fetch(`${API_BASE}/api/agent/query`, {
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
  const res = await fetch(`${API_BASE}/api/agent/transcribe`, {
    method: 'POST',
    body: formData
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to transcribe audio');
  }
  return res.json();
}

export async function recordVisit(visitorId: string): Promise<{ page_hits: number; requests_served: number; unique_visitors: number }> {
  const res = await fetch(`${API_BASE}/api/metrics/visit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitor_id: visitorId })
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to record visit');
  }
  return res.json();
}

export async function getMetrics(): Promise<{ page_hits: number; requests_served: number; unique_visitors: number }> {
  const res = await fetch(`${API_BASE}/api/metrics`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to fetch metrics');
  }
  return res.json();
}

export async function fetchCommodityCategories(): Promise<CommodityCategoriesResponse> {
  const res = await fetch(`${API_BASE}/api/commodities/categories`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to fetch commodity categories');
  }
  return res.json();
}

export async function fetchCommodityTopMarkets(
  commodity: string,
  pincode?: string,
  radiusKm?: number
): Promise<CommodityTopMarketsResponse> {
  const params = new URLSearchParams();
  if (pincode && pincode.trim()) {
    params.append('pincode', pincode.trim());
  }
  if (radiusKm != null) {
    params.append('radius_km', radiusKm.toString());
  }
  const queryString = params.toString();
  const baseUrl = `${API_BASE}/api/commodities/${encodeURIComponent(commodity)}/top-markets`;
  const url = queryString ? `${baseUrl}?${queryString}` : baseUrl;
  const res = await fetch(url);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || `Failed to fetch top markets for ${commodity}`);
  }
  return res.json();
}

export async function submitFeedback(payload: FeedbackPayload): Promise<FeedbackResponse> {
  const res = await fetch(`${API_BASE}/api/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || 'Failed to submit feedback');
  }
  return res.json();
}
