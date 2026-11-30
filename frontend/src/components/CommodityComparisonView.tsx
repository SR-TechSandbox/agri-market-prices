import React from 'react';
import { CommodityComparisonResponse } from '../types';
import { ArrowLeft, TrendingUp, TrendingDown, MapPin, Building2, Calendar } from 'lucide-react';

interface CommodityComparisonViewProps {
  data: CommodityComparisonResponse;
  onBack: () => void;
}

export const CommodityComparisonView: React.FC<CommodityComparisonViewProps> = ({ data, onBack }) => {
  const { commodity, pincode, prices, highest_price, lowest_price } = data;

  return (
    <div className="space-y-6">
      {/* Top Header & Back Button */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white rounded-xl shadow-md p-5 border border-emerald-100">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 bg-gray-100 hover:bg-emerald-100 hover:text-emerald-800 text-gray-700 rounded-lg transition-colors flex items-center gap-1 text-xs font-medium"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Dashboard
          </button>
          <div>
            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              Statewide Comparison: <span className="text-emerald-700">{commodity}</span>
            </h2>
            <p className="text-xs text-gray-500">Ordered nearest to farthest from Pincode: <strong>{pincode}</strong></p>
          </div>
        </div>
        <div className="text-xs bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-lg border border-emerald-200 font-medium">
          Total APMC Markets: {prices.length}
        </div>
      </div>

      {/* Highest & Lowest Highlight Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Highest Price Card */}
        {highest_price ? (
          <div className="bg-gradient-to-br from-red-50 to-orange-50 rounded-xl shadow-md p-5 border border-red-200 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800">
                  <TrendingUp className="h-3.5 w-3.5" /> Highest Price Recorded
                </span>
                <span className="text-xs text-gray-500 flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> {highest_price.arrival_date}
                </span>
              </div>
              <div className="text-3xl font-extrabold text-red-700 mt-2">
                ₹{highest_price.price.toLocaleString('en-IN')} <span className="text-xs font-normal text-gray-600">/ Quintal</span>
              </div>
              <div className="text-xs text-gray-600 mt-1">₹{(highest_price.price / 100).toFixed(2)} / kg</div>
            </div>

            <div className="mt-4 pt-3 border-t border-red-200/60 flex items-center gap-2 text-gray-800">
              <Building2 className="h-4 w-4 text-red-600 flex-shrink-0" />
              <div>
                <span className="font-semibold">{highest_price.market_name}</span>
                <span className="text-xs text-gray-500 block">District: {highest_price.district_name} {highest_price.variety ? `• Variety: ${highest_price.variety}` : ''}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-gray-50 rounded-xl p-5 border border-gray-200 text-gray-500 text-sm flex items-center justify-center">
            No highest price record available.
          </div>
        )}

        {/* Lowest Price Card */}
        {lowest_price ? (
          <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-xl shadow-md p-5 border border-emerald-200 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                  <TrendingDown className="h-3.5 w-3.5" /> Lowest Price Recorded
                </span>
                <span className="text-xs text-gray-500 flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> {lowest_price.arrival_date}
                </span>
              </div>
              <div className="text-3xl font-extrabold text-emerald-700 mt-2">
                ₹{lowest_price.price.toLocaleString('en-IN')} <span className="text-xs font-normal text-gray-600">/ Quintal</span>
              </div>
              <div className="text-xs text-gray-600 mt-1">₹{(lowest_price.price / 100).toFixed(2)} / kg</div>
            </div>

            <div className="mt-4 pt-3 border-t border-emerald-200/60 flex items-center gap-2 text-gray-800">
              <Building2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
              <div>
                <span className="font-semibold">{lowest_price.market_name}</span>
                <span className="text-xs text-gray-500 block">District: {lowest_price.district_name} {lowest_price.variety ? `• Variety: ${lowest_price.variety}` : ''}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-gray-50 rounded-xl p-5 border border-gray-200 text-gray-500 text-sm flex items-center justify-center">
            No lowest price record available.
          </div>
        )}
      </div>

      {/* Nearest-to-Farthest Price Table */}
      <div className="bg-white rounded-xl shadow-md border border-gray-100 overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <h3 className="text-base font-semibold text-gray-800">Prices Across Karnataka APMCs (Nearest to Farthest)</h3>
          <p className="text-xs text-gray-500">Sorted by geospatial distance from your reference pincode</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                <th className="py-3 px-4 font-semibold">Distance</th>
                <th className="py-3 px-4 font-semibold">APMC Market</th>
                <th className="py-3 px-4 font-semibold">District</th>
                <th className="py-3 px-4 font-semibold">Variety / Grade</th>
                <th className="py-3 px-4 font-semibold text-right">Min Price (₹/Q)</th>
                <th className="py-3 px-4 font-semibold text-right">Modal Price (₹/Q)</th>
                <th className="py-3 px-4 font-semibold text-right">Max Price (₹/Q)</th>
                <th className="py-3 px-4 font-semibold">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {prices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-gray-500">
                    No comparison prices found for {commodity}.
                  </td>
                </tr>
              ) : (
                prices.map((item, idx) => (
                  <tr key={idx} className="hover:bg-emerald-50/40 transition-colors">
                    <td className="py-3 px-4 font-bold text-emerald-700 flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-emerald-600" /> {item.distance_km} km
                    </td>
                    <td className="py-3 px-4 font-semibold text-gray-900">
                      {item.market_name}
                    </td>
                    <td className="py-3 px-4 text-gray-600 text-xs">
                      {item.district_name}
                    </td>
                    <td className="py-3 px-4 text-gray-500 text-xs">
                      {item.variety || '-'} {item.grade ? `(${item.grade})` : ''}
                    </td>
                    <td className="py-3 px-4 text-right text-gray-700">
                      ₹{item.min_price != null ? item.min_price.toLocaleString('en-IN') : '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-800">
                      ₹{item.modal_price != null ? item.modal_price.toLocaleString('en-IN') : '-'}
                    </td>
                    <td className="py-3 px-4 text-right text-gray-700">
                      ₹{item.max_price != null ? item.max_price.toLocaleString('en-IN') : '-'}
                    </td>
                    <td className="py-3 px-4 text-xs text-gray-500">
                      {item.arrival_date}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
