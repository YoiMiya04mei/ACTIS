import React, { useId } from 'react';
import { MapPin } from 'lucide-react';

export const VISIT_LOCATION_OPTIONS = [
  'Data Center Neucentrix Karet',
  'Data Center Neucentrix Lembong',
  'Data Center Neucentrix Kaliasem',
  'Data Center Neucentrix Batam',
] as const;

export const DEFAULT_VISIT_LOCATION = VISIT_LOCATION_OPTIONS[0];

interface VisitLocationSectionProps {
  value: string;
  onChange: (location: string) => void;
  error?: string;
}

/**
 * Shared section for selecting or entering the visit location in Surat Tugas & Berita Acara forms.
 */
export const VisitLocationSection: React.FC<VisitLocationSectionProps> = ({
  value,
  onChange,
  error,
}) => {
  const datalistId = useId();

  return (
    <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs space-y-3">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <span className="text-xs font-bold uppercase tracking-wider text-blue-600 flex items-center gap-1.5">
          <MapPin className="w-4 h-4" /> 3. Lokasi Visit
        </span>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Nama Lokasi / Data Center / Gedung <span className="text-rose-500">*</span>
        </label>
        <input
          type="text"
          list={datalistId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={`Contoh: ${DEFAULT_VISIT_LOCATION}`}
          className={`w-full bg-white border rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 shadow-xs ${
            error
              ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
              : 'border-slate-300 focus:ring-blue-500/20 focus:border-blue-600'
          }`}
        />
        <datalist id={datalistId}>
          {VISIT_LOCATION_OPTIONS.map((loc) => (
            <option key={loc} value={loc} />
          ))}
        </datalist>

        {error && (
          <p className="text-[10px] text-rose-500 mt-1 font-medium">{error}</p>
        )}
      </div>

      {/* Quick Location Pills */}
      <div className="flex flex-wrap gap-1.5 pt-1">
        {VISIT_LOCATION_OPTIONS.map((loc) => (
          <button
            key={loc}
            type="button"
            onClick={() => onChange(loc)}
            className={`text-[11px] px-2.5 py-1 rounded-full transition-colors border shadow-xs cursor-pointer ${
              value === loc
                ? 'bg-blue-50 text-blue-700 border-blue-300 font-semibold'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200 font-medium'
            }`}
          >
            {loc}
          </button>
        ))}
      </div>
    </div>
  );
};
