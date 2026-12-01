export interface Market {
  market_id: number;
  market_name: string;
  district_name: string;
  pincode?: string;
  apmc_address?: string;
  latitude: number;
  longitude: number;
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

