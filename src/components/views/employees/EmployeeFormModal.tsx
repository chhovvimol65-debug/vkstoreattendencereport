import React from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff, KeyRound, Shuffle, X } from 'lucide-react';
import {
  CompanyShiftConfig,
  DayOffScheduleConfig,
  Department,
  Employee,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
  UserRole,
} from '../../../types';
import {
  getRoleDefaultPermissions,
  normalizeCambodiaPhone,
} from '../../../utils/helpers';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import { EmployeeFieldErrors } from './employees.logic';
import { EmployeeShiftScheduleSection } from './EmployeeShiftScheduleSection';
import { EmployeePermissionsChecklist } from './EmployeePermissionsChecklist';

interface EmployeeFormModalProps {
  isOpen: boolean;
  formRef: React.RefObject<HTMLFormElement | null>;
  editingId: string | null;
  employees: Employee[];
  departments: Department[];
  isAdminActor: boolean;
  canAdd: boolean;
  canEdit: boolean;
  empId: string;
  name: string;
  gender: 'Male' | 'Female' | 'Other';
  department: string;
  position: string;
  role: UserRole;
  baseSalary: number;
  phone: string;
  loginPin: string;
  showPin: boolean;
  username: string;
  email: string;
  fieldErrors: EmployeeFieldErrors;
  activeShiftConfig: CompanyShiftConfig;
  dayOffConfig?: DayOffScheduleConfig;
  weeklySchedules: Record<string, EmployeeWeeklySchedule>;
  shiftAssignment: EmployeeShiftMode;
  weeklyDraft: EmployeeWeeklySchedule;
  isShiftEditorOpen: boolean;
  editShift1Start: string;
  editShift1End: string;
  editShift2Start: string;
  editShift2End: string;
  editGraceMinutes: number;
  editCutoffMinutes: number;
  editOpenBeforeMinutes: number;
  permViews: Record<string, boolean>;
  permActions: Record<string, boolean>;
  enabledViewsCount: number;
  allMatrixViewsCount: number;
  enabledActionsCount: number;
  allMatrixActionsCount: number;
  currentDeltaSummary: {
    added: number;
    removed: number;
    totalCustom: number;
  };
  roleDefaults: ReturnType<typeof getRoleDefaultPermissions>;
  onAttemptClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onChangeEmpId: (val: string) => void;
  onChangeName: (val: string) => void;
  onChangeGender: (val: 'Male' | 'Female' | 'Other') => void;
  onChangeDepartment: (val: string) => void;
  onChangeRole: (nextRole: UserRole) => void;
  onChangePosition: (val: string) => void;
  onChangeBaseSalary: (val: number) => void;
  onChangePhone: (val: string) => void;
  onChangeLoginPin: (val: string) => void;
  onGenerateRandomPin: () => void;
  onToggleShowPin: () => void;
  onChangeUsername: (val: string) => void;
  onChangeEmail: (val: string) => void;
  onUpdateShiftConfig?: (config: CompanyShiftConfig) => CompanyShiftConfig;
  onSaveWeeklySchedule?: (
    empId: string,
    schedule: EmployeeWeeklySchedule
  ) => EmployeeWeeklySchedule | void;
  onCopyWeeklySchedule?: (
    sourceEmpId: string,
    targetEmpIds: string[],
    sourceSchedule: EmployeeWeeklySchedule
  ) => number;
  onChangeWeeklyDraft: (next: EmployeeWeeklySchedule) => void;
  onClearWeeklyScheduleError: () => void;
  onChangeShiftAssignment: (mode: EmployeeShiftMode) => void;
  onToggleShiftEditorOpen: () => void;
  onCloseShiftEditor: () => void;
  onChangeEditShift1Start: (val: string) => void;
  onChangeEditShift1End: (val: string) => void;
  onChangeEditShift2Start: (val: string) => void;
  onChangeEditShift2End: (val: string) => void;
  onChangeEditGraceMinutes: (val: number) => void;
  onChangeEditCutoffMinutes: (val: number) => void;
  onChangeEditOpenBeforeMinutes: (val: number) => void;
  onSaveGlobalShiftHours: () => void;
  onResetToRoleDefaults: () => void;
  onToggleView: (viewId: string, checked: boolean) => void;
  onToggleAction: (actionId: string, checked: boolean, parentViewId?: string) => void;
}

export const EmployeeFormModal: React.FC<EmployeeFormModalProps> = ({
  isOpen,
  formRef,
  editingId,
  employees,
  departments,
  isAdminActor,
  canAdd,
  canEdit,
  empId,
  name,
  gender,
  department,
  position,
  role,
  baseSalary,
  phone,
  loginPin,
  showPin,
  username,
  email,
  fieldErrors,
  activeShiftConfig,
  dayOffConfig,
  weeklySchedules,
  shiftAssignment,
  weeklyDraft,
  isShiftEditorOpen,
  editShift1Start,
  editShift1End,
  editShift2Start,
  editShift2End,
  editGraceMinutes,
  editCutoffMinutes,
  editOpenBeforeMinutes,
  permViews,
  permActions,
  enabledViewsCount,
  allMatrixViewsCount,
  enabledActionsCount,
  allMatrixActionsCount,
  currentDeltaSummary,
  roleDefaults,
  onAttemptClose,
  onSubmit,
  onChangeEmpId,
  onChangeName,
  onChangeGender,
  onChangeDepartment,
  onChangeRole,
  onChangePosition,
  onChangeBaseSalary,
  onChangePhone,
  onChangeLoginPin,
  onGenerateRandomPin,
  onToggleShowPin,
  onChangeUsername,
  onChangeEmail,
  onUpdateShiftConfig,
  onSaveWeeklySchedule,
  onCopyWeeklySchedule,
  onChangeWeeklyDraft,
  onClearWeeklyScheduleError,
  onChangeShiftAssignment,
  onToggleShiftEditorOpen,
  onCloseShiftEditor,
  onChangeEditShift1Start,
  onChangeEditShift1End,
  onChangeEditShift2Start,
  onChangeEditShift2End,
  onChangeEditGraceMinutes,
  onChangeEditCutoffMinutes,
  onChangeEditOpenBeforeMinutes,
  onSaveGlobalShiftHours,
  onResetToRoleDefaults,
  onToggleView,
  onToggleAction,
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  const editingTarget = editingId ? employees.find((item) => item.id === editingId) : undefined;
  const hasExistingPin = Boolean(editingId && (editingTarget?.has_pin || editingTarget?.login_pin));

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) {
          onAttemptClose();
        }
      }}
      className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-stretch sm:items-center justify-center p-0 sm:p-5"
    >
      <div className="bg-white rounded-none sm:rounded-3xl sm:max-w-5xl w-full h-[100dvh] sm:h-auto sm:max-h-[94dvh] shadow-2xl border-0 sm:border sm:border-slate-200 flex flex-col overflow-hidden">
        {/* Sticky Modal Header */}
        <div className="shrink-0 flex items-center justify-between gap-4 border-b border-slate-200 px-4 sm:px-7 pt-[max(0.875rem,env(safe-area-inset-top))] sm:pt-5 pb-3.5 bg-white">
          <div>
            <h3 className="font-bold text-slate-900 text-lg sm:text-xl">
              {editingId ? 'កែសម្រួលព័ត៌មានបុគ្គលិក' : 'បន្ថែមបុគ្គលិកថ្មី'}
            </h3>
            <p className="text-[13.5px] text-slate-700 mt-0.5">
              បំពេញព័ត៌មានបុគ្គលិក វេនធ្វើការ និងសិទ្ធិប្រើប្រាស់ក្នុងប្រព័ន្ធ
            </p>
          </div>
          <button
            type="button"
            onClick={onAttemptClose}
            aria-label="បិទផ្ទាំង"
            className="min-h-[42px] min-w-[42px] rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form ref={formRef} noValidate onSubmit={onSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-7 py-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  កូដបុគ្គលិក (Employee ID) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={empId}
                  onChange={(e) => onChangeEmpId(e.target.value)}
                  disabled={Boolean(editingId)}
                  aria-invalid={Boolean(fieldErrors.empId)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.empId),
                    'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-[15px] font-mono focus:outline-none disabled:bg-slate-100 disabled:text-slate-700'
                  )}
                />
                <FormFieldError message={fieldErrors.empId} />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  ឈ្មោះបុគ្គលិក (Full Name) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => onChangeName(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.name)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.name),
                    'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-[15px] focus:outline-none'
                  )}
                  placeholder="ឧ. សុខ ចិន្តា"
                />
                <FormFieldError message={fieldErrors.name} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  ភេទ (Gender)
                </label>
                <select
                  value={gender}
                  onChange={(e) => onChangeGender(e.target.value as 'Male' | 'Female' | 'Other')}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-[15px] focus:border-indigo-600 focus:outline-none"
                >
                  <option value="Male">ប្រុស (Male)</option>
                  <option value="Female">ស្រី (Female)</option>
                  <option value="Other">ផ្សេងៗ (Other)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  នាយកដ្ឋាន
                </label>
                <select
                  value={department}
                  onChange={(e) => onChangeDepartment(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-[15px] focus:border-indigo-600 focus:outline-none"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.dept_name}>
                      {d.dept_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  តួនាទី (Role)
                </label>
                <select
                  value={role}
                  onChange={(e) => onChangeRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-[15px] focus:border-indigo-600 focus:outline-none"
                >
                  <option value="Staff">បុគ្គលិកទូទៅ (Staff)</option>
                  <option value="Finance">គណនេយ្យ (Finance)</option>
                  {isAdminActor && (
                    <>
                      <option value="Manager">ប្រធានផ្នែក (Manager)</option>
                      <option value="Admin">អភិបាល (Admin)</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  មុខតំណែង (Position) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={position}
                  onChange={(e) => onChangePosition(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.position)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.position),
                    'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-[15px] focus:outline-none'
                  )}
                  placeholder="ឧ. Senior Accountant"
                />
                <FormFieldError message={fieldErrors.position} />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  ប្រាក់ខែមូលដ្ឋាន (Base Salary - KHR) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  value={baseSalary}
                  onChange={(e) => onChangeBaseSalary(Number(e.target.value))}
                  step="10000"
                  aria-invalid={Boolean(fieldErrors.baseSalary)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.baseSalary),
                    'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-[15px] font-mono tabular-nums focus:outline-none'
                  )}
                />
                <FormFieldError message={fieldErrors.baseSalary} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-semibold text-slate-800">
                    លេខទូរស័ព្ទសម្រាប់ Log in (Phone) <span className="text-rose-600">*</span>
                  </label>
                  {normalizeCambodiaPhone(phone) && (
                    <span className="text-[13px] font-mono tabular-nums font-bold text-indigo-700">
                      {normalizeCambodiaPhone(phone)}
                    </span>
                  )}
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => onChangePhone(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.phone)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.phone),
                    'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-[15px] font-mono tabular-nums focus:outline-none'
                  )}
                  placeholder="012 345 678"
                />
                <FormFieldError message={fieldErrors.phone} />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <label className="block text-sm font-semibold text-slate-800">
                    {hasExistingPin
                      ? 'កំណត់ PIN ៦ ខ្ទង់ថ្មី (ទុកទំនេរ បើមិនប្តូរ)'
                      : 'លេខកូដ PIN ៦ ខ្ទង់ (Login PIN) *'}
                  </label>
                  <button
                    type="button"
                    onClick={onGenerateRandomPin}
                    className="text-[13px] font-bold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>បង្កើត PIN ចៃដន្យ</span>
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    value={loginPin}
                    onChange={(e) => onChangeLoginPin(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.loginPin)}
                    className={getInputValidationClass(
                      Boolean(fieldErrors.loginPin),
                      'w-full min-h-[44px] pl-10 pr-12 py-2.5 rounded-xl border text-[15px] font-mono tabular-nums tracking-[0.25em] font-bold focus:outline-none'
                    )}
                    placeholder={hasExistingPin ? '••••••' : '123456'}
                  />
                  <button
                    type="button"
                    onClick={onToggleShowPin}
                    className="min-h-[36px] min-w-[36px] absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                    aria-label={showPin ? 'លាក់ PIN' : 'បង្ហាញ PIN'}
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <FormFieldError message={fieldErrors.loginPin} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  ឈ្មោះគណនី (Username)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => onChangeUsername(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-[15px] focus:border-indigo-600 focus:outline-none"
                  placeholder="sok.chenda"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  អ៊ីមែល (Email — Optional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => onChangeEmail(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.email),
                    'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-[15px] focus:outline-none'
                  )}
                  placeholder="employee@company.com (បើមាន)"
                />
                <FormFieldError message={fieldErrors.email} />
              </div>
            </div>

            <EmployeeShiftScheduleSection
              empId={empId}
              empName={name}
              editingId={editingId}
              employees={employees}
              activeShiftConfig={activeShiftConfig}
              dayOffConfig={dayOffConfig}
              weeklySchedules={weeklySchedules}
              shiftAssignment={shiftAssignment}
              weeklyDraft={weeklyDraft}
              weeklyScheduleError={fieldErrors.weeklySchedule}
              canAdd={canAdd}
              canEdit={canEdit}
              isShiftEditorOpen={isShiftEditorOpen}
              editShift1Start={editShift1Start}
              editShift1End={editShift1End}
              editShift2Start={editShift2Start}
              editShift2End={editShift2End}
              editGraceMinutes={editGraceMinutes}
              editCutoffMinutes={editCutoffMinutes}
              editOpenBeforeMinutes={editOpenBeforeMinutes}
              onUpdateShiftConfig={onUpdateShiftConfig}
              onSaveWeeklySchedule={onSaveWeeklySchedule}
              onCopyWeeklySchedule={onCopyWeeklySchedule}
              onChangeWeeklyDraft={onChangeWeeklyDraft}
              onClearWeeklyScheduleError={onClearWeeklyScheduleError}
              onChangeShiftAssignment={onChangeShiftAssignment}
              onToggleShiftEditorOpen={onToggleShiftEditorOpen}
              onCloseShiftEditor={onCloseShiftEditor}
              onChangeEditShift1Start={onChangeEditShift1Start}
              onChangeEditShift1End={onChangeEditShift1End}
              onChangeEditShift2Start={onChangeEditShift2Start}
              onChangeEditShift2End={onChangeEditShift2End}
              onChangeEditGraceMinutes={onChangeEditGraceMinutes}
              onChangeEditCutoffMinutes={onChangeEditCutoffMinutes}
              onChangeEditOpenBeforeMinutes={onChangeEditOpenBeforeMinutes}
              onSaveGlobalShiftHours={onSaveGlobalShiftHours}
            />

            {isAdminActor && (
              <EmployeePermissionsChecklist
                role={role}
                permViews={permViews}
                permActions={permActions}
                enabledViewsCount={enabledViewsCount}
                allMatrixViewsCount={allMatrixViewsCount}
                enabledActionsCount={enabledActionsCount}
                allMatrixActionsCount={allMatrixActionsCount}
                currentDeltaSummary={currentDeltaSummary}
                roleDefaults={roleDefaults}
                onResetToRoleDefaults={onResetToRoleDefaults}
                onToggleView={onToggleView}
                onToggleAction={onToggleAction}
              />
            )}
          </div>

          {/* Sticky Modal Footer */}
          <div className="shrink-0 flex items-center justify-end gap-3 px-4 sm:px-7 py-3.5 bg-white border-t border-slate-200 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={onAttemptClose}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-100 font-semibold text-sm cursor-pointer"
            >
              បោះបង់
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-xs cursor-pointer"
            >
              រក្សាទុក
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
