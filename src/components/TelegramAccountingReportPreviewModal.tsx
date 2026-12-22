import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  FileText,
  MessageSquare,
  Download,
  Send,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calendar,
} from 'lucide-react';
import type { AccountingDivisionId, AccountingEntry } from '../types';
import {
  buildAccountingDailyReportData,
  buildDailyAccountingTelegramMessage,
  formatAccountingKhr,
} from '../services/accountingReport';
import { generateBrowserAccountingPdfBlob } from '../services/accountingPdf';
import { getPhnomPenhDateAndTime } from '../services/dailyReport';
import { saveBlobWithPicker } from '../utils/fileSave';
import type { PdfOrientation } from '../utils/pdfConfig';

interface TelegramAccountingReportPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeName: string;
  telegramToken: string;
  telegramChatId: string;
  exchangeRate: number;
  divisionLabels: Record<AccountingDivisionId, string>;
  entries: AccountingEntry[];
  onSendBundle: (overrides: {
    token: string;
    chatId: string;
    storeName: string;
    dateStr: string;
    isManual: boolean;
    preRenderedPdfBlob?: Blob;
    preRenderedFilename?: string;
  }) => Promise<{ success: boolean; message: string; sentDate: string }>;
}

/**
 * Safely renders Telegram HTML tags (<b>, <i>, <code>) as React elements without dangerouslySetInnerHTML.
 */
function renderSafeTelegramPreviewLines(rawHtml: string): React.ReactNode[] {
  const unescapeEntities = (s: string) =>
    s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

  return rawHtml.split('\n').map((line, lineIdx) => {
    const tokens = line.split(/(<b>.*?<\/b>|<i>.*?<\/i>|<code>.*?<\/code>)/g);
    return (
      <div key={lineIdx} className={line.trim() === '' ? 'h-2.5' : 'leading-relaxed'}>
        {tokens.map((part, partIdx) => {
          if (part.startsWith('<b>') && part.endsWith('</b>')) {
            return (
              <strong key={partIdx} className="font-bold text-slate-900">
                {unescapeEntities(part.slice(3, -4))}
              </strong>
            );
          }
          if (part.startsWith('<i>') && part.endsWith('</i>')) {
            return (
              <em key={partIdx} className="italic text-slate-600">
                {unescapeEntities(part.slice(3, -4))}
              </em>
            );
          }
          if (part.startsWith('<code>') && part.endsWith('</code>')) {
            return (
              <code
                key={partIdx}
                className="font-mono text-[0.92em] bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded-md border border-slate-200/70 tabular-nums"
              >
                {unescapeEntities(part.slice(6, -7))}
              </code>
            );
          }
          return <span key={partIdx}>{unescapeEntities(part)}</span>;
        })}
      </div>
    );
  });
}

export const TelegramAccountingReportPreviewModal: React.FC<
  TelegramAccountingReportPreviewModalProps
> = ({
  isOpen,
  onClose,
  storeName,
  telegramToken,
  telegramChatId,
  exchangeRate,
  divisionLabels,
  entries,
  onSendBundle,
}) => {
  const [activeTab, setActiveTab] = useState<'pdf' | 'message'>('pdf');
  const [pdfOrientation, setPdfOrientation] = useState<PdfOrientation>('portrait');
  const [selectedDate, setSelectedDate] = useState<string>(
    () => getPhnomPenhDateAndTime().dateStr
  );
  const [currentPage, setCurrentPage] = useState(0);
  const [pageDataUrls, setPageDataUrls] = useState<string[]>([]);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfFilename, setPdfFilename] = useState<string>('');
  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedDate(getPhnomPenhDateAndTime().dateStr);
    }
  }, [isOpen]);

  const reportData = useMemo(() => {
    const clock = getPhnomPenhDateAndTime();
    return buildAccountingDailyReportData({
      storeName: storeName.trim() || 'VK Store',
      dateStr: selectedDate || clock.dateStr,
      reportTimeStr: clock.displayTime,
      exchangeRate: Math.max(1, Number(exchangeRate) || 4000),
      divisionLabels,
      entries,
      isManual: true,
    });
  }, [storeName, selectedDate, exchangeRate, divisionLabels, entries]);

  const telegramMessageHtml = useMemo(
    () => buildDailyAccountingTelegramMessage(reportData),
    [reportData]
  );

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsRendering(true);
    setRenderError(null);
    setSendFeedback(null);
    setCurrentPage(0);

    generateBrowserAccountingPdfBlob(reportData.pdfPayload, pdfOrientation)
      .then((res) => {
        if (cancelled) return;
        setPageDataUrls(res.pageDataUrls);
        setPdfBlob(res.blob);
        setPdfFilename(`Accounting-Report-${reportData.dateStr}.pdf`);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRenderError(
          err instanceof Error ? err.message : 'មិនអាចបង្កើតគំរូ PDF គណនេយ្យបានទេ'
        );
      })
      .finally(() => {
        if (!cancelled) setIsRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, reportData, pdfOrientation]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const totalPages = pageDataUrls.length;
  const safePageIndex = Math.min(currentPage, Math.max(0, totalPages - 1));
  const isTelegramConfigured = Boolean(telegramToken.trim() && telegramChatId.trim());
  const effectiveFilename = pdfFilename || `Accounting-Report-${reportData.dateStr}.pdf`;

  const handleDownloadPdf = async () => {
    if (!pdfBlob) return;
    await saveBlobWithPicker(pdfBlob, {
      suggestedName: effectiveFilename,
      description: 'PDF Document (*.pdf)',
      mimeType: 'application/pdf',
      extensions: ['.pdf'],
    });
  };

  const handleSendToTelegram = async () => {
    if (!isTelegramConfigured) {
      setSendFeedback({
        text: 'សូមបញ្ចូល Bot Token និង Chat ID របស់ Bot គណនេយ្យជាមុនសិន។',
        type: 'error',
      });
      return;
    }

    setIsSending(true);
    setSendFeedback(null);
    try {
      const res = await onSendBundle({
        token: telegramToken.trim(),
        chatId: telegramChatId.trim(),
        storeName: storeName.trim() || 'VK Store',
        dateStr: reportData.dateStr,
        isManual: true,
        preRenderedPdfBlob: pdfBlob || undefined,
        preRenderedFilename: effectiveFilename,
      });
      setSendFeedback({ text: res.message, type: res.success ? 'success' : 'error' });
    } catch (err: unknown) {
      setSendFeedback({
        text: err instanceof Error ? err.message : 'បរាជ័យក្នុងការផ្ញើទៅ Telegram',
        type: 'error',
      });
    } finally {
      setIsSending(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tg-acc-preview-title"
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <h3
              id="tg-acc-preview-title"
              className="text-sm sm:text-base font-bold text-slate-900 truncate"
            >
              គំរូរបាយការណ៍គណនេយ្យ Telegram (Executive PDF)
            </h3>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 truncate tabular-nums">
              <span>{reportData.storeName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{reportData.dateStr}</span>
              <span aria-hidden="true">·</span>
              <span>{reportData.dayEntries.length} ប្រតិបត្តិការ</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700">
              <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                aria-label="ជ្រើសរើសកាលបរិច្ឆេទរបាយការណ៍គណនេយ្យ"
                className="bg-transparent font-mono text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
              />
            </label>

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/80">
              <button
                type="button"
                onClick={() => setActiveTab('pdf')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'pdf'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-indigo-600" />
                <span>ទម្រង់ PDF (Executive)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('message')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'message'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                <span>សារសង្ខេប Telegram</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="បិទផ្ទាំងគំរូ"
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Content Stage */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 bg-slate-50/70 space-y-3">
          {activeTab === 'pdf' ? (
            <>
              {/* Summary & Pagination Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-white px-3.5 py-2.5 rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  <span>
                    ចំណូលសរុប ({reportData.totalIncomeCount}):{' '}
                    <strong className="text-emerald-700 font-mono">
                      +{formatAccountingKhr(reportData.totalIncomeKhr)}
                    </strong>
                  </span>
                  {reportData.hasIncomeVerification && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span>
                        ជាក់ស្តែង:{' '}
                        <strong className="text-slate-900 font-mono">
                          {formatAccountingKhr(reportData.totalActualCashKhr)}
                        </strong>
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span>
                        បាញ់ QR:{' '}
                        <strong className="text-sky-700 font-mono">
                          {formatAccountingKhr(reportData.totalQrIncomeKhr)}
                        </strong>
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span>
                        ផ្ទៀងផ្ទាត់:{' '}
                        <strong
                          className={
                            reportData.verification.status === 'matched'
                              ? 'text-emerald-700'
                              : reportData.verification.status === 'none'
                                ? 'text-slate-500'
                                : 'text-rose-600'
                          }
                        >
                          {reportData.verification.label}
                        </strong>
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>
                    ចំណាយ ({reportData.totalExpenseCount}):{' '}
                    <strong className="text-rose-600 font-mono">
                      -{formatAccountingKhr(reportData.totalExpenseKhr)}
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>
                    សមតុល្យសុទ្ធ:{' '}
                    <strong
                      className={`font-mono ${
                        reportData.totalNetKhr >= 0 ? 'text-indigo-700' : 'text-rose-600'
                      }`}
                    >
                      {reportData.totalNetKhr < 0 ? '-' : ''}
                      {formatAccountingKhr(Math.abs(reportData.totalNetKhr))}
                    </strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* PDF Page Orientation Toggle */}
                  <div
                    role="group"
                    aria-label="ជម្រើសទម្រង់ទំព័រ PDF"
                    className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80"
                  >
                    <button
                      type="button"
                      onClick={() => setPdfOrientation('portrait')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        pdfOrientation === 'portrait'
                          ? 'bg-white text-indigo-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      បញ្ឈរ (Portrait)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfOrientation('landscape')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        pdfOrientation === 'landscape'
                          ? 'bg-white text-indigo-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ផ្ដេក (Landscape)
                    </button>
                  </div>

                  {totalPages > 0 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                        disabled={safePageIndex <= 0}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        aria-label="ទំព័រមុន"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2 font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        ទំព័រ {safePageIndex + 1} / {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
                        disabled={safePageIndex >= totalPages - 1}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        aria-label="ទំព័របន្ទាប់"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* A4 Page Viewport */}
              <div className="bg-slate-200/70 rounded-xl border border-slate-200 p-3 sm:p-5 flex justify-center">
                {isRendering ? (
                  <div
                    className={`w-full bg-white rounded-lg border border-slate-200 shadow-sm flex flex-col items-center justify-center gap-2.5 text-slate-500 ${
                      pdfOrientation === 'landscape'
                        ? 'max-w-[780px] aspect-[1754/1240]'
                        : 'max-w-[640px] aspect-[1240/1754]'
                    }`}
                  >
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                    <span className="text-xs font-semibold">
                      កំពុងរៀបចំគំរូ PDF របាយការណ៍គណនេយ្យ...
                    </span>
                  </div>
                ) : renderError ? (
                  <div
                    className={`w-full py-16 bg-white rounded-lg border border-rose-200 text-center text-rose-700 text-xs font-semibold ${
                      pdfOrientation === 'landscape' ? 'max-w-[780px]' : 'max-w-[640px]'
                    }`}
                  >
                    {renderError}
                  </div>
                ) : pageDataUrls[safePageIndex] ? (
                  <img
                    src={pageDataUrls[safePageIndex]}
                    alt={`គំរូរបាយការណ៍គណនេយ្យ PDF ទំព័រ ${safePageIndex + 1}`}
                    className={`w-full rounded-lg shadow-lg border border-slate-300/80 bg-white ${
                      pdfOrientation === 'landscape' ? 'max-w-[780px]' : 'max-w-[640px]'
                    }`}
                  />
                ) : null}
              </div>
            </>
          ) : (
            <div className="max-w-xl mx-auto space-y-3">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 text-xs sm:text-sm text-slate-800 space-y-1">
                {renderSafeTelegramPreviewLines(telegramMessageHtml)}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate font-mono">
                      {effectiveFilename}
                    </p>
                    <p className="text-xs text-slate-500">
                      ភ្ជាប់មកជាមួយសារសង្ខេបខាងលើ ({totalPages || 1} ទំព័រ A4)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('pdf')}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  មើលទម្រង់ PDF
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {sendFeedback ? (
              <div
                role="status"
                className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 border max-w-full ${
                  sendFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {sendFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                )}
                <span className="truncate">{sendFeedback.text}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                disabled={!pdfBlob || isRendering}
                className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-indigo-600" />
                <span>ទាញយក PDF</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {sendFeedback && (
              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                disabled={!pdfBlob || isRendering}
                className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-indigo-600" />
                <span>ទាញយក PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              បិទ
            </button>
            <button
              type="button"
              onClick={() => void handleSendToTelegram()}
              disabled={isSending || isRendering || !pdfBlob}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {isSending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isSending ? 'កំពុងផ្ញើ...' : 'ផ្ញើចូល Telegram (សារ + PDF)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
