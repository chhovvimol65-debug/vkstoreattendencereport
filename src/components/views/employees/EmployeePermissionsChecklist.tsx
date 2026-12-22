import React from 'react';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import { UserRole } from '../../../types';
import {
  PERMISSION_MATRIX_GROUPS,
  getRoleDefaultPermissions,
} from '../../../utils/helpers';

interface EmployeePermissionsChecklistProps {
  role: UserRole;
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
  onResetToRoleDefaults: () => void;
  onToggleView: (viewId: string, checked: boolean) => void;
  onToggleAction: (actionId: string, checked: boolean, parentViewId?: string) => void;
}

export const EmployeePermissionsChecklist: React.FC<EmployeePermissionsChecklistProps> = ({
  permViews,
  permActions,
  enabledViewsCount,
  allMatrixViewsCount,
  enabledActionsCount,
  allMatrixActionsCount,
  currentDeltaSummary,
  roleDefaults,
  onResetToRoleDefaults,
  onToggleView,
  onToggleAction,
}) => {
  return (
    <div className="rounded-2xl border border-slate-300 bg-slate-50/60 overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-100/90 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0" />
            <span>សិទ្ធិប្រើប្រាស់លម្អិត (Access Permissions Checklist)</span>
          </div>
          <div className="text-[13px] text-slate-700 mt-0.5 font-mono tabular-nums">
            បើកទំព័រ {enabledViewsCount}/{allMatrixViewsCount} · មុខងារ{' '}
            {enabledActionsCount}/{allMatrixActionsCount}
            {currentDeltaSummary.totalCustom > 0 && (
              <span className="text-indigo-700 font-bold">
                {' '}
                · កែផ្ទាល់ (
                {currentDeltaSummary.added > 0 ? `+${currentDeltaSummary.added}` : ''}
                {currentDeltaSummary.added > 0 && currentDeltaSummary.removed > 0
                  ? ' / '
                  : ''}
                {currentDeltaSummary.removed > 0
                  ? `-${currentDeltaSummary.removed}`
                  : ''}
                )
              </span>
            )}
          </div>
        </div>

        {currentDeltaSummary.totalCustom > 0 && (
          <button
            type="button"
            onClick={onResetToRoleDefaults}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>កំណត់តាម Role ដើម</span>
          </button>
        )}
      </div>

      <div className="divide-y divide-slate-200 bg-white">
        {PERMISSION_MATRIX_GROUPS.map((group) => (
          <div key={group.id} className="p-4 space-y-3">
            <div className="text-[13px] font-bold uppercase tracking-wide text-slate-700">
              {group.title}
            </div>

            <div className="space-y-2.5">
              {group.views.map((viewItem) => {
                const isViewChecked = Boolean(permViews[viewItem.id]);
                const defaultViewVal = Boolean(roleDefaults.views[viewItem.id]);
                const viewDiff =
                  isViewChecked !== defaultViewVal
                    ? isViewChecked
                      ? '+បន្ថែម'
                      : '-ដកចេញ'
                    : null;

                return (
                  <div
                    key={viewItem.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5"
                  >
                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={isViewChecked}
                          onChange={(ev) => onToggleView(viewItem.id, ev.target.checked)}
                          className="w-4 h-4 rounded border-slate-400 accent-indigo-600 cursor-pointer shrink-0"
                        />
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {viewItem.label}
                        </span>
                      </span>
                      {viewDiff && (
                        <span
                          className={`text-[13px] font-mono tabular-nums font-bold shrink-0 ${
                            isViewChecked ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {viewDiff}
                        </span>
                      )}
                    </label>

                    {viewItem.actions && viewItem.actions.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-6 pt-2.5 mt-2 border-t border-slate-200">
                        {viewItem.actions.map((actionItem) => {
                          const isActionChecked = Boolean(permActions[actionItem.id]);
                          const defaultActionVal = Boolean(roleDefaults.actions[actionItem.id]);
                          const actionDiff =
                            isActionChecked !== defaultActionVal
                              ? isActionChecked
                                ? '+'
                                : '-'
                              : null;

                          return (
                            <label
                              key={actionItem.id}
                              className="flex items-center justify-between gap-2 cursor-pointer select-none"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isActionChecked}
                                  onChange={(ev) =>
                                    onToggleAction(actionItem.id, ev.target.checked, viewItem.id)
                                  }
                                  className="w-4 h-4 rounded border-slate-400 accent-indigo-600 cursor-pointer shrink-0"
                                />
                                <span
                                  className={`text-[13px] truncate ${
                                    isActionChecked
                                      ? 'text-slate-900 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {actionItem.label}
                                </span>
                              </span>
                              {actionDiff && (
                                <span
                                  className={`text-[13px] font-mono font-bold shrink-0 ${
                                    isActionChecked ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {actionDiff}
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {group.extraActions && group.extraActions.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 space-y-2">
                  <div className="text-[13px] font-bold text-slate-700">
                    សិទ្ធិរួម (Global Action)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {group.extraActions.map((actionItem) => {
                      const isActionChecked = Boolean(permActions[actionItem.id]);
                      const defaultActionVal = Boolean(roleDefaults.actions[actionItem.id]);
                      const actionDiff =
                        isActionChecked !== defaultActionVal
                          ? isActionChecked
                            ? '+បន្ថែម'
                            : '-ដកចេញ'
                          : null;

                      return (
                        <label
                          key={actionItem.id}
                          className="flex items-center justify-between gap-2 cursor-pointer select-none"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={isActionChecked}
                              onChange={(ev) => onToggleAction(actionItem.id, ev.target.checked)}
                              className="w-4 h-4 rounded border-slate-400 accent-indigo-600 cursor-pointer shrink-0"
                            />
                            <span className="text-[13px] font-semibold text-slate-900 truncate">
                              {actionItem.label}
                            </span>
                          </span>
                          {actionDiff && (
                            <span
                              className={`text-[13px] font-mono tabular-nums font-bold shrink-0 ${
                                isActionChecked ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {actionDiff}
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
