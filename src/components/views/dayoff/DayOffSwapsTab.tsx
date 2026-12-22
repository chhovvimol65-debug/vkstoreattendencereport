import React from 'react';
import { ArrowLeftRight, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { DayOffSwapRequest } from '../../../types';

interface DayOffSwapsTabProps {
  visibleSwaps: DayOffSwapRequest[];
  onOpenDirectSwap: () => void;
  onApproveSwap: (swp: DayOffSwapRequest) => void;
  onRejectSwap: (swp: DayOffSwapRequest) => void;
}

export const DayOffSwapsTab: React.FC<DayOffSwapsTabProps> = ({
  visibleSwaps,
  onOpenDirectSwap,
  onApproveSwap,
  onRejectSwap,
}) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            បញ្ជីសំណើប្តូរថ្ងៃឈប់សម្រាក ({visibleSwaps.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            រាល់សំណើដែលបានអនុម័តនឹងធ្វើបច្ចុប្បន្នភាពប្រតិទិន Day Off ដោយស្វ័យប្រវត្តិ
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenDirectSwap}
          className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>ប្តូរថ្ងៃឈប់ថ្មី</span>
        </button>
      </div>

      {visibleSwaps.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-xs font-semibold border-b border-slate-200">
                <th className="py-3 px-4">កូដសំណើ</th>
                <th className="py-3 px-4">អ្នកស្នើសុំ</th>
                <th className="py-3 px-4">ប្តូរពីថ្ងៃ → ទៅថ្ងៃ</th>
                <th className="py-3 px-4">ប្តូរជាមួយ</th>
                <th className="py-3 px-4">មូលហេតុ</th>
                <th className="py-3 px-4">ស្ថានភាព</th>
                <th className="py-3 px-4 text-right">សកម្មភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleSwaps.map((swp) => (
                <tr key={swp.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono tabular-nums font-semibold text-indigo-600">
                    {swp.swap_id}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{swp.requester_name}</div>
                    <div className="text-xs text-slate-500 font-mono">
                      {swp.requester_emp_id}
                      {swp.department ? ` · ${swp.department}` : ''}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                    <span className="text-slate-500">{swp.from_date}</span>
                    <span className="mx-1.5 text-indigo-600">→</span>
                    <span className="font-bold text-slate-900">{swp.to_date}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-700">
                    {swp.target_name || 'ប្តូរថ្ងៃឈប់ផ្ទាល់ខ្លួន'}
                  </td>
                  <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                    {swp.reason || '—'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {swp.status === 'Approved' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-xs">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>អនុម័ត</span>
                      </span>
                    ) : swp.status === 'Rejected' ? (
                      <span className="inline-flex items-center gap-1 text-rose-700 font-semibold text-xs">
                        <XCircle className="w-3.5 h-3.5 text-rose-600" />
                        <span>បដិសេធ</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-700 font-semibold text-xs">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        <span>រង់ចាំអនុម័ត</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {swp.status === 'Pending' ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onApproveSwap(swp)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-semibold cursor-pointer"
                        >
                          អនុម័ត
                        </button>
                        <button
                          type="button"
                          onClick={() => onRejectSwap(swp)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 text-[13px] font-semibold cursor-pointer"
                        >
                          បដិសេធ
                        </button>
                      </div>
                    ) : (
                      <span className="text-[13px] text-slate-600">
                        {swp.reviewed_by || '—'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="py-14 text-center px-4">
          <ArrowLeftRight className="w-9 h-9 text-slate-400 mx-auto mb-2.5" />
          <p className="text-[15px] font-semibold text-slate-700">
            មិនទាន់មានសំណើប្តូរថ្ងៃឈប់សម្រាកនៅឡើយទេ
          </p>
          <p className="text-[13.5px] text-slate-600 mt-1">
            បុគ្គលិកអាចស្នើប្តូរថ្ងៃឈប់ ឬអ្នកគ្រប់គ្រងអាចប្តូរវេនគ្នានៅទីនេះ
          </p>
        </div>
      )}
    </div>
  );
};
