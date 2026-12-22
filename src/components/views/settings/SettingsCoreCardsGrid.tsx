import React from 'react';
import {
  Building2,
  Coins,
  Crosshair,
  Loader2,
  MapPin,
  QrCode,
} from 'lucide-react';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import type { SettingsFieldErrors } from './settings.logic';

interface SettingsCoreCardsGridProps {
  storeName: string;
  storePhone: string;
  storeAddress: string;
  storeLat: string;
  storeLng: string;
  radius: string;
  maxAccuracy: string;
  currencyCode: 'KHR' | 'USD';
  exchangeRate: string;
  approvalHours: string;
  isCapturingGps: boolean;
  fieldErrors: SettingsFieldErrors;
  onClearFieldError: (field: keyof SettingsFieldErrors) => void;
  onChangeStoreName: (v: string) => void;
  onChangeStorePhone: (v: string) => void;
  onChangeStoreAddress: (v: string) => void;
  onChangeStoreLat: (v: string) => void;
  onChangeStoreLng: (v: string) => void;
  onChangeRadius: (v: string) => void;
  onChangeMaxAccuracy: (v: string) => void;
  onChangeCurrencyCode: (v: 'KHR' | 'USD') => void;
  onChangeExchangeRate: (v: string) => void;
  onChangeApprovalHours: (v: string) => void;
  onCaptureGps: () => void;
  onOpenQrModal: () => void;
}

export const SettingsCoreCardsGrid: React.FC<SettingsCoreCardsGridProps> = ({
  storeName,
  storePhone,
  storeAddress,
  storeLat,
  storeLng,
  radius,
  maxAccuracy,
  currencyCode,
  exchangeRate,
  approvalHours,
  isCapturingGps,
  fieldErrors,
  onClearFieldError,
  onChangeStoreName,
  onChangeStorePhone,
  onChangeStoreAddress,
  onChangeStoreLat,
  onChangeStoreLng,
  onChangeRadius,
  onChangeMaxAccuracy,
  onChangeCurrencyCode,
  onChangeExchangeRate,
  onChangeApprovalHours,
  onCaptureGps,
  onOpenQrModal,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Card 1: Organization Profile */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">ព័ត៌មានស្ថាប័ន / ហាង</h3>
            <p className="text-xs text-slate-500">បង្ហាញលើ Payslip, QR Poster និងរបាយការណ៍</p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              ឈ្មោះស្ថាប័ន / ហាង *
            </label>
            <input
              type="text"
              value={storeName}
              aria-invalid={Boolean(fieldErrors.storeName)}
              onChange={(e) => {
                onClearFieldError('storeName');
                onChangeStoreName(e.target.value);
              }}
              placeholder="VK Store"
              className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-sm ${getInputValidationClass(
                Boolean(fieldErrors.storeName)
              )}`}
            />
            <FormFieldError message={fieldErrors.storeName} />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              លេខទូរស័ព្ទទំនាក់ទំនង
            </label>
            <input
              type="text"
              value={storePhone}
              onChange={(e) => onChangeStorePhone(e.target.value)}
              placeholder="012 345 678"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              អាសយដ្ឋានស្ថាប័ន
            </label>
            <textarea
              rows={2}
              value={storeAddress}
              onChange={(e) => onChangeStoreAddress(e.target.value)}
              placeholder="ភ្នំពេញ..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 resize-none"
            />
          </div>
        </div>
      </section>

      {/* Card 2: GPS Geofence & Office QR */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">ទីតាំង GPS & QR</h3>
              <p className="text-xs text-slate-500">កំណត់កាំស្កេន និងផ្ទាំង QR ការិយាល័យ</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCaptureGps}
            disabled={isCapturingGps}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-800 inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isCapturingGps ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Crosshair className="w-3.5 h-3.5" />
            )}
            <span>ចាប់ GPS</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Latitude *</label>
            <input
              type="text"
              value={storeLat}
              aria-invalid={Boolean(fieldErrors.storeLat)}
              onChange={(e) => {
                onClearFieldError('storeLat');
                onChangeStoreLat(e.target.value);
              }}
              placeholder="11.556374"
              className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                Boolean(fieldErrors.storeLat)
              )}`}
            />
            <FormFieldError message={fieldErrors.storeLat} />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Longitude *</label>
            <input
              type="text"
              value={storeLng}
              aria-invalid={Boolean(fieldErrors.storeLng)}
              onChange={(e) => {
                onClearFieldError('storeLng');
                onChangeStoreLng(e.target.value);
              }}
              placeholder="104.928209"
              className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                Boolean(fieldErrors.storeLng)
              )}`}
            />
            <FormFieldError message={fieldErrors.storeLng} />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              កាំអនុញ្ញាត (m) *
            </label>
            <input
              type="number"
              min={1}
              max={50000}
              value={radius}
              aria-invalid={Boolean(fieldErrors.radius)}
              onChange={(e) => {
                onClearFieldError('radius');
                onChangeRadius(e.target.value);
              }}
              className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                Boolean(fieldErrors.radius)
              )}`}
            />
            <FormFieldError message={fieldErrors.radius} />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Max Accuracy (m) *
            </label>
            <input
              type="number"
              min={10}
              max={5000}
              value={maxAccuracy}
              aria-invalid={Boolean(fieldErrors.maxAccuracy)}
              onChange={(e) => {
                onClearFieldError('maxAccuracy');
                onChangeMaxAccuracy(e.target.value);
              }}
              className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                Boolean(fieldErrors.maxAccuracy)
              )}`}
            />
            <FormFieldError message={fieldErrors.maxAccuracy} />
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenQrModal}
          className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <QrCode className="w-4 h-4" />
          <span>បើក QR Code ការិយាល័យ (Dynamic / Poster)</span>
        </button>
      </section>

      {/* Card 3: Currency & Payroll Settings */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">រូបិយប័ណ្ណ និងបៀវត្ស</h3>
            <p className="text-xs text-slate-500">អត្រាប្តូរប្រាក់ និងរយៈពេលបញ្ជាក់ Payslip</p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              រូបិយប័ណ្ណគោល (Default Currency)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['KHR', 'USD'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeCurrencyCode(code)}
                  className={`min-h-[40px] rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    currencyCode === code
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {code === 'KHR' ? 'រៀល (KHR ៛)' : 'ដុល្លារ (USD $)'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              អត្រាប្តូរប្រាក់ (1 USD = ? KHR) *
            </label>
            <input
              type="number"
              min={100}
              max={100000}
              value={exchangeRate}
              aria-invalid={Boolean(fieldErrors.exchangeRate)}
              onChange={(e) => {
                onClearFieldError('exchangeRate');
                onChangeExchangeRate(e.target.value);
              }}
              className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                Boolean(fieldErrors.exchangeRate)
              )}`}
            />
            <FormFieldError message={fieldErrors.exchangeRate} />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              ម៉ោងពិនិត្យបញ្ជាក់ Payslip (ម៉ោង) *
            </label>
            <input
              type="number"
              min={0}
              max={720}
              value={approvalHours}
              aria-invalid={Boolean(fieldErrors.approvalHours)}
              onChange={(e) => {
                onClearFieldError('approvalHours');
                onChangeApprovalHours(e.target.value);
              }}
              className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                Boolean(fieldErrors.approvalHours)
              )}`}
            />
            <FormFieldError message={fieldErrors.approvalHours} />
          </div>
        </div>
      </section>
    </div>
  );
};
