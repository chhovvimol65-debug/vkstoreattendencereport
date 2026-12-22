import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';
import { buildPayslipReadyTelegramMessage } from '../services/telegram';

interface TelegramPayslipAlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeName: string;
  monthYear: string;
  totalEmployees: number;
  sentCount: number;
  pendingCount: number;
  senderName: string;
  telegramToken?: string;
  telegramChatId?: string;
  onSendAlert: (message: string) => Promise<{ success: boolean; message: string }>;
}

/**
 * Safely renders simple Telegram HTML tags (<b>, <i>) as React elements without dangerouslySetInnerHTML.
 */
function renderSafeTelegramLines(rawHtml: string): React.ReactNode[] {
  const unescapeEntities = (s: string) =>
    s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

  return rawHtml.split('\n').map((line, lineIdx) => {
    const tokens = line.split(/(<b>.*?<\/b>|<i>.*?<\/i>)/g);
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
          return <span key={partIdx}>{unescapeEntities(part)}</span>;
        })}
      </div>
    );
  });
}

export const TelegramPayslipAlertModal: React.FC<TelegramPayslipAlertModalProps> = ({
  isOpen,
  onClose,
  storeName,
  monthYear,
  totalEmployees,
  sentCount,
  pendingCount,
  senderName,
  telegramToken = '',
  telegramChatId = '',
  onSendAlert,
}) => {
  const [customNote, setCustomNote] = useState<string>('');
  const [includeSummaryCounts, setIncludeSummaryCounts] = useState<boolean>(true);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [sendFeedback, setSendFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCustomNote('');
      setIncludeSummaryCounts(true);
      setSendFeedback(null);
    }
  }, [isOpen, monthYear]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSending) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSending, onClose]);

  const messageHtml = useMemo(
    () =>
      buildPayslipReadyTelegramMessage({
        storeName: storeName.trim() || 'VK Store',
        monthYear,
        totalEmployees,
        sentCount,
        pendingCount,
        includeSummaryCounts,
        customNote,
        senderName,
      }),
    [
      storeName,
      monthYear,
      totalEmployees,
      sentCount,
      pendingCount,
      includeSummaryCounts,
      customNote,
      senderName,
    ]
  );

  if (!isOpen || typeof document === 'undefined') return null;

  const hasClientBotConfig = Boolean(telegramToken.trim() && telegramChatId.trim());

  const handleSend = async () => {
    if (isSending) return;
    setIsSending(true);
    setSendFeedback(null);
    try {
      const res = await onSendAlert(messageHtml);
      setSendFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
    } catch (err: unknown) {
      setSendFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'មិនអាចផ្ញើសារ Telegram បានទេ',
      });
    } finally {
      setIsSending(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 no-print"
      onClick={() => {
        if (!isSending) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tg-payslip-alert-title"
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="tg-payslip-alert-title"
                className="text-base font-bold text-slate-900 truncate"
              >
                ផ្ញើសារជូនដំណឹង Pay Slip ទៅ Telegram (ជារួម)
              </h3>
              <p className="text-[13.5px] text-slate-600 truncate mt-0.5 tabular-nums">
                Bot វត្តមាន · ខែ {monthYear} · បុគ្គលិក {totalEmployees} នាក់ (មិនបង្ហាញតួលេខប្រាក់ខែ)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSending}
            onClick={onClose}
            aria-label="បិទ"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!hasClientBotConfig && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[13.5px] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                ក្នុងការកំណត់ Frontend មិនទាន់ឃើញ Telegram Bot Token / Chat ID វត្តមានទេ (ប្រព័ន្ធនឹងព្យាយាមផ្ញើតាម Server config ប្រសិនបើមានកំណត់នៅលើ Server)។
              </span>
            </div>
          )}

          {/* Options */}
          <div className="space-y-3">
            <label className="flex items-center gap-2.5 text-[14px] font-semibold text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSummaryCounts}
                onChange={(e) => setIncludeSummaryCounts(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <span>បង្ហាញចំនួនបុគ្គលិកសរុប និងចំនួនរង់ចាំពិនិត្យក្នុងសារ</span>
            </label>

            <div>
              <label
                htmlFor="tg-payslip-note-input"
                className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
              >
                កំណត់សម្គាល់បន្ថែម (ស្រេចចិត្ត — ឧ. កាលកំណត់ចុងក្រោយ)
              </label>
              <textarea
                id="tg-payslip-note-input"
                rows={2}
                maxLength={250}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="ឧ. សូមមេត្តាពិនិត្យ និងបញ្ជាក់ឱ្យបានមុនម៉ោង 5:00 PM ថ្ងៃនេះ..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600"
              />
            </div>
          </div>

          {/* Live Preview */}
          <div>
            <div className="text-[13px] font-bold text-slate-600 mb-2">
              គំរូសារដែលនឹងផ្ញើចូល Telegram Group៖
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-[14.5px] text-slate-800 space-y-1 font-siemreap">
              {renderSafeTelegramLines(messageHtml)}
            </div>
          </div>

          {sendFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-[13.5px] font-semibold flex items-start gap-2.5 ${
                sendFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {sendFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span>{sendFeedback.text}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isSending}
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer disabled:opacity-50 transition-colors"
          >
            បិទ
          </button>
          <button
            type="button"
            disabled={isSending}
            onClick={() => void handleSend()}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            {isSending ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Send className="w-4 h-4 shrink-0" />
            )}
            <span>{isSending ? 'កំពុងផ្ញើ...' : 'ផ្ញើចូល Telegram ឥឡូវ'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
