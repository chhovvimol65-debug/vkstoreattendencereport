import React from 'react';
import { Clock, ShieldCheck } from 'lucide-react';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import type { SettingsFieldErrors } from './settings.logic';

interface SettingsShiftCutoffCardProps {
  shift1Start: string;
  shift1End: string;
  shift2Start: string;
  shift2End: string;
  graceMinutes: string;
  checkInCutoffMinutes: string;
  nextShiftOpenBeforeMinutes: string;
  fieldErrors: SettingsFieldErrors;
  onClearFieldError: (field: keyof SettingsFieldErrors) => void;
  onChangeShift1Start: (v: string) => void;
  onChangeShift1End: (v: string) => void;
  onChangeShift2Start: (v: string) => void;
  onChangeShift2End: (v: string) => void;
  onChangeGraceMinutes: (v: string) => void;
  onChangeCheckInCutoffMinutes: (v: string) => void;
  onChangeNextShiftOpenBeforeMinutes: (v: string) => void;
}

export const SettingsShiftCutoffCard: React.FC<SettingsShiftCutoffCardProps> = ({
  shift1Start,
  shift1End,
  shift2Start,
  shift2End,
  graceMinutes,
  checkInCutoffMinutes,
  nextShiftOpenBeforeMinutes,
  fieldErrors,
  onClearFieldError,
  onChangeShift1Start,
  onChangeShift1End,
  onChangeShift2Start,
  onChangeShift2End,
  onChangeGraceMinutes,
  onChangeCheckInCutoffMinutes,
  onChangeNextShiftOpenBeforeMinutes,
}) => {
  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-50 border border-violet-200 text-violet-700 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              ម៉ោងវេនធ្វើការ & លក្ខខណ្ឌកំណត់ការយឺត (វេនទី ១ & វេនទី ២)
            </h3>
            <p className="text-xs text-slate-500">
              កំណត់ម៉ោងចូល-ចេញស្តង់ដារ នាទីអនុគ្រោះយឺត (Grace) និងនាទីព្រមានមកយឺត (ស្កេនបានរហូតដល់ចប់វេន)
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700">
          <ShieldCheck className="w-3.5 h-3.5 text-violet-600" />
          <span>អនុវត្តសម្រាប់កាលវិភាគស្តង់ដារ</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Shift 1 */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
            វេនទី ១ (Shift 1)
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ម៉ោងចូល</label>
              <input
                type="time"
                value={shift1Start}
                aria-invalid={Boolean(fieldErrors.shift1Start)}
                onChange={(e) => {
                  onClearFieldError('shift1Start');
                  onChangeShift1Start(e.target.value);
                }}
                className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                  Boolean(fieldErrors.shift1Start)
                )}`}
              />
              <FormFieldError message={fieldErrors.shift1Start} />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ម៉ោងចេញ</label>
              <input
                type="time"
                value={shift1End}
                aria-invalid={Boolean(fieldErrors.shift1End)}
                onChange={(e) => {
                  onClearFieldError('shift1End');
                  onChangeShift1End(e.target.value);
                }}
                className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                  Boolean(fieldErrors.shift1End)
                )}`}
              />
              <FormFieldError message={fieldErrors.shift1End} />
            </div>
          </div>
        </div>

        {/* Shift 2 */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
            វេនទី ២ (Shift 2)
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ម៉ោងចូល</label>
              <input
                type="time"
                value={shift2Start}
                aria-invalid={Boolean(fieldErrors.shift2Start)}
                onChange={(e) => {
                  onClearFieldError('shift2Start');
                  onChangeShift2Start(e.target.value);
                }}
                className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                  Boolean(fieldErrors.shift2Start)
                )}`}
              />
              <FormFieldError message={fieldErrors.shift2Start} />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ម៉ោងចេញ</label>
              <input
                type="time"
                value={shift2End}
                aria-invalid={Boolean(fieldErrors.shift2End)}
                onChange={(e) => {
                  onClearFieldError('shift2End');
                  onChangeShift2End(e.target.value);
                }}
                className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
                  Boolean(fieldErrors.shift2End)
                )}`}
              />
              <FormFieldError message={fieldErrors.shift2End} />
            </div>
          </div>
        </div>
      </div>

      {/* Tolerance & Cutoff Windows */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            នាទីអនុគ្រោះយឺត (Grace Minutes)
          </label>
          <input
            type="number"
            min={0}
            max={180}
            value={graceMinutes}
            aria-invalid={Boolean(fieldErrors.graceMinutes)}
            onChange={(e) => {
              onClearFieldError('graceMinutes');
              onChangeGraceMinutes(e.target.value);
            }}
            className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
              Boolean(fieldErrors.graceMinutes)
            )}`}
          />
          <FormFieldError message={fieldErrors.graceMinutes} />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            នាទីព្រមានមកយឺត (Late Warning Minutes)
          </label>
          <input
            type="number"
            min={0}
            max={720}
            value={checkInCutoffMinutes}
            aria-invalid={Boolean(fieldErrors.checkInCutoffMinutes)}
            onChange={(e) => {
              onClearFieldError('checkInCutoffMinutes');
              onChangeCheckInCutoffMinutes(e.target.value);
            }}
            className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
              Boolean(fieldErrors.checkInCutoffMinutes)
            )}`}
          />
          <p className="text-[11px] text-slate-500 mt-1">
            បង្ហាញសារព្រមានមកយឺត · អនុញ្ញាតឱ្យស្កេនចូលរហូតដល់ម៉ោងចប់វេន
          </p>
          <FormFieldError message={fieldErrors.checkInCutoffMinutes} />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            បើកស្កេនមុនវេនបន្ទាប់ (នាទី)
          </label>
          <input
            type="number"
            min={0}
            max={240}
            value={nextShiftOpenBeforeMinutes}
            aria-invalid={Boolean(fieldErrors.nextShiftOpenBeforeMinutes)}
            onChange={(e) => {
              onClearFieldError('nextShiftOpenBeforeMinutes');
              onChangeNextShiftOpenBeforeMinutes(e.target.value);
            }}
            className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-sm font-mono ${getInputValidationClass(
              Boolean(fieldErrors.nextShiftOpenBeforeMinutes)
            )}`}
          />
          <FormFieldError message={fieldErrors.nextShiftOpenBeforeMinutes} />
        </div>
      </div>
    </section>
  );
};
