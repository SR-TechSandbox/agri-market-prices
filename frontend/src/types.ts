export interface Market {
  market_id: number;
  market_name: string;
  district_name: string;
  pincode?: string;
  apmc_address?: string;
  latitude: number;
  longitude: number;
  distance_km?: number;
}

export interface MandiPrice {
  id: number;
  arrival_date: string;
  state: string;
  district: string;
  market_name: string;
  market_id?: number;
  commodity: string;
  variety?: string;
  grade?: string;
  min_price?: number;
  max_price?: number;
  modal_price?: number;
}

export interface ResolvedMarket {
  market_id: number;
  market_name: string;
  district_name: string;
  pincode?: string;
  latitude: number;
  longitude: number;
  distance_km: number;
}

export interface DashboardResponse {
  resolved_market: ResolvedMarket;
  arrival_date: string;
  earliest_date?: string;
  latest_date?: string;
  available_arrival_dates: string[];
  prices: MandiPrice[];
  available_commodities: string[];
}

export interface PriceComparisonItem {
  market_id?: number;
  market_name: string;
  district_name: string;
  distance_km: number;
  commodity: string;
  variety?: string;
  grade?: string;
  min_price?: number;
  max_price?: number;
  modal_price?: number;
  arrival_date: string;
}

export interface HighLowPriceRecord {
  market_name: string;
  district_name: string;
  price: number;
  arrival_date: string;
  variety?: string;
}

export interface CommodityComparisonResponse {
  commodity: string;
  pincode: string;
  prices: PriceComparisonItem[];
  highest_price?: HighLowPriceRecord;
  lowest_price?: HighLowPriceRecord;
}

export interface AgentQueryRequest {
  query: string;
  language: string;
  user_pincode: string;
  history?: Array<{ role: string; text: string }>;
}

export interface AgentQueryResponse {
  language: string;
  summary_text: string;
  display_type: 'line_chart' | 'comparison_table' | 'range_card';
  data: any;
}

export interface CommodityCategoryGroup {
  category: string;
  commodities: string[];
}

export interface CommodityCategoriesResponse {
  categories: CommodityCategoryGroup[];
  total_commodities: number;
}

export interface TopMarketSummary {
  market_name: string;
  district: string;
  latest_modal_price: number | null;
  latest_arrival_date: string;
  reporting_days: number;
}

export interface CommodityTopMarketDayEntry {
  modal_price: number | null;
  min_price: number | null;
  max_price: number | null;
}

export interface CommodityTopMarketsSeriesPoint {
  arrival_date: string;
  markets: Record<string, CommodityTopMarketDayEntry>;
}

export interface NearbyBestMarket {
  market: string;
  district: string;
  distance_km: number;
  latest_arrival_date: string;
  min_price: number | null;
  modal_price: number | null;
  max_price: number | null;
}

export interface CommodityTopMarketsResponse {
  commodity: string;
  dates: string[];
  top_markets: TopMarketSummary[];
  nearby_best_markets?: NearbyBestMarket[];
  series: CommodityTopMarketsSeriesPoint[];
}

export type FeedbackCategory =
  | 'Feature Request'
  | 'UI / Mobile Experience'
  | 'Mandi / Crop Coverage'
  | 'Other';

export interface FeedbackPayload {
  category: FeedbackCategory;
  message: string;
}

export interface FeedbackResponse {
  id: number;
  category: string;
  message: string;
  created_at: string;
}

