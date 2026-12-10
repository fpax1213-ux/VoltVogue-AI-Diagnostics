import React, { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { FAULT_CATALOG, FaultCatalogEntry } from '../data/voltVogueData';
import type { ProtocolProfileId } from '../firebase';

interface FaultCatalogViewProps {
  protocolProfile: ProtocolProfileId;
  onChangeProtocolProfile: (profile: ProtocolProfileId) => void;
  onLoadFaultToDiagnostics: (entry: FaultCatalogEntry) => void;
}

const CATEGORIES = ['All', 'Motor & Hall', 'Sensor & Input', 'Power & BMS', 'Communication'] as const;

export const FaultCatalogView: React.FC<FaultCatalogViewProps> = ({
  protocolProfile,
  onChangeProtocolProfile,
  onLoadFaultToDiagnostics,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<(typeof CATEGORIES)[number]>('All');

  const filteredFaults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FAULT_CATALOG.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.hexByte.toLowerCase().includes(q) ||
        item.tuyaUart2Meaning.toLowerCase().includes(q) ||
        item.ktS866Meaning.toLowerCase().includes(q) ||
        item.yolinM5Meaning.toLowerCase().includes(q) ||
        item.multimeterTest.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedCategory]);

  const primaryFaults = FAULT_CATALOG.filter((f) => f.isPrimaryActive);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Complete Volt Vogue 20 Multi-Protocol Fault Catalog
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-3xl">
            Compare E0007, E0003, and all standard controller error codes across Tuya Ride / UART No. 2, KT / S866, and Yolin / M5 firmware tables with direct multimeter verification steps.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="catalog-protocol" className="text-xs font-medium text-slate-600">
            Active Protocol:
          </label>
          <select
            id="catalog-protocol"
            value={protocolProfile}
            onChange={(e) => onChangeProtocolProfile(e.target.value as ProtocolProfileId)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          >
            <option value="AUTO">Auto / Multi-Protocol</option>
            <option value="TUYA_UART2">Tuya Ride / UART No. 2</option>
            <option value="KT_S866">KT / S866</option>
            <option value="YOLIN_M5">Yolin / M5</option>
          </select>
        </div>
      </div>

      {/* Primary Focus Pair: E0007 & E0003 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {primaryFaults.map((entry) => (
          <section
            key={entry.code}
            className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-rose-700">
                    ✖ Active Reported Fault · {entry.category}
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {entry.code}{' '}
                    <span className="text-sm font-normal text-slate-500">({entry.hexByte})</span>
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onLoadFaultToDiagnostics(entry)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Load into Decoder
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                <div>
                  <div className="font-semibold text-slate-500">Tuya / UART No. 2</div>
                  <div className="text-slate-900 mt-0.5 leading-snug">{entry.tuyaUart2Meaning}</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-500">KT / S866</div>
                  <div className="text-slate-900 mt-0.5 leading-snug">{entry.ktS866Meaning}</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-500">Yolin / M5</div>
                  <div className="text-slate-900 mt-0.5 leading-snug">{entry.yolinM5Meaning}</div>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="font-semibold text-slate-700">Multimeter Verification Test</div>
                <p className="text-slate-700 leading-relaxed">{entry.multimeterTest}</p>
              </div>
            </div>

            <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
              P-Setting Check: <span className="text-slate-800">{entry.pSettingCheck}</span>
            </div>
          </section>
        ))}
      </div>

      {/* Full Searchable Multi-Protocol Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search E0007, E0003, Hall, UART..."
              aria-label="Search fault codes"
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 pr-3">Code / Hex</th>
                <th className="py-2.5 pr-3">Tuya / UART No. 2</th>
                <th className="py-2.5 pr-3">KT / S866</th>
                <th className="py-2.5 pr-3">Multimeter Verification</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredFaults.map((item) => (
                <tr
                  key={item.code}
                  className={item.isPrimaryActive ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50'}
                >
                  <td className="py-3 pr-3 whitespace-nowrap align-top">
                    <div className="font-mono font-bold text-slate-900">{item.code}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {item.hexByte} · {item.category}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-slate-800 max-w-xs align-top">
                    {item.tuyaUart2Meaning}
                  </td>
                  <td className="py-3 pr-3 text-slate-600 max-w-xs align-top">
                    {item.ktS866Meaning}
                  </td>
                  <td className="py-3 pr-3 text-slate-600 max-w-sm align-top leading-relaxed">
                    {item.multimeterTest}
                  </td>
                  <td className="py-3 text-right whitespace-nowrap align-top">
                    <button
                      type="button"
                      onClick={() => onLoadFaultToDiagnostics(item)}
                      className="text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
                    >
                      Diagnose
                    </button>
                  </td>
                </tr>
              ))}
              {filteredFaults.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No fault codes match &ldquo;{searchQuery}&rdquo;. Clear search to view all {FAULT_CATALOG.length} entries.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
