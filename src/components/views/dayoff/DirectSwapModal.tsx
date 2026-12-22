import React from 'react';
import { AlertTriangle, ArrowLeftRight, CheckCircle2, X } from 'lucide-react';
import { Employee } from '../../../types';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import { SwapErrors } from './dayoff.logic';

interface DirectSwapModalProps {
  activeEmployees: Employee[];
  maxConcurrentOff: number;
  swapEmpAId: string;
  swapDateA: string;
  swapEmpBId: string;
  swapDateB: string;
  swapReason: string;
  swapErrors: SwapErrors;
  swapFormRef: React.RefObject<HTMLFormElement | null>;
  targetDateOverlapPreview: { count: number; willExceed: boolean } | null;
  onSetSwapEmpAId: (val: string) => void;
  onSetSwapDateA: (val: string) => void;
  onSetSwapEmpBId: (val: string) => void;
  onSetSwapDateB: (val: string) => void;
  onSetSwapReason: (val: string) => void;
  onClearSwapErrors: (fields: Array<'empAId' | 'dateA' | 'dateB'>) => void;
  onAttemptClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const DirectSwapModal: React.FC<DirectSwapModalProps> = ({
  activeEmployees,
  maxConcurrentOff,
  swapEmpAId,
  swapDateA,
  swapEmpBId,
  swapDateB,
  swapReason,
  swapErrors,
  swapFormRef,
  targetDateOverlapPreview,
  onSetSwapEmpAId,
  onSetSwapDateA,
  onSetSwapEmpBId,
  onSetSwapDateB,
  onSetSwapReason,
  onClearSwapErrors,
  onAttemptClose,
  onSubmit,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onAttemptClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ArrowLeftRight className="w-5 h-5 text-indigo-600" />
            <h3 className="text-lg font-bold text-slate-900">
              ប្តូរថ្ងៃឈប់បុគ្គលិក (Direct Swap)
            </h3>
          </div>
          <button
            type="button"
            aria-label="បិទទម្រង់"
            onClick={onAttemptClose}
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form ref={swapFormRef} noValidate onSubmit={onSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="admin-swap-empa"
                className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
              >
                បុគ្គលិកទី ១ <span className="text-rose-600">*</span>
              </label>
              <select
                id="admin-swap-empa"
                value={swapEmpAId}
                aria-invalid={Boolean(swapErrors.empAId)}
                onChange={(e) => {
                  onSetSwapEmpAId(e.target.value);
                  onClearSwapErrors(['empAId']);
                }}
                className={getInputValidationClass(
                  Boolean(swapErrors.empAId),
                  'w-full min-h-[44px] px-3 py-2 rounded-xl border bg-slate-50 text-[14.5px]'
                )}
              >
                {activeEmployees.map((emp) => (
                  <option key={emp.emp_id} value={emp.emp_id}>
                    {emp.name} ({emp.emp_id})
                  </option>
                ))}
              </select>
              <FormFieldError message={swapErrors.empAId} />
            </div>

            <div>
              <label
                htmlFor="admin-swap-datea"
                className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
              >
                ថ្ងៃឈប់ដើម (From Date) <span className="text-rose-600">*</span>
              </label>
              <input
                id="admin-swap-datea"
                type="date"
                value={swapDateA}
                aria-invalid={Boolean(swapErrors.dateA)}
                onChange={(e) => {
                  onSetSwapDateA(e.target.value);
                  onClearSwapErrors(['dateA', 'dateB']);
                }}
                className={getInputValidationClass(
                  Boolean(swapErrors.dateA),
                  'w-full min-h-[44px] px-3 py-2 rounded-xl border text-[14.5px] font-mono'
                )}
              />
              <FormFieldError message={swapErrors.dateA} />
            </div>

            <div>
              <label
                htmlFor="admin-swap-empb"
                className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
              >
                ប្តូរជាមួយបុគ្គលិក (ជាជម្រើស)
              </label>
              <select
                id="admin-swap-empb"
                value={swapEmpBId}
                onChange={(e) => {
                  onSetSwapEmpBId(e.target.value);
                  onClearSwapErrors(['dateB']);
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-[14.5px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
              >
                <option value="">— ដូរថ្ងៃឈប់ផ្ទាល់ខ្លួនតែម្នាក់ឯង —</option>
                {activeEmployees
                  .filter((emp) => emp.emp_id !== swapEmpAId)
                  .map((emp) => (
                    <option key={emp.emp_id} value={emp.emp_id}>
                      {emp.name} ({emp.emp_id})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="admin-swap-dateb"
                className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
              >
                ថ្ងៃឈប់ថ្មី (To Date) <span className="text-rose-600">*</span>
              </label>
              <input
                id="admin-swap-dateb"
                type="date"
                value={swapDateB}
                aria-invalid={Boolean(swapErrors.dateB)}
                onChange={(e) => {
                  onSetSwapDateB(e.target.value);
                  onClearSwapErrors(['dateB']);
                }}
                className={getInputValidationClass(
                  Boolean(swapErrors.dateB),
                  'w-full min-h-[44px] px-3 py-2 rounded-xl border text-[14.5px] font-mono'
                )}
              />
              <FormFieldError message={swapErrors.dateB} />
            </div>
          </div>

          {targetDateOverlapPreview && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-[13.5px] flex items-center gap-2 ${
                targetDateOverlapPreview.willExceed
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-sky-50 border-sky-300 text-sky-950'
              }`}
            >
              {targetDateOverlapPreview.willExceed ? (
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-sky-700 shrink-0" />
              )}
              <span>
                ថ្ងៃទី <span className="font-mono font-bold">{swapDateB}</span> បច្ចុប្បន្នមានអ្នកឈប់{' '}
                <span className="font-mono font-bold">{targetDateOverlapPreview.count} នាក់</span>
                {targetDateOverlapPreview.willExceed
                  ? ` (ព្រមាន៖ ជិតដល់ ឬលើសដែនកំណត់ ${maxConcurrentOff} នាក់)`
                  : ' (អាចប្តូរបានដោយសុវត្ថិភាព)'}
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="admin-swap-reason"
              className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
            >
              មូលហេតុ / កំណត់ចំណាំ
            </label>
            <input
              id="admin-swap-reason"
              type="text"
              value={swapReason}
              onChange={(e) => onSetSwapReason(e.target.value)}
              placeholder="ឧ. ជាប់រវល់គ្រួសារ ឬប្តូរវេនប្រចាំសប្តាហ៍"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-slate-200">
            <button
              type="button"
              onClick={onAttemptClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-[14.5px] font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              បោះបង់
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[14.5px] font-bold cursor-pointer"
            >
              បញ្ជាក់ការប្តូរថ្ងៃឈប់
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
