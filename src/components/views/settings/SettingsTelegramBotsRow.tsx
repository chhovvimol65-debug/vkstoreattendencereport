import React from 'react';
import {
  Bot,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Loader2,
  Send,
  Wallet,
} from 'lucide-react';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import type { SettingsFieldErrors } from './settings.logic';

interface SettingsTelegramBotsRowProps {
  telegramToken: string;
  telegramChatId: string;
  dailyReportEnabled: boolean;
  dailyReportTime: string;
  dailyReportLastSentDate?: string;
  isTelegramConfigured: boolean;
  showToken: boolean;
  isTestingTelegram: boolean;
  isSendingDailyReport: boolean;
  accTelegramToken: string;
  accTelegramChatId: string;
  accDailyReportEnabled: boolean;
  accDailyReportTime: string;
  accDailyReportLastSentDate?: string;
  isAccTelegramConfigured: boolean;
  showAccToken: boolean;
  isTestingAccTelegram: boolean;
  isSendingAccReport: boolean;
  fieldErrors: SettingsFieldErrors;
  onClearFieldError: (field: keyof SettingsFieldErrors) => void;
  onChangeTelegramToken: (v: string) => void;
  onChangeTelegramChatId: (v: string) => void;
  onToggleDailyReportEnabled: () => void;
  onChangeDailyReportTime: (v: string) => void;
  onToggleShowToken: () => void;
  onTestTelegram: () => void;
  onOpenDailyPreview: () => void;
  onSendDailyReportNow: () => void;
  onChangeAccTelegramToken: (v: string) => void;
  onChangeAccTelegramChatId: (v: string) => void;
  onToggleAccDailyReportEnabled: () => void;
  onChangeAccDailyReportTime: (v: string) => void;
  onToggleShowAccToken: () => void;
  onTestAccTelegram: () => void;
  onOpenAccountingPreview: () => void;
  onSendAccReportNow: () => void;
  onOpenInstructions: () => void;
}

export const SettingsTelegramBotsRow: React.FC<SettingsTelegramBotsRowProps> = ({
  telegramToken,
  telegramChatId,
  dailyReportEnabled,
  dailyReportTime,
  dailyReportLastSentDate,
  isTelegramConfigured,
  showToken,
  isTestingTelegram,
  isSendingDailyReport,
  accTelegramToken,
  accTelegramChatId,
  accDailyReportEnabled,
  accDailyReportTime,
  accDailyReportLastSentDate,
  isAccTelegramConfigured,
  showAccToken,
  isTestingAccTelegram,
  isSendingAccReport,
  fieldErrors,
  onClearFieldError,
  onChangeTelegramToken,
  onChangeTelegramChatId,
  onToggleDailyReportEnabled,
  onChangeDailyReportTime,
  onToggleShowToken,
  onTestTelegram,
  onOpenDailyPreview,
  onSendDailyReportNow,
  onChangeAccTelegramToken,
  onChangeAccTelegramChatId,
  onToggleAccDailyReportEnabled,
  onChangeAccDailyReportTime,
  onToggleShowAccToken,
  onTestAccTelegram,
  onOpenAccountingPreview,
  onSendAccReportNow,
  onOpenInstructions,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Bot 1: Attendance & HR Bot */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">
                Telegram Bot ១ · វត្តមាន និង HR
              </h3>
              <p className="text-xs text-slate-500">
                ផ្ញើដំណឹង Check-In / Check-Out និងរបាយការណ៍វត្តមានប្រចាំថ្ងៃ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenInstructions}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>របៀបភ្ជាប់</span>
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Telegram Bot Token
            </label>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={telegramToken}
                onChange={(e) => onChangeTelegramToken(e.target.value)}
                placeholder="123456789:ABCdefGHIjklMNO..."
                className="w-full min-h-[42px] pl-3.5 pr-10 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="button"
                onClick={onToggleShowToken}
                aria-label={showToken ? 'លាក់ Token' : 'បង្ហាញ Token'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Group / Chat ID
              </label>
              <input
                type="text"
                value={telegramChatId}
                onChange={(e) => onChangeTelegramChatId(e.target.value)}
                placeholder="-1001234567890"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                ម៉ោងផ្ញើរបាយការណ៍ប្រចាំថ្ងៃ
              </label>
              <input
                type="time"
                value={dailyReportTime}
                aria-invalid={Boolean(fieldErrors.dailyReportTime)}
                onChange={(e) => {
                  onClearFieldError('dailyReportTime');
                  onChangeDailyReportTime(e.target.value);
                }}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                  Boolean(fieldErrors.dailyReportTime)
                )}`}
              />
              <FormFieldError message={fieldErrors.dailyReportTime} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-bold text-slate-800">
                ផ្ញើរបាយការណ៍វត្តមានស្វ័យប្រវត្តិរៀងរាល់ថ្ងៃ
              </p>
              <p className="text-[11px] text-slate-500">
                {dailyReportLastSentDate
                  ? `ផ្ញើចុងក្រោយ: ${dailyReportLastSentDate}`
                  : isTelegramConfigured
                    ? 'Bot រួចរាល់សម្រាប់ផ្ញើ'
                    : 'មិនទាន់កំណត់ Token / Chat ID'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={dailyReportEnabled}
              onClick={onToggleDailyReportEnabled}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                dailyReportEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {dailyReportEnabled ? 'កំពុងបើក' : 'បានបិទ'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onTestTelegram}
            disabled={isTestingTelegram}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {isTestingTelegram ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>តេស្ត Bot</span>
          </button>

          <button
            type="button"
            onClick={onOpenDailyPreview}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-indigo-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>មើល PDF មុនផ្ញើ</span>
          </button>

          <button
            type="button"
            onClick={onSendDailyReportNow}
            disabled={isSendingDailyReport}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ml-auto"
          >
            {isSendingDailyReport ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>ផ្ញើឥឡូវ</span>
          </button>
        </div>
      </section>

      {/* Bot 2: Accounting Bot */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">
                Telegram Bot ២ · គណនេយ្យ (Accounting)
              </h3>
              <p className="text-xs text-slate-500">
                ផ្ញើសារចំណូល/ចំណាយ និងរបាយការណ៍គណនេយ្យប្រចាំថ្ងៃ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenInstructions}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>របៀបភ្ជាប់</span>
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Accounting Bot Token
            </label>
            <div className="relative">
              <input
                type={showAccToken ? 'text' : 'password'}
                value={accTelegramToken}
                onChange={(e) => onChangeAccTelegramToken(e.target.value)}
                placeholder="123456789:ABCdefGHIjklMNO..."
                className="w-full min-h-[42px] pl-3.5 pr-10 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="button"
                onClick={onToggleShowAccToken}
                aria-label={showAccToken ? 'លាក់ Token' : 'បង្ហាញ Token'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {showAccToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Accounting Chat ID
              </label>
              <input
                type="text"
                value={accTelegramChatId}
                onChange={(e) => onChangeAccTelegramChatId(e.target.value)}
                placeholder="-1001234567890"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                ម៉ោងផ្ញើរបាយការណ៍គណនេយ្យ
              </label>
              <input
                type="time"
                value={accDailyReportTime}
                aria-invalid={Boolean(fieldErrors.accDailyReportTime)}
                onChange={(e) => {
                  onClearFieldError('accDailyReportTime');
                  onChangeAccDailyReportTime(e.target.value);
                }}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                  Boolean(fieldErrors.accDailyReportTime)
                )}`}
              />
              <FormFieldError message={fieldErrors.accDailyReportTime} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-bold text-slate-800">
                ផ្ញើរបាយការណ៍គណនេយ្យស្វ័យប្រវត្តិរៀងរាល់ថ្ងៃ
              </p>
              <p className="text-[11px] text-slate-500">
                {accDailyReportLastSentDate
                  ? `ផ្ញើចុងក្រោយ: ${accDailyReportLastSentDate}`
                  : isAccTelegramConfigured
                    ? 'Bot រួចរាល់សម្រាប់ផ្ញើ'
                    : 'មិនទាន់កំណត់ Token / Chat ID'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={accDailyReportEnabled}
              onClick={onToggleAccDailyReportEnabled}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                accDailyReportEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {accDailyReportEnabled ? 'កំពុងបើក' : 'បានបិទ'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onTestAccTelegram}
            disabled={isTestingAccTelegram}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {isTestingAccTelegram ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>តេស្ត Bot</span>
          </button>

          <button
            type="button"
            onClick={onOpenAccountingPreview}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>មើល PDF មុនផ្ញើ</span>
          </button>

          <button
            type="button"
            onClick={onSendAccReportNow}
            disabled={isSendingAccReport}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ml-auto"
          >
            {isSendingAccReport ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>ផ្ញើឥឡូវ</span>
          </button>
        </div>
      </section>
    </div>
  );
};
