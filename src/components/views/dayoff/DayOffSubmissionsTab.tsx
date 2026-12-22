import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Plus,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import {
  DayOffPreferenceSubmission,
  DayOffScheduleConfig,
  Employee,
} from '../../../types';
import {
  getEmployeeMonthDayOffSummary,
  getKhmerWeekdayShort,
  getWeekdayOfIsoDate,
} from '../../../services/dayOff';

interface DayOffSubmissionsTabProps {
  selectedMonth: string;
  monthDates: string[];
  activeEmployeesCount: number;
  dayOffConfig: DayOffScheduleConfig;
  forecastConflictDays: Array<{ dateStr: string; count: number; isOverCapacity: boolean }>;
  forecastOverlapMap: Map<string, { count: number; isOverCapacity: boolean }>;
  monthSubmissionsCount: number;
  pendingMonthSubmissionsCount: number;
  finalizedMonthSubmissionsCount: number;
  orderedSubmissionRoster: Employee[];
  submissionByEmpMap: Map<string, DayOffPreferenceSubmission>;
  employeeSummaries: Map<string, ReturnType<typeof getEmployeeMonthDayOffSummary>>;
  personalAddDateMap: Record<string, string>;
  hasPublishAllHandler: boolean;
  hasPublishHandler: boolean;
  onPublishAllSubmissions: () => void;
  onUpdateSubmissionDates?: (submissionId: string, approvedDates: string[]) => void;
  onPublishSubmission: (emp: Employee, sub: DayOffPreferenceSubmission) => void;
  onClearPersonalAddDate: (empId: string) => void;
  onGoToCalendar: () => void;
}

export const DayOffSubmissionsTab: React.FC<DayOffSubmissionsTabProps> = ({
  selectedMonth,
  monthDates,
  activeEmployeesCount,
  dayOffConfig,
  forecastConflictDays,
  forecastOverlapMap,
  monthSubmissionsCount,
  pendingMonthSubmissionsCount,
  finalizedMonthSubmissionsCount,
  orderedSubmissionRoster,
  submissionByEmpMap,
  employeeSummaries,
  personalAddDateMap,
  hasPublishAllHandler,
  hasPublishHandler,
  onPublishAllSubmissions,
  onUpdateSubmissionDates,
  onPublishSubmission,
  onClearPersonalAddDate,
  onGoToCalendar,
}) => {
  return (
    <div className="space-y-4">
      {forecastConflictDays.length > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <span className="font-bold">
                ព្យាករណ៍ថ្ងៃឈប់ជាន់គ្នា ({forecastConflictDays.length} ថ្ងៃ):
              </span>{' '}
              <span className="text-amber-800">
                បើអនុម័តតាមសំណើបច្ចុប្បន្ន មានថ្ងៃឈប់ចាប់ពី {dayOffConfig.maxConcurrentOff} នាក់ឡើងទៅ។
                អ្នកអាចកែសម្រួលថ្ងៃមុនពេលចុច Set ផ្លូវការ។
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0 font-mono tabular-nums text-xs font-bold text-amber-900">
            {forecastConflictDays.slice(0, 6).map((d) => (
              <span
                key={d.dateStr}
                className="px-2 py-0.5 rounded-md bg-white border border-amber-300"
              >
                {d.dateStr.slice(8)}/{d.dateStr.slice(5, 7)} ({d.count} នាក់)
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              សំណើជ្រើសរើសថ្ងៃ Day Off ដើមខែ {selectedMonth}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
              <span className="font-mono tabular-nums">
                បានផ្ញើ {monthSubmissionsCount} / {activeEmployeesCount} នាក់
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-amber-700 font-semibold">
                រង់ចាំ Set {pendingMonthSubmissionsCount} នាក់
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                បាន Set ផ្លូវការ {finalizedMonthSubmissionsCount} នាក់
              </span>
            </p>
          </div>

          <button
            type="button"
            disabled={pendingMonthSubmissionsCount === 0 || !hasPublishAllHandler}
            onClick={onPublishAllSubmissions}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-[13.5px] font-semibold inline-flex items-center gap-1.5 self-start lg:self-auto cursor-pointer transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>អនុម័តទាំងអស់ និង Set ផ្លូវការ ({pendingMonthSubmissionsCount})</span>
          </button>
        </div>

        {orderedSubmissionRoster.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-xs font-semibold border-b border-slate-200">
                  <th className="py-3 px-4">បុគ្គលិក</th>
                  <th className="py-3 px-4">ស្ថានភាព</th>
                  <th className="py-3 px-4">ថ្ងៃ Day Off ដែលស្នើ / កែសម្រួលមុន Set</th>
                  <th className="py-3 px-4 text-center">ចំនួន</th>
                  <th className="py-3 px-4 text-right">សកម្មភាព</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orderedSubmissionRoster.map((emp) => {
                  const sub = submissionByEmpMap.get(emp.emp_id);
                  const sum = employeeSummaries.get(emp.emp_id);
                  const draftAddVal = personalAddDateMap[emp.emp_id] || '';
                  const isEdited =
                    Boolean(sub) &&
                    sub!.requested_dates.join(',') !== sub!.approved_dates.join(',');

                  return (
                    <tr key={emp.emp_id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{emp.name}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {emp.emp_id} · {emp.department}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {!sub ? (
                          <span className="text-xs font-medium text-slate-400">
                            មិនទាន់ផ្ញើសំណើ
                          </span>
                        ) : sub.status === 'Finalized' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-xs">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>បាន Set ផ្លូវការ</span>
                          </span>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold text-xs">
                              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>រង់ចាំ Admin Set</span>
                            </span>
                            {isEdited && (
                              <div className="text-xs text-indigo-600 font-medium">
                                បានកែតម្រូវដោយ Admin
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {sub ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {sub.approved_dates.map((dateStr) => {
                                const forecast = forecastOverlapMap.get(dateStr);
                                const hasConflict = forecast?.isOverCapacity ?? false;
                                const wdShort = getKhmerWeekdayShort(getWeekdayOfIsoDate(dateStr));
                                return (
                                  <span
                                    key={dateStr}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border font-mono tabular-nums text-xs font-semibold ${
                                      hasConflict
                                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                                        : 'bg-sky-50 border-sky-200 text-sky-900'
                                    }`}
                                  >
                                    <span>
                                      {dateStr.slice(8)}/{dateStr.slice(5, 7)} ({wdShort})
                                    </span>
                                    {hasConflict && (
                                      <span className="text-xs text-amber-700">
                                        · {forecast?.count}នាក់
                                      </span>
                                    )}
                                    {sub.status === 'Pending' && onUpdateSubmissionDates && (
                                      <button
                                        type="button"
                                        title="ដកថ្ងៃនេះចេញ"
                                        onClick={() =>
                                          onUpdateSubmissionDates(
                                            sub.id,
                                            sub.approved_dates.filter((d) => d !== dateStr)
                                          )
                                        }
                                        className="text-current/60 hover:text-rose-700 cursor-pointer ml-0.5"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    )}
                                  </span>
                                );
                              })}

                              {sub.status === 'Pending' && onUpdateSubmissionDates && (
                                <div className="inline-flex items-center gap-1">
                                  <select
                                    value={draftAddVal}
                                    onChange={(e) => {
                                      const picked = e.target.value;
                                      if (!picked) return;
                                      onUpdateSubmissionDates(sub.id, [
                                        ...sub.approved_dates,
                                        picked,
                                      ]);
                                      onClearPersonalAddDate(emp.emp_id);
                                    }}
                                    aria-label={`បន្ថែមថ្ងៃឈប់ជូន ${emp.name}`}
                                    className="px-2 py-1 rounded-lg border border-dashed border-slate-300 bg-white text-xs text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                                  >
                                    <option value="">+ បន្ថែមថ្ងៃ...</option>
                                    {monthDates
                                      .filter((d) => !sub.approved_dates.includes(d))
                                      .map((d) => (
                                        <option key={d} value={d}>
                                          ទី {d.slice(8)} (
                                          {getKhmerWeekdayShort(getWeekdayOfIsoDate(d))})
                                        </option>
                                      ))}
                                  </select>
                                </div>
                              )}
                            </div>

                            {sub.note && (
                              <p className="text-xs text-slate-500">
                                ចំណាំ៖ {sub.note}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-500">
                            {sum && sum.count > 0 ? (
                              <span className="font-mono tabular-nums">
                                កាលវិភាគបច្ចុប្បន្ន៖ {sum.dates.map((d) => d.slice(8)).join(', ')}
                              </span>
                            ) : (
                              <span>មិនទាន់មានកាលវិភាគកំណត់</span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center font-mono tabular-nums font-bold whitespace-nowrap">
                        {sub ? (
                          <span
                            className={
                              sub.approved_dates.length > dayOffConfig.monthlyQuotaDays
                                ? 'text-rose-600'
                                : 'text-slate-800'
                            }
                          >
                            {sub.approved_dates.length}/{dayOffConfig.monthlyQuotaDays}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            {sum?.count ?? 0}/{dayOffConfig.monthlyQuotaDays}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {sub ? (
                          sub.status === 'Pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              {isEdited && onUpdateSubmissionDates && (
                                <button
                                  type="button"
                                  title="ត្រឡប់ទៅតាមសំណើដើម"
                                  onClick={() =>
                                    onUpdateSubmissionDates(sub.id, sub.requested_dates)
                                  }
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={sub.approved_dates.length === 0 || !hasPublishHandler}
                                onClick={() => onPublishSubmission(emp, sub)}
                                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-[13px] font-semibold cursor-pointer"
                              >
                                អនុម័ត និង Set
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <span className="text-xs text-slate-400 font-mono">
                                {sub.reviewed_by || 'Admin'}
                              </span>
                              {onUpdateSubmissionDates && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateSubmissionDates(sub.id, sub.approved_dates)
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium cursor-pointer"
                                >
                                  កែឡើងវិញ
                                </button>
                              )}
                            </div>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={onGoToCalendar}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>កំណត់ក្នុងប្រតិទិន</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-14 text-center px-4">
            <Users className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-600">
              មិនមានបុគ្គលិកត្រូវនឹងលក្ខខណ្ឌចម្រោះទេ
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
