import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, X } from 'lucide-react';
import type { PdfOrientation } from '../../utils/pdfConfig';

interface PdfOrientationDialogProps {
  isOpen: boolean;
  reportTitle: string;
  reportSubtitle?: string;
  defaultOrientation?: PdfOrientation;
  isExporting?: boolean;
  onConfirm: (orientation: PdfOrientation) => void;
  onClose: () => void;
}

export const PdfOrientationDialog: React.FC<PdfOrientationDialogProps> = ({
  isOpen,
  reportTitle,
  reportSubtitle,
  defaultOrientation = 'landscape',
  isExporting = false,
  onConfirm,
  onClose,
}) => {
  const [selected, setSelected] = useState<PdfOrientation>(defaultOrientation);

  useEffect(() => {
    if (isOpen) {
      setSelected(defaultOrientation);
    }
  }, [isOpen, defaultOrientation]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isExporting, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      onClick={() => {
        if (!isExporting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-orientation-dialog-title"
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden font-siemreap"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="pdf-orientation-dialog-title"
                className="text-base font-bold text-slate-900"
              >
                ជ្រើសរើសទម្រង់ទំព័រ PDF
              </h3>
              <p className="text-[13.5px] text-slate-600 mt-0.5 truncate">
                {reportTitle}
                {reportSubtitle ? ` · ${reportSubtitle}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            aria-label="បិទ"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Orientation Options */}
        <div className="p-5 space-y-4">
          <p className="text-[13.5px] text-slate-600">
            សូមជ្រើសរើសទម្រង់ក្រដាស A4 មុនពេលទាញយកឯកសារ PDF៖
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Portrait Option */}
            <button
              type="button"
              onClick={() => setSelected('portrait')}
              className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-3 ${
                selected === 'portrait'
                  ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/15'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <div className="w-9 h-12 rounded-md border-2 border-current flex flex-col justify-center gap-1 px-1.5 text-indigo-700 bg-white">
                  <span className="h-0.5 w-full bg-current opacity-50 rounded-full" />
                  <span className="h-0.5 w-4/5 bg-current opacity-40 rounded-full" />
                  <span className="h-0.5 w-full bg-current opacity-40 rounded-full" />
                </div>
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    selected === 'portrait' ? 'border-indigo-600' : 'border-slate-300'
                  }`}
                >
                  {selected === 'portrait' && (
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                  )}
                </span>
              </div>

              <div>
                <div className="text-sm font-bold text-slate-900">បញ្ឈរ (Portrait)</div>
                <div className="text-[12.5px] text-slate-600 mt-0.5 leading-snug">
                  សម្រាប់របាយការណ៍ដែលមានខ្លឹមសារតាមបណ្តោយ A4
                </div>
              </div>
            </button>

            {/* Landscape Option */}
            <button
              type="button"
              onClick={() => setSelected('landscape')}
              className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-3 ${
                selected === 'landscape'
                  ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/15'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <div className="w-12 h-9 rounded-md border-2 border-current flex flex-col justify-center gap-1 px-1.5 text-indigo-700 bg-white my-1.5">
                  <span className="h-0.5 w-full bg-current opacity-50 rounded-full" />
                  <span className="h-0.5 w-4/5 bg-current opacity-40 rounded-full" />
                  <span className="h-0.5 w-full bg-current opacity-40 rounded-full" />
                </div>
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    selected === 'landscape' ? 'border-indigo-600' : 'border-slate-300'
                  }`}
                >
                  {selected === 'landscape' && (
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                  )}
                </span>
              </div>

              <div>
                <div className="text-sm font-bold text-slate-900">ផ្ដេក (Landscape)</div>
                <div className="text-[12.5px] text-slate-600 mt-0.5 leading-snug">
                  សម្រាប់របាយការណ៍ដែលមានតារាង ឬទិន្នន័យច្រើនជួរឈរ
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer disabled:opacity-50 transition-colors"
          >
            បោះបង់
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => onConfirm(selected)}
            className="min-h-[40px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{isExporting ? 'កំពុងបង្កើត PDF...' : 'ទាញយក PDF'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
