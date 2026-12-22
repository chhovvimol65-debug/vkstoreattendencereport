import React, { useRef, useState } from 'react';
import {
  CalendarDays,
  Plus,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  Clock,
  X,
} from 'lucide-react';
import { LeaveRequest, CurrentUser } from '../../types';
import { exportToExcel, canUserDo } from '../../utils/helpers';
import {
  FormFieldError,
  focusFirstInvalidField,
  getInputValidationClass,
  useFeedback,
} from '../ui/FeedbackSystem';

interface LeavesViewProps {
  leaves: LeaveRequest[];
  currentUser: CurrentUser | null;
  onSubmitLeave: (
    leave: Omit<LeaveRequest, 'id' | 'leave_id' | 'request_date' | 'status'>
  ) => void;
  onUpdateStatus: (id: string, status: 'Approved' | 'Rejected') => void;
}

interface LeaveFieldErrors {
  startDate?: string;
  endDate?: string;
  reason?: string;
}

const LEAVE_TYPE_LABELS: Record<LeaveRequest['leave_type'], string> = {
  Annual: 'ច្បាប់ប្រចាំឆ្នាំ (Annual Leave)',
  Sick: 'ច្បាប់ឈឺ (Sick Leave)',
  Unpaid: 'ច្បាប់គ្មានប្រាក់ខែ (Unpaid Leave)',
  Maternity: 'ច្បាប់សម្រាលកូន (Maternity)',
  Other: 'ផ្សេងៗ (Other)',
};

export const LeavesView: React.FC<LeavesViewProps> = ({
  leaves,
  currentUser,
  onSubmitLeave,
  onUpdateStatus,
}) => {
  const { confirm, toast } = useFeedback();
  const formRef = useRef<HTMLFormElement | null>(null);
  const todayStr = new Date().toISOString().slice(0, 10);

  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [leaveType, setLeaveType] = useState<LeaveRequest['leave_type']>('Annual');
  const [startDate, setStartDate] = useState<string>(todayStr);
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [reason, setReason] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<LeaveFieldErrors>({});

  const actor = currentUser?.employee || 'Staff';
  const canApprove = canUserDo(actor, 'leave_approve');
  const canExport = canUserDo(actor, 'export');

  const userLeaves = canApprove
    ? leaves
    : leaves.filter((l) => l.emp_id === currentUser?.employee?.emp_id);

  const filteredLeaves =
    filterStatus === 'all'
      ? userLeaves
      : userLeaves.filter((l) => l.status.toLowerCase() === filterStatus.toLowerCase());

  const isDirty =
    leaveType !== 'Annual' ||
    startDate !== todayStr ||
    endDate !== todayStr ||
    reason.trim() !== '';

  const resetModal = () => {
    setIsModalOpen(false);
    setLeaveType('Annual');
    setStartDate(todayStr);
    setEndDate(todayStr);
    setReason('');
    setFieldErrors({});
  };

  const handleOpenModal = () => {
    const freshDate = new Date().toISOString().slice(0, 10);
    setLeaveType('Annual');
    setStartDate(freshDate);
    setEndDate(freshDate);
    setReason('');
    setFieldErrors({});
    setIsModalOpen(true);
  };

  const handleExport = () => {
    const data = filteredLeaves.map((l) => ({
      'កូដពាក្យសុំ': l.leave_id,
      'កូដបុគ្គលិក': l.emp_id,
      'ឈ្មោះបុគ្គលិក': l.emp_name,
      'នាយកដ្ឋាន': l.department || '—',
      'ប្រភេទច្បាប់': l.leave_type,
      'ចាប់ពីថ្ងៃ': l.start_date,
      'ដល់ថ្ងៃ': l.end_date,
      'ចំនួនថ្ងៃ': l.total_days,
      'មូលហេតុ': l.reason,
      'ស្ថានភាព': l.status,
      'ថ្ងៃស្នើសុំ': l.request_date,
      'អនុម័តដោយ': l.approved_by || '—',
    }));
    exportToExcel(data, `leave_requests_${new Date().toISOString().slice(0, 10)}`);
    toast({
      type: 'success',
      title: 'បានទាញយកឯកសារ Excel រួចរាល់',
      durationMs: 2600,
    });
  };

  const validateFields = (): { valid: boolean; diffDays: number } => {
    const nextErrors: LeaveFieldErrors = {};

    if (!startDate) {
      nextErrors.startDate = 'សូមជ្រើសរើសថ្ងៃចាប់ផ្តើមឈប់សម្រាក។';
    }
    if (!endDate) {
      nextErrors.endDate = 'សូមជ្រើសរើសថ្ងៃបញ្ចប់ឈប់សម្រាក។';
    }

    let diffDays = 1;
    if (startDate && endDate) {
      const d1 = new Date(startDate);
      const d2 = new Date(endDate);
      if (d2 < d1) {
        nextErrors.endDate = 'ថ្ងៃបញ្ចប់មិនអាចតូចជាងថ្ងៃចាប់ផ្តើមបានទេ។';
      } else {
        diffDays = Math.max(1, Math.round((d2.getTime() - d1.getTime()) / (1000 * 3600 * 24)) + 1);
      }
    }

    if (!reason.trim()) {
      nextErrors.reason = 'សូមបញ្ជាក់មូលហេតុនៃការសុំច្បាប់ជាមុនសិន។';
    } else if (reason.trim().length < 3) {
      nextErrors.reason = 'មូលហេតុគួរមានយ៉ាងតិច ៣ តួអក្សរ។';
    }

    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      focusFirstInvalidField(formRef.current);
      toast({
        type: 'error',
        title: 'ព័ត៌មានសុំច្បាប់មិនទាន់គ្រប់គ្រាន់',
        message: `សូមពិនិត្យ និងបំពេញ (${Object.keys(nextErrors).length} ចំណុច) ដែលមានសញ្ញាពណ៌ក្រហម។`,
      });
      return { valid: false, diffDays: 0 };
    }

    return { valid: true, diffDays };
  };

  const submitLeaveWithConfirmation = async () => {
    const { valid, diffDays } = validateFields();
    if (!valid) return;

    const emp = currentUser?.employee;
    if (!emp) {
      toast({
        type: 'error',
        title: 'រកមិនឃើញព័ត៌មានគណនីបុគ្គលិក',
        message: 'សូមចូលប្រព័ន្ធម្តងទៀត មុនពេលដាក់ពាក្យសុំច្បាប់។',
      });
      return;
    }

    const decision = await confirm({
      title: 'បញ្ជាក់ការដាក់ពាក្យសុំច្បាប់',
      message: 'តើអ្នកពិតជាចង់បញ្ជូនពាក្យសុំច្បាប់ឈប់សម្រាកនេះទៅកាន់អ្នកគ្រប់គ្រងមែនទេ?',
      details: [
        `ប្រភេទច្បាប់: ${LEAVE_TYPE_LABELS[leaveType]}`,
        `កាលបរិច្ឆេទ: ${startDate} ដល់ ${endDate} (${diffDays} ថ្ងៃ)`,
        `មូលហេតុ: ${reason.trim()}`,
      ],
      tone: 'primary',
      confirmText: 'យល់ព្រម ដាក់ពាក្យ',
      cancelText: 'ពិនិត្យម្តងទៀត',
    });

    if (decision !== 'confirm') return;

    onSubmitLeave({
      emp_id: emp.emp_id,
      emp_name: emp.name,
      department: emp.department,
      leave_type: leaveType,
      start_date: startDate,
      end_date: endDate,
      total_days: diffDays,
      reason: reason.trim(),
    });

    resetModal();
    toast({
      type: 'success',
      title: 'បានដាក់ពាក្យសុំច្បាប់ដោយជោគជ័យ',
      message: `ពាក្យសុំច្បាប់រយៈពេល ${diffDays} ថ្ងៃ ត្រូវបានបញ្ជូនរួចរាល់។`,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitLeaveWithConfirmation();
  };

  const handleAttemptCloseModal = async () => {
    if (isDirty) {
      const decision = await confirm({
        title: 'សូមបញ្ជាក់មុនពេលបិទទម្រង់',
        message: 'អ្នកមានទិន្នន័យសុំច្បាប់កំពុងកែប្រែមិនទាន់បានបញ្ជូន។ តើអ្នកចង់បោះបង់ និងបិទទម្រង់មែនទេ?',
        tone: 'warning',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'ដាក់ពាក្យឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });

      if (decision === 'secondary') {
        await submitLeaveWithConfirmation();
        return;
      }
      if (decision !== 'confirm') return;

      resetModal();
      toast({
        type: 'info',
        title: 'បានបោះបង់ការដាក់ពាក្យសុំច្បាប់',
        durationMs: 2800,
      });
      return;
    }

    const decision = await confirm({
      title: 'បញ្ជាក់ការបិទទម្រង់',
      message: 'តើអ្នកចង់បិទផ្ទាំងដាក់ពាក្យសុំច្បាប់នេះមែនទេ?',
      tone: 'info',
      confirmText: 'បិទទម្រង់',
      cancelText: 'នៅបន្ត',
    });
    if (decision !== 'confirm') return;

    resetModal();
    toast({
      type: 'info',
      title: 'បានបិទទម្រង់រួចរាល់',
      durationMs: 2400,
    });
  };

  const handleReviewLeave = async (row: LeaveRequest, nextStatus: 'Approved' | 'Rejected') => {
    const isApprove = nextStatus === 'Approved';
    const decision = await confirm({
      title: isApprove ? 'បញ្ជាក់ការអនុម័តច្បាប់' : 'បញ្ជាក់ការបដិសេធច្បាប់',
      message: isApprove
        ? `តើអ្នកយល់ព្រមអនុម័តពាក្យសុំច្បាប់របស់ "${row.emp_name}" មែនទេ?`
        : `តើអ្នកពិតជាចង់បដិសេធពាក្យសុំច្បាប់របស់ "${row.emp_name}" មែនទេ?`,
      details: [
        `កូដច្បាប់: ${row.leave_id}`,
        `កាលបរិច្ឆេទ: ${row.start_date} – ${row.end_date} (${row.total_days} ថ្ងៃ)`,
        `មូលហេតុ: ${row.reason || '—'}`,
      ],
      tone: isApprove ? 'success' : 'danger',
      confirmText: isApprove ? 'យល់ព្រម អនុម័ត' : 'បញ្ជាក់ បដិសេធ',
      cancelText: 'បោះបង់',
    });

    if (decision !== 'confirm') return;

    onUpdateStatus(row.id, nextStatus);
    toast({
      type: isApprove ? 'success' : 'warning',
      title: isApprove ? 'បានអនុម័តពាក្យសុំច្បាប់រួចរាល់' : 'បានបដិសេធពាក្យសុំច្បាប់',
      message: `${row.emp_name} (${row.leave_id})`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <CalendarDays className="w-6 h-6 text-indigo-600" />
            <span>ពាក្យសុំច្បាប់ឈប់សម្រាក (Leave Requests)</span>
          </h2>
          <p className="text-sm text-slate-700 mt-1">
            គ្រប់គ្រងការដាក់ពាក្យសុំច្បាប់ និងអនុម័តច្បាប់ឈប់សម្រាករបស់បុគ្គលិក
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleOpenModal}
            className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ដាក់ពាក្យសុំច្បាប់</span>
          </button>
          {canExport && (
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              title="Export Excel"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span className="hidden sm:inline">Export Excel</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5 overflow-x-auto">
        {[
          { id: 'all', label: 'ទាំងអស់ (All)' },
          { id: 'pending', label: 'កំពុងរង់ចាំ (Pending)' },
          { id: 'approved', label: 'បានអនុម័ត (Approved)' },
          { id: 'rejected', label: 'បដិសេធ (Rejected)' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterStatus(tab.id)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              filterStatus === tab.id
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Leaves Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-800 text-[13px] font-bold border-b border-slate-200">
                <th className="py-3.5 px-4">កូដច្បាប់</th>
                <th className="py-3.5 px-4">បុគ្គលិក</th>
                <th className="py-3.5 px-4">ប្រភេទ</th>
                <th className="py-3.5 px-4">ចាប់ពីថ្ងៃ</th>
                <th className="py-3.5 px-4">ដល់ថ្ងៃ</th>
                <th className="py-3.5 px-4 text-center">ចំនួនថ្ងៃ</th>
                <th className="py-3.5 px-4">មូលហេតុ</th>
                <th className="py-3.5 px-4">ស្ថានភាព</th>
                {canApprove && <th className="py-3.5 px-4 text-center">សកម្មភាព</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {filteredLeaves.length > 0 ? (
                filteredLeaves.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-indigo-700">
                      {row.leave_id}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{row.emp_name}</div>
                      <div className="text-[13px] text-slate-600 font-mono">{row.emp_id}</div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-800">
                      {row.leave_type === 'Annual'
                        ? 'ច្បាប់ប្រចាំឆ្នាំ'
                        : row.leave_type === 'Sick'
                        ? 'ច្បាប់ឈឺ'
                        : row.leave_type === 'Unpaid'
                        ? 'គ្មានប្រាក់ខែ'
                        : row.leave_type}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700">{row.start_date}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-700">{row.end_date}</td>
                    <td className="py-3.5 px-4 text-center font-mono tabular-nums font-bold text-slate-900">
                      {row.total_days} ថ្ងៃ
                    </td>
                    <td className="py-3.5 px-4 max-w-xs truncate text-slate-700">
                      {row.reason || '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold ${
                          row.status === 'Approved'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : row.status === 'Rejected'
                            ? 'bg-rose-50 text-rose-800 border border-rose-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {row.status === 'Approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : row.status === 'Rejected' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {row.status === 'Approved'
                            ? 'បានអនុម័ត'
                            : row.status === 'Rejected'
                            ? 'បដិសេធ'
                            : 'កំពុងរង់ចាំ'}
                        </span>
                      </span>
                    </td>
                    {canApprove && (
                      <td className="py-3.5 px-4 text-center">
                        {row.status === 'Pending' ? (
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleReviewLeave(row, 'Approved')}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[13px] transition-colors cursor-pointer"
                            >
                              យល់ព្រម
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleReviewLeave(row, 'Rejected')}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 font-bold text-[13px] transition-colors cursor-pointer"
                            >
                              បដិសេធ
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-600 text-sm">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={canApprove ? 9 : 8}
                    className="py-12 text-center text-[15px] text-slate-600"
                  >
                    គ្មានទិន្នន័យពាក្យសុំច្បាប់
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Leave Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              void handleAttemptCloseModal();
            }
          }}
        >
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-xl border border-slate-200 animate-in fade-in duration-200">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3.5 mb-4">
              <h3 className="font-bold text-slate-900 text-lg">
                ដាក់ពាក្យសុំច្បាប់ឈប់សម្រាក
              </h3>
              <button
                type="button"
                onClick={() => void handleAttemptCloseModal()}
                aria-label="បិទទម្រង់"
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  ប្រភេទច្បាប់ (Leave Type)
                </label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveRequest['leave_type'])}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-[15px] focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                >
                  <option value="Annual">ច្បាប់ប្រចាំឆ្នាំ (Annual Leave)</option>
                  <option value="Sick">ច្បាប់ឈឺ (Sick Leave)</option>
                  <option value="Unpaid">ច្បាប់គ្មានប្រាក់ខែ (Unpaid Leave)</option>
                  <option value="Maternity">ច្បាប់សម្រាលកូន (Maternity)</option>
                  <option value="Other">ផ្សេងៗ (Other)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    ចាប់ពីថ្ងៃ (Start Date) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (fieldErrors.startDate || fieldErrors.endDate) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          startDate: undefined,
                          endDate: undefined,
                        }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.startDate)}
                    className={getInputValidationClass(
                      Boolean(fieldErrors.startDate),
                      'w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-[15px] font-mono focus:outline-none'
                    )}
                  />
                  <FormFieldError message={fieldErrors.startDate} />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    ដល់ថ្ងៃ (End Date) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      if (fieldErrors.endDate) {
                        setFieldErrors((prev) => ({ ...prev, endDate: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.endDate)}
                    className={getInputValidationClass(
                      Boolean(fieldErrors.endDate),
                      'w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-[15px] font-mono focus:outline-none'
                    )}
                  />
                  <FormFieldError message={fieldErrors.endDate} />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  មូលហេតុនៃការសុំច្បាប់ (Reason) <span className="text-rose-600">*</span>
                </label>
                <textarea
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (fieldErrors.reason) {
                      setFieldErrors((prev) => ({ ...prev, reason: undefined }));
                    }
                  }}
                  rows={3}
                  aria-invalid={Boolean(fieldErrors.reason)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.reason),
                    'w-full px-3.5 py-2.5 rounded-xl border text-[15px] focus:outline-none'
                  )}
                  placeholder="បញ្ជាក់មូលហេតុលម្អិត..."
                />
                <FormFieldError message={fieldErrors.reason} />
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                <strong>គោលការណ៍ប្រាក់ខែប្រចាំថ្ងៃ៖</strong> រាល់ការសុំច្បាប់ឈប់សម្រាកទាំងអស់មិនទទួលបានប្រាក់ប្រចាំថ្ងៃ (0 ៛) ទេ ដូចថ្ងៃមិនបាន Scan ដែរ (ប៉ុន្តែ Day Off ប្រចាំខែតាមកាលវិភាគនៅតែទទួលបានប្រាក់ដដែល)។
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => void handleAttemptCloseModal()}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-100 font-semibold text-sm cursor-pointer"
                >
                  បោះបង់
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-xs cursor-pointer"
                >
                  ដាក់ពាក្យ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
