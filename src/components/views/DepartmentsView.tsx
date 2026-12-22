import React, { useRef, useState } from 'react';
import { Building2, Plus, Trash2, FileSpreadsheet, Users, X } from 'lucide-react';
import { Department, Employee, CurrentUser } from '../../types';
import { exportToExcel, canUserDo } from '../../utils/helpers';
import {
  FormFieldError,
  focusFirstInvalidField,
  getInputValidationClass,
  useFeedback,
} from '../ui/FeedbackSystem';

interface DepartmentsViewProps {
  departments: Department[];
  employees: Employee[];
  currentUser: CurrentUser | null;
  onAddDepartment: (dept: Omit<Department, 'id'>) => void;
  onDeleteDepartment: (id: string) => void;
}

interface DeptFieldErrors {
  deptId?: string;
  deptName?: string;
}

export const DepartmentsView: React.FC<DepartmentsViewProps> = ({
  departments,
  employees,
  currentUser,
  onAddDepartment,
  onDeleteDepartment,
}) => {
  const { confirm, toast } = useFeedback();
  const formRef = useRef<HTMLFormElement | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [initialDeptId, setInitialDeptId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [deptName, setDeptName] = useState('');
  const [description, setDescription] = useState('');
  const [managerName, setManagerName] = useState('');
  const [fieldErrors, setFieldErrors] = useState<DeptFieldErrors>({});

  const actor = currentUser?.employee || 'Staff';
  const canAdd = canUserDo(actor, 'dept_add');
  const canDelete = canUserDo(actor, 'dept_delete');
  const canExport = canUserDo(actor, 'export');

  const isDirty =
    deptId.trim() !== initialDeptId.trim() ||
    deptName.trim() !== '' ||
    description.trim() !== '' ||
    managerName.trim() !== '';

  const resetModal = () => {
    setIsModalOpen(false);
    setFieldErrors({});
  };

  const handleOpenAdd = () => {
    const generated = `DEP-${Math.floor(100 + Math.random() * 900)}`;
    setInitialDeptId(generated);
    setDeptId(generated);
    setDeptName('');
    setDescription('');
    setManagerName('');
    setFieldErrors({});
    setIsModalOpen(true);
  };

  const validateFields = (): boolean => {
    const nextErrors: DeptFieldErrors = {};
    const cleanId = deptId.trim();
    const cleanName = deptName.trim();

    if (!cleanId) {
      nextErrors.deptId = 'សូមបញ្ចូលកូដនាយកដ្ឋាន (Dept ID)។';
    } else if (
      departments.some((d) => d.dept_id.trim().toLowerCase() === cleanId.toLowerCase())
    ) {
      nextErrors.deptId = `កូដ "${cleanId}" មានរួចហើយនៅក្នុងប្រព័ន្ធ។`;
    }

    if (!cleanName) {
      nextErrors.deptName = 'សូមបញ្ចូលឈ្មោះនាយកដ្ឋាន។';
    } else if (
      departments.some((d) => d.dept_name.trim().toLowerCase() === cleanName.toLowerCase())
    ) {
      nextErrors.deptName = `នាយកដ្ឋាន "${cleanName}" មានរួចហើយ។`;
    }

    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      focusFirstInvalidField(formRef.current);
      toast({
        type: 'error',
        title: 'ព័ត៌មានមិនទាន់ត្រឹមត្រូវ',
        message: `សូមពិនិត្យ និងកែតម្រូវ (${Object.keys(nextErrors).length} ចំណុច) មុនពេលរក្សាទុក។`,
      });
      return false;
    }
    return true;
  };

  const submitWithConfirmation = async () => {
    if (!validateFields()) return;

    const cleanId = deptId.trim();
    const cleanName = deptName.trim();
    const cleanManager = managerName.trim();
    const cleanDesc = description.trim();

    const decision = await confirm({
      title: 'បញ្ជាក់ការរក្សាទុកនាយកដ្ឋាន',
      message: 'តើអ្នកពិតជាចង់បង្កើតនាយកដ្ឋានថ្មីនេះ និងរក្សាទុកចូលប្រព័ន្ធមែនទេ?',
      details: [
        `កូដនាយកដ្ឋាន: ${cleanId}`,
        `ឈ្មោះនាយកដ្ឋាន: ${cleanName}`,
        ...(cleanManager ? [`ប្រធានផ្នែក: ${cleanManager}`] : []),
      ],
      tone: 'primary',
      confirmText: 'យល់ព្រម រក្សាទុក',
      cancelText: 'ពិនិត្យម្តងទៀត',
    });

    if (decision !== 'confirm') return;

    onAddDepartment({
      dept_id: cleanId,
      dept_name: cleanName,
      description: cleanDesc,
      manager_name: cleanManager || undefined,
    });
    resetModal();
    toast({
      type: 'success',
      title: 'បានបន្ថែមនាយកដ្ឋានដោយជោគជ័យ',
      message: `នាយកដ្ឋាន "${cleanName}" (${cleanId}) ត្រូវបានរក្សាទុក។`,
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    void submitWithConfirmation();
  };

  const handleAttemptCloseModal = async () => {
    if (isDirty) {
      const decision = await confirm({
        title: 'សូមបញ្ជាក់មុនពេលបិទទម្រង់',
        message: 'អ្នកមានទិន្នន័យដែលបានបញ្ចូលមិនទាន់រក្សាទុក។ តើអ្នកចង់បោះបង់ និងបិទទម្រង់មែនទេ?',
        tone: 'warning',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'រក្សាទុកឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });

      if (decision === 'secondary') {
        await submitWithConfirmation();
        return;
      }
      if (decision !== 'confirm') return;

      resetModal();
      toast({
        type: 'info',
        title: 'បានបោះបង់ការបន្ថែមនាយកដ្ឋាន',
        message: 'ទិន្នន័យដែលមិនទាន់រក្សាទុកត្រូវបានបោះបង់។',
        durationMs: 2800,
      });
      return;
    }

    const decision = await confirm({
      title: 'បញ្ជាក់ការបិទទម្រង់',
      message: 'តើអ្នកចង់បិទទម្រង់បន្ថែមនាយកដ្ឋានថ្មីនេះមែនទេ?',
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

  const handleDeleteDepartment = async (dept: Department, memberCount: number) => {
    const decision = await confirm({
      title: 'បញ្ជាក់ការលុបនាយកដ្ឋាន',
      message: `តើអ្នកពិតជាចង់លុបនាយកដ្ឋាន "${dept.dept_name}" ចេញពីប្រព័ន្ធមែនទេ?`,
      details:
        memberCount > 0
          ? [
              `កូដនាយកដ្ឋាន: ${dept.dept_id}`,
              `មានបុគ្គលិកចំនួន ${memberCount} នាក់ស្ថិតក្នុងនាយកដ្ឋាននេះបច្ចុប្បន្ន`,
            ]
          : [`កូដនាយកដ្ឋាន: ${dept.dept_id}`],
      tone: 'danger',
      confirmText: 'យល់ព្រម លុបចោល',
      cancelText: 'បោះបង់',
    });

    if (decision !== 'confirm') return;

    onDeleteDepartment(dept.id);
    toast({
      type: 'success',
      title: 'បានលុបនាយកដ្ឋានរួចរាល់',
      message: `នាយកដ្ឋាន "${dept.dept_name}" ត្រូវបានលុប។`,
    });
  };

  const handleExport = () => {
    const data = departments.map((d) => ({
      'កូដនាយកដ្ឋាន': d.dept_id,
      'ឈ្មោះនាយកដ្ឋាន': d.dept_name,
      'ការពិពណ៌នា': d.description,
      'ប្រធានផ្នែក': d.manager_name || '—',
      'ចំនួនបុគ្គលិក': employees.filter((e) => e.department === d.dept_name).length,
    }));
    exportToExcel(data, `departments_${new Date().toISOString().slice(0, 10)}`);
    toast({
      type: 'success',
      title: 'បានទាញយកឯកសារ Excel រួចរាល់',
      durationMs: 2600,
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Building2 className="w-6 h-6 text-indigo-600" />
            <span>គ្រប់គ្រងនាយកដ្ឋាន (Departments)</span>
          </h2>
          <p className="text-sm text-slate-700 mt-1">
            រៀបចំរចនាសម្ព័ន្ធអង្គភាព នាយកដ្ឋាន និងបែងចែកបុគ្គលិកតាមផ្នែក
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          {canAdd && (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>បន្ថែមនាយកដ្ឋាន</span>
            </button>
          )}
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

      {/* Departments Grid Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {departments.map((dept) => {
          const count = employees.filter((e) => e.department === dept.dept_name).length;
          return (
            <div
              key={dept.id}
              className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-xs sm:text-[13px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-md">
                      {dept.dept_id}
                    </span>
                    <h3 className="font-bold text-lg text-slate-900 mt-2">
                      {dept.dept_name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-sm font-bold font-mono tabular-nums">
                    <Users className="w-4 h-4 text-indigo-600" />
                    <span>{count} នាក់</span>
                  </div>
                </div>

                <p className="text-sm text-slate-700 mt-2.5 line-clamp-2 leading-relaxed">
                  {dept.description || 'គ្មានការពិពណ៌នា'}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between text-sm text-slate-700">
                <span>
                  ប្រធានផ្នែក:{' '}
                  <strong className="text-slate-900">{dept.manager_name || '—'}</strong>
                </span>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteDepartment(dept, count)}
                    className="min-h-[38px] min-w-[38px] p-2 rounded-xl text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer flex items-center justify-center"
                    title="លុបនាយកដ្ឋាន"
                    aria-label={`លុបនាយកដ្ឋាន ${dept.dept_name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Department Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              void handleAttemptCloseModal();
            }
          }}
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-xl border border-slate-200 animate-in fade-in duration-200">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3.5 mb-4">
              <h3 className="font-bold text-slate-900 text-lg">បន្ថែមនាយកដ្ឋានថ្មី</h3>
              <button
                type="button"
                onClick={() => void handleAttemptCloseModal()}
                aria-label="បិទទម្រង់"
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form ref={formRef} noValidate onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  កូដនាយកដ្ឋាន (Dept ID) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={deptId}
                  onChange={(e) => {
                    setDeptId(e.target.value);
                    if (fieldErrors.deptId) {
                      setFieldErrors((prev) => ({ ...prev, deptId: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.deptId)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.deptId),
                    'w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-[15px] font-mono focus:outline-none'
                  )}
                />
                <FormFieldError message={fieldErrors.deptId} />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  ឈ្មោះនាយកដ្ឋាន (Department Name) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={deptName}
                  onChange={(e) => {
                    setDeptName(e.target.value);
                    if (fieldErrors.deptName) {
                      setFieldErrors((prev) => ({ ...prev, deptName: undefined }));
                    }
                  }}
                  placeholder="ឧ. ផ្នែកលក់ & ទីផ្សារ"
                  aria-invalid={Boolean(fieldErrors.deptName)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.deptName),
                    'w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-[15px] focus:outline-none'
                  )}
                />
                <FormFieldError message={fieldErrors.deptName} />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  ប្រធានផ្នែក (Lead / Manager)
                </label>
                <input
                  type="text"
                  value={managerName}
                  onChange={(e) => setManagerName(e.target.value)}
                  placeholder="ឈ្មោះប្រធានផ្នែក..."
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-[15px] focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  ការពិពណ៌នាការងារ (Description)
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="ភារកិច្ច និងការទទួលខុសត្រូវ..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-[15px] focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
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
                  រក្សាទុក
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
