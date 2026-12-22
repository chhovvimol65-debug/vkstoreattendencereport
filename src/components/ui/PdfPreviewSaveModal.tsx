import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderOpen,
  Loader2,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { saveBlobWithPicker, type SaveFileResult } from '../../utils/fileSave';
import type { PdfOrientation } from '../../utils/pdfConfig';

export interface RenderedPdfPreviewBundle {
  pageDataUrls: string[];
  blob: Blob;
  filename: string;
  orientation: PdfOrientation;
}

interface PdfPreviewSaveModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  initialOrientation?: PdfOrientation;
  renderPdf: (orientation: PdfOrientation) => Promise<RenderedPdfPreviewBundle>;
  onSaved?: (result: SaveFileResult & { orientation: PdfOrientation }) => void;
  onClose: () => void;
}

export const PdfPreviewSaveModal: React.FC<PdfPreviewSaveModalProps> = ({
  isOpen,
  title,
  subtitle,
  initialOrientation = 'landscape',
  renderPdf,
  onSaved,
  onClose,
}) => {
  const orientation: PdfOrientation = initialOrientation;
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [pageDataUrls, setPageDataUrls] = useState<string[]>([]);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [filename, setFilename] = useState<string>('');
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderSeed, setRenderSeed] = useState<number>(0);

  useEffect(() => {
    if (isOpen) {
      setCurrentPage(0);
      setRenderError(null);
    }
  }, [isOpen, initialOrientation]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    document.body.classList.add('pdf-modal-printing');
    return () => {
      document.body.classList.remove('pdf-modal-printing');
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsRendering(true);
    setRenderError(null);
    setCurrentPage(0);

    renderPdf(orientation)
      .then((res) => {
        if (cancelled) return;
        setPageDataUrls(res.pageDataUrls);
        setPdfBlob(res.blob);
        setFilename(res.filename);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPageDataUrls([]);
        setPdfBlob(null);
        setRenderError(
          err instanceof Error ? err.message : 'មិនអាចបង្កើតគំរូ PDF បានទេ សូមព្យាយាមម្តងទៀត។'
        );
      })
      .finally(() => {
        if (!cancelled) setIsRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, orientation, renderPdf, renderSeed]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const totalPages = pageDataUrls.length;
  const safePageIndex = Math.min(currentPage, Math.max(0, totalPages - 1));
  const currentDataUrl = pageDataUrls[safePageIndex] || '';

  const handleSaveToFolder = async () => {
    if (!pdfBlob || isRendering || isSaving) return;
    setIsSaving(true);
    try {
      const saveResult = await saveBlobWithPicker(pdfBlob, {
        suggestedName: filename || 'Report.pdf',
        description: 'PDF Document (*.pdf)',
        mimeType: 'application/pdf',
        extensions: ['.pdf'],
      });
      if (saveResult.cancelled) return;
      onSaved?.({ ...saveResult, orientation });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <>
      <style media="print">{`@page { size: A4 ${orientation}; margin: 4mm; }`}</style>
      <div
        className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 no-print"
      onClick={() => {
        if (!isSaving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-preview-save-title"
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="pdf-preview-save-title"
                className="text-base font-bold text-slate-900 truncate"
              >
                {title}
              </h3>
              {subtitle && (
                <p className="text-[13.5px] text-slate-600 truncate mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={pageDataUrls.length === 0 || isRendering || isSaving}
              onClick={() => window.print()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[13.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>ព្រីន (Print A4)</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              aria-label="បិទ"
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-toolbar: Page Navigation & Filename */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[13px] shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-slate-700">
            <span className="font-semibold">ឈ្មោះឯកសារ៖</span>
            <span className="font-mono font-bold text-slate-900 truncate">
              {filename || 'កំពុងរៀបចំ...'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {totalPages > 0 && (
              <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                <button
                  type="button"
                  disabled={safePageIndex <= 0 || isRendering}
                  onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                  aria-label="ទំព័រមុន"
                  className="p-1 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono tabular-nums font-bold text-slate-800 px-1.5">
                  ទំព័រ {safePageIndex + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePageIndex >= totalPages - 1 || isRendering}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
                  aria-label="ទំព័របន្ទាប់"
                  className="p-1 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Preview Canvas Viewport */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-6 flex items-start justify-center min-h-[340px]">
          {isRendering ? (
            <div className="my-auto flex flex-col items-center justify-center gap-3 py-16 text-slate-600">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
              <div className="text-sm font-semibold">កំពុងរៀបចំគំរូទំព័រ A4 PDF...</div>
            </div>
          ) : renderError ? (
            <div className="my-auto max-w-md bg-white border border-rose-200 rounded-2xl p-6 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
              <div className="text-sm font-bold text-slate-900">មិនអាចបង្ហាញគំរូ PDF បានទេ</div>
              <p className="text-[13.5px] text-rose-700">{renderError}</p>
              <button
                type="button"
                onClick={() => setRenderSeed((s) => s + 1)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>ព្យាយាមម្តងទៀត</span>
              </button>
            </div>
          ) : currentDataUrl ? (
            <div
              className={`w-full ${
                orientation === 'landscape' ? 'max-w-4xl' : 'max-w-2xl'
              } bg-white rounded-xl border border-slate-300 shadow-lg overflow-hidden`}
            >
              <img
                src={currentDataUrl}
                alt={`គំរូ PDF ទំព័រទី ${safePageIndex + 1}`}
                className="w-full h-auto block select-none"
              />
            </div>
          ) : null}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-[13px] text-slate-600">
            ពិនិត្យទំព័រ A4 ខាងលើ រួចចុច «ព្រីន (Print A4)» ឬជ្រើសរើស Folder រក្សាទុក PDF។
          </p>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer disabled:opacity-50 transition-colors"
            >
              បោះបង់
            </button>
            <button
              type="button"
              disabled={!pdfBlob || isRendering || isSaving}
              onClick={() => void handleSaveToFolder()}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <FolderOpen className="w-4 h-4 shrink-0" />
              )}
              <span>
                {isSaving ? 'កំពុងរក្សាទុក...' : 'រក្សាទុក PDF (ជ្រើសរើស Folder)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>

      {pageDataUrls.length > 0 && (
        <div className="pdf-print-sheet pdf-print-sheet--modal bg-white">
          {pageDataUrls.map((url, idx) => (
            <div
              key={`pdf-print-${idx}`}
              className="pdf-print-page w-full flex items-center justify-center"
            >
              <img
                src={url}
                alt={`ទំព័រ A4 ទី ${idx + 1}`}
                className="max-w-full max-h-[calc(100vh-2mm)] w-auto h-auto mx-auto block object-contain"
              />
            </div>
          ))}
        </div>
      )}
    </>,
    document.body
  );
};
