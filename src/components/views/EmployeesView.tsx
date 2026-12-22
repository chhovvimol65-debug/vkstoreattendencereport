import React, { useRef, useState } from 'react';
import {
  UserPlus,
  FileSpreadsheet,
  FileText,
  Search,
} from 'lucide-react';
import {
  Employee,
  Department,
  CurrentUser,
  UserRole,
  UserPermissionOverrides,
  CompanyShiftConfig,
  DayOffScheduleConfig,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
} from '../../types';
import {
  DEFAULT_COMPANY_SHIFT_CONFIG,
  createDefaultWeeklyScheduleForEmployee,
  formatEmployeeWeeklyScheduleSummary,
  formatFlexibleShiftSummary,
  normalizeTimeHHMM,
  resolveEmployeeShiftMode,
  sanitizeEmployeeWeeklySchedule,
} from '../../services/shifts';
import { validateWeeklyScheduleDraft } from '../EmployeeWorkScheduleEditor';
import { validateFlexibleShiftDraft } from '../FlexibleShiftEditor';
import {
  exportToExcel,
  canUserDo,
  normalizeCambodiaPhone,
  isValidPhoneE164,
  PERMISSION_MATRIX_GROUPS,
  getRoleDefaultPermissions,
  resolveUserPermissions,
  computeCustomPermissionDelta,
  summarizePermissionDelta,
} from '../../utils/helpers';
import { downloadEmployeesPdfReport } from '../../services/employeesPdf';
import type { PdfOrientation } from '../../utils/pdfConfig';
import { PdfOrientationDialog } from '../ui/PdfOrientationDialog';
import {
  focusFirstInvalidField,
  useFeedback,
} from '../ui/FeedbackSystem';
import {
  EmployeeFieldErrors,
  buildEmployeeFormSnapshot,
  buildEmployeesExportRows,
  filterEmployees,
} from './employees/employees.logic';
import { EmployeeDirectoryList } from './employees/EmployeeDirectoryList';
import { EmployeeFormModal } from './employees/EmployeeFormModal';

interface EmployeesViewProps {
  employees: Employee[];
  departments: Department[];
  currentUser: CurrentUser | null;
  storeName?: string;
  shiftConfig?: CompanyShiftConfig;
  dayOffConfig?: DayOffScheduleConfig;
  weeklySchedules?: Record<string, EmployeeWeeklySchedule>;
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
  onAddEmployee: (emp: Omit<Employee, 'id'>) => void;
  onUpdateEmployee: (id: string, updates: Partial<Employee>) => void;
  onToggleStatus: (id: string) => void;
  onResetDevice: (id: string) => void;
  onDeleteEmployee: (id: string) => void;
}

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  employees,
  departments,
  currentUser,
  storeName,
  shiftConfig,
  dayOffConfig,
  weeklySchedules = {},
  onUpdateShiftConfig,
  onSaveWeeklySchedule,
  onCopyWeeklySchedule,
  onAddEmployee,
  onUpdateEmployee,
  onToggleStatus,
  onResetDevice,
  onDeleteEmployee,
}) => {
  const { confirm, toast } = useFeedback();
  const formRef = useRef<HTMLFormElement | null>(null);
  const initialSnapshotRef = useRef<string>('');

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterDept, setFilterDept] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isPdfDialogOpen, setIsPdfDialogOpen] = useState<boolean>(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form State
  const [empId, setEmpId] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [department, setDepartment] = useState<string>('');
  const [position, setPosition] = useState<string>('');
  const [role, setRole] = useState<UserRole>('Staff');
  const [baseSalary, setBaseSalary] = useState<number>(1800000);
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');
  const [phone, setPhone] = useState<string>('');
  const [loginPin, setLoginPin] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);
  const [email, setEmail] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const activeShiftConfig = shiftConfig || DEFAULT_COMPANY_SHIFT_CONFIG;
  const [shiftAssignment, setShiftAssignment] = useState<EmployeeShiftMode>('shift1');
  const [weeklyDraft, setWeeklyDraft] = useState<EmployeeWeeklySchedule>(() => ({
    ...createDefaultWeeklyScheduleForEmployee('', 'shift1', activeShiftConfig, null),
    enabled: true,
  }));
  const [isShiftEditorOpen, setIsShiftEditorOpen] = useState<boolean>(false);
  const [editShift1Start, setEditShift1Start] = useState<string>(
    activeShiftConfig.shift1.startTime
  );
  const [editShift1End, setEditShift1End] = useState<string>(activeShiftConfig.shift1.endTime);
  const [editShift2Start, setEditShift2Start] = useState<string>(
    activeShiftConfig.shift2.startTime
  );
  const [editShift2End, setEditShift2End] = useState<string>(activeShiftConfig.shift2.endTime);
  const [editGraceMinutes, setEditGraceMinutes] = useState<number>(activeShiftConfig.graceMinutes);
  const [editCutoffMinutes, setEditCutoffMinutes] = useState<number>(
    activeShiftConfig.checkInCutoffMinutes ?? 60
  );
  const [editOpenBeforeMinutes, setEditOpenBeforeMinutes] = useState<number>(
    activeShiftConfig.nextShiftOpenBeforeMinutes ?? 30
  );
  const [permViews, setPermViews] = useState<Record<string, boolean>>({});
  const [permActions, setPermActions] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<EmployeeFieldErrors>({});

  const actor = currentUser?.employee || 'Staff';
  const userRole = currentUser?.employee?.role || 'Staff';
  const isAdminActor = userRole === 'Admin';
  const canAdd = canUserDo(actor, 'emp_add');
  const canEdit = canUserDo(actor, 'emp_edit');
  const canDelete = canUserDo(actor, 'emp_delete');
  const canToggle = canUserDo(actor, 'emp_toggle');
  const canResetDevice = canUserDo(actor, 'emp_reset_device');
  const canExport = canUserDo(actor, 'export');

  const applyChecklistForRole = (
    targetRole: UserRole,
    custom?: UserPermissionOverrides | null
  ) => {
    const resolved = custom
      ? resolveUserPermissions({ role: targetRole, custom_permissions: custom } as Employee)
      : getRoleDefaultPermissions(targetRole);
    setPermViews(resolved.views);
    setPermActions(resolved.actions);
    return resolved;
  };

  const isFormDirty = () => {
    const currentSnapshot = buildEmployeeFormSnapshot({
      empId: empId.trim(),
      name: name.trim(),
      gender,
      department,
      position: position.trim(),
      role,
      baseSalary: Number(baseSalary) || 0,
      status,
      phone: phone.trim(),
      loginPin: loginPin.trim(),
      email: email.trim(),
      username: username.trim(),
      shiftAssignment,
      weeklyDraft,
      permViews,
      permActions,
    });
    return currentSnapshot !== initialSnapshotRef.current;
  };

  const currentPermDelta = computeCustomPermissionDelta(role, permViews, permActions);
  const currentDeltaSummary = summarizePermissionDelta({
    role,
    custom_permissions: currentPermDelta,
  });
  const roleDefaults = getRoleDefaultPermissions(role);

  const allMatrixViewIds = PERMISSION_MATRIX_GROUPS.flatMap((g) => g.views.map((v) => v.id));
  const allMatrixActionIds = PERMISSION_MATRIX_GROUPS.flatMap((g) => [
    ...g.views.flatMap((v) => (v.actions || []).map((a) => a.id)),
    ...(g.extraActions || []).map((a) => a.id),
  ]);
  const enabledViewsCount = allMatrixViewIds.filter((id) => Boolean(permViews[id])).length;
  const enabledActionsCount = allMatrixActionIds.filter((id) => Boolean(permActions[id])).length;

  const filtered = filterEmployees(employees, searchTerm, filterDept, filterStatus);
  const hasActiveFilters = searchTerm.trim() !== '' || filterDept !== 'all' || filterStatus !== 'all';

  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterDept('all');
    setFilterStatus('all');
  };

  const generateRandomPin = () => {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    setLoginPin(pin);
    setShowPin(true);
    setFieldErrors((prev) => ({ ...prev, loginPin: undefined }));
  };

  const syncDraftShiftEditor = () => {
    setEditShift1Start(activeShiftConfig.shift1.startTime);
    setEditShift1End(activeShiftConfig.shift1.endTime);
    setEditShift2Start(activeShiftConfig.shift2.startTime);
    setEditShift2End(activeShiftConfig.shift2.endTime);
    setEditGraceMinutes(activeShiftConfig.graceMinutes);
    setEditCutoffMinutes(activeShiftConfig.checkInCutoffMinutes ?? 60);
    setEditOpenBeforeMinutes(activeShiftConfig.nextShiftOpenBeforeMinutes ?? 30);
    setIsShiftEditorOpen(false);
  };

  const handleOpenAdd = () => {
    const newEmpId = `EMP-${Math.floor(1000 + Math.random() * 9000)}`;
    const defaultDept = departments[0]?.dept_name || 'រដ្ឋបាល & ធនធានមនុស្ស';
    const resolvedPerms = applyChecklistForRole('Staff', null);
    const defaultWeekly: EmployeeWeeklySchedule = {
      ...createDefaultWeeklyScheduleForEmployee(newEmpId, 'shift1', activeShiftConfig, null),
      enabled: Boolean(onSaveWeeklySchedule),
    };

    setEditingId(null);
    setEmpId(newEmpId);
    setName('');
    setGender('Male');
    setDepartment(defaultDept);
    setPosition('');
    setRole('Staff');
    setBaseSalary(1800000);
    setStatus('Active');
    setPhone('');
    setLoginPin('');
    setShowPin(true);
    setEmail('');
    setUsername('');
    setShiftAssignment('shift1');
    setWeeklyDraft(defaultWeekly);
    syncDraftShiftEditor();
    setFieldErrors({});

    initialSnapshotRef.current = buildEmployeeFormSnapshot({
      empId: newEmpId,
      name: '',
      gender: 'Male',
      department: defaultDept,
      position: '',
      role: 'Staff',
      baseSalary: 1800000,
      status: 'Active',
      phone: '',
      loginPin: '',
      email: '',
      username: '',
      shiftAssignment: 'shift1',
      weeklyDraft: defaultWeekly,
      permViews: resolvedPerms.views,
      permActions: resolvedPerms.actions,
    });

    setIsModalOpen(true);
  };

  const handleOpenEdit = (emp: Employee) => {
    const mode = resolveEmployeeShiftMode(emp);
    const resolvedPerms = applyChecklistForRole(emp.role, emp.custom_permissions);
    const nextStatus = emp.status === 'Suspended' ? 'Inactive' : emp.status;
    const existingWeekly = weeklySchedules[emp.emp_id];
    let nextWeekly: EmployeeWeeklySchedule;
    if (existingWeekly) {
      nextWeekly = sanitizeEmployeeWeeklySchedule(
        {
          ...existingWeekly,
          days: JSON.parse(JSON.stringify(existingWeekly.days)),
        },
        emp.emp_id,
        activeShiftConfig
      );
      nextWeekly.enabled = existingWeekly.enabled;
    } else {
      const weeklyOff = dayOffConfig?.weeklyDefaults?.[emp.emp_id] ?? null;
      const legacyBased = createDefaultWeeklyScheduleForEmployee(
        emp.emp_id,
        mode,
        activeShiftConfig,
        weeklyOff
      );
      nextWeekly = {
        ...legacyBased,
        enabled: false,
      };
    }

    setEditingId(emp.id);
    setEmpId(emp.emp_id);
    setName(emp.name);
    setGender(emp.gender);
    setDepartment(emp.department);
    setPosition(emp.position);
    setRole(emp.role);
    setBaseSalary(emp.base_salary);
    setStatus(nextStatus);
    setPhone(emp.phone);
    setLoginPin('');
    setShowPin(false);
    setEmail(emp.email || '');
    setUsername(emp.username);
    setShiftAssignment(mode);
    setWeeklyDraft(nextWeekly);
    syncDraftShiftEditor();
    setFieldErrors({});

    initialSnapshotRef.current = buildEmployeeFormSnapshot({
      empId: emp.emp_id,
      name: emp.name.trim(),
      gender: emp.gender,
      department: emp.department,
      position: emp.position.trim(),
      role: emp.role,
      baseSalary: Number(emp.base_salary) || 0,
      status: nextStatus,
      phone: emp.phone.trim(),
      loginPin: '',
      email: (emp.email || '').trim(),
      username: emp.username.trim(),
      shiftAssignment: mode,
      weeklyDraft: nextWeekly,
      permViews: resolvedPerms.views,
      permActions: resolvedPerms.actions,
    });

    setIsModalOpen(true);
  };

  const handleSaveGlobalShiftHours = async () => {
    if (!onUpdateShiftConfig) return;
    const s1Start = normalizeTimeHHMM(editShift1Start, activeShiftConfig.shift1.startTime);
    const s1End = normalizeTimeHHMM(editShift1End, activeShiftConfig.shift1.endTime);
    const s2Start = normalizeTimeHHMM(editShift2Start, activeShiftConfig.shift2.startTime);
    const s2End = normalizeTimeHHMM(editShift2End, activeShiftConfig.shift2.endTime);

    if (s1End <= s1Start || s2End <= s2Start) {
      toast({
        type: 'error',
        title: 'ម៉ោងវេនមិនត្រឹមត្រូវ',
        message: 'ម៉ោងចេញ (End Time) ត្រូវតែធំជាងម៉ោងចូល (Start Time) ទាំងវេនទី ១ និងវេនទី ២។',
      });
      return;
    }

    const safeGrace = Math.max(0, Math.min(180, Math.round(Number(editGraceMinutes) || 0)));
    const safeCutoff = Math.max(0, Math.min(480, Math.round(Number(editCutoffMinutes) || 0)));
    const safeOpenBefore = Math.max(0, Math.min(240, Math.round(Number(editOpenBeforeMinutes) || 0)));

    const decision = await confirm({
      title: 'បញ្ជាក់ការរក្សាទុកម៉ោងវេនរួម',
      message: 'ការកែប្រែម៉ោងវេនរួមនេះនឹងអនុវត្តចំពោះបុគ្គលិកទាំងអស់ដែលប្រើម៉ោងវេនរួម (Fixed)។',
      details: [
        `${activeShiftConfig.shift1.name}: ${s1Start} – ${s1End}`,
        `${activeShiftConfig.shift2.name}: ${s2Start} – ${s2End}`,
        `នាទីអនុគ្រោះមកយឺត: ${safeGrace} នាទី · Cutoff វេន១: ${safeCutoff} នាទី · បើកមុនវេន២: ${safeOpenBefore} នាទី`,
      ],
      tone: 'primary',
      confirmText: 'យល់ព្រម រក្សាទុក',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    try {
      const nextConfig: CompanyShiftConfig = {
        shift1: {
          ...activeShiftConfig.shift1,
          startTime: s1Start,
          endTime: s1End,
        },
        shift2: {
          ...activeShiftConfig.shift2,
          startTime: s2Start,
          endTime: s2End,
        },
        graceMinutes: safeGrace,
        checkInCutoffMinutes: safeCutoff,
        nextShiftOpenBeforeMinutes: safeOpenBefore,
      };
      onUpdateShiftConfig(nextConfig);
      setIsShiftEditorOpen(false);
      toast({
        type: 'success',
        title: 'បានរក្សាទុកម៉ោងវេនរួមរួចរាល់',
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មិនអាចកែប្រែម៉ោងវេនធ្វើការបានទេ',
        message: (err as Error)?.message,
      });
    }
  };

  const handleRoleChange = (nextRole: UserRole) => {
    const hasCustomDiffs = computeCustomPermissionDelta(role, permViews, permActions) !== null;
    setRole(nextRole);
    if (!editingId || !hasCustomDiffs) {
      applyChecklistForRole(nextRole, null);
    }
  };

  const handleToggleView = (viewId: string, checked: boolean) => {
    setPermViews((prev) => ({ ...prev, [viewId]: checked }));
    if (!checked) {
      const childActionIds = PERMISSION_MATRIX_GROUPS.flatMap((g) => g.views)
        .filter((v) => v.id === viewId)
        .flatMap((v) => (v.actions || []).map((a) => a.id));
      if (childActionIds.length > 0) {
        setPermActions((prev) => {
          const next = { ...prev };
          childActionIds.forEach((aid) => {
            next[aid] = false;
          });
          return next;
        });
      }
    }
  };

  const handleToggleAction = (actionId: string, checked: boolean, parentViewId?: string) => {
    setPermActions((prev) => ({ ...prev, [actionId]: checked }));
    if (checked && parentViewId) {
      setPermViews((prev) => ({ ...prev, [parentViewId]: true }));
    }
  };

  const validateEmployeeForm = (): boolean => {
    const nextErrors: EmployeeFieldErrors = {};
    const cleanEmpId = empId.trim();
    const cleanName = name.trim();
    const cleanPosition = position.trim();

    if (!cleanEmpId) {
      nextErrors.empId = 'សូមបញ្ចូលកូដបុគ្គលិក (Employee ID)។';
    } else if (
      !editingId &&
      employees.some((item) => item.emp_id.trim().toLowerCase() === cleanEmpId.toLowerCase())
    ) {
      nextErrors.empId = `កូដបុគ្គលិក "${cleanEmpId}" មានរួចហើយនៅក្នុងប្រព័ន្ធ។`;
    }

    if (!cleanName) {
      nextErrors.name = 'សូមបញ្ចូលឈ្មោះបុគ្គលិក (Full Name)។';
    }

    if (!cleanPosition) {
      nextErrors.position = 'សូមបញ្ចូលមុខតំណែង (Position)។';
    }

    if (!Number.isFinite(Number(baseSalary)) || Number(baseSalary) < 0) {
      nextErrors.baseSalary = 'ប្រាក់ខែមូលដ្ឋានមិនអាចតិចជាង ០ បានទេ។';
    }

    const normalizedPhone = normalizeCambodiaPhone(phone);
    if (!isValidPhoneE164(normalizedPhone)) {
      nextErrors.phone = 'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (ឧ. 012 345 678)។';
    }

    const editingEmp = editingId ? employees.find((item) => item.id === editingId) : undefined;
    const cleanPin = loginPin.replace(/\D/g, '');
    const pinRequired = !editingId || !(editingEmp?.has_pin || editingEmp?.login_pin);
    if ((pinRequired || cleanPin.length > 0) && !/^\d{6}$/.test(cleanPin)) {
      nextErrors.loginPin = 'សូមបញ្ចូលលេខកូដ PIN ៦ ខ្ទង់ (លេខ 0–9)។';
    }

    const cleanEmail = email.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextErrors.email = 'ទម្រង់អ៊ីមែល (Email) មិនត្រឹមត្រូវទេ។';
    }

    if (weeklyDraft.flexibleShift?.enabled) {
      const flexErr = validateFlexibleShiftDraft(weeklyDraft);
      if (flexErr) {
        nextErrors.weeklySchedule = `កំហុសម៉ោងបត់បែន៖ ${flexErr}`;
      }
    } else if (weeklyDraft.enabled) {
      const scheduleErrors = validateWeeklyScheduleDraft(weeklyDraft);
      const firstErr = Object.values(scheduleErrors).find(Boolean);
      if (firstErr) {
        nextErrors.weeklySchedule = `កំហុសកាលវិភាគធ្វើការ៖ ${firstErr}`;
      }
    }

    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      focusFirstInvalidField(formRef.current);
      toast({
        type: 'error',
        title: 'ព័ត៌មានបុគ្គលិកមិនទាន់ត្រឹមត្រូវ',
        message: `សូមពិនិត្យ និងបំពេញប្រអប់ពណ៌ក្រហម (${Object.keys(nextErrors).length} ចំណុច)។`,
      });
      return false;
    }

    return true;
  };

  const executeSaveEmployee = async () => {
    if (!validateEmployeeForm()) return;

    const cleanEmpId = empId.trim();
    const cleanName = name.trim();
    const cleanPin = loginPin.replace(/\D/g, '');
    const cleanEmail = email.trim().toLowerCase();
    const isFlexibleMode = Boolean(weeklyDraft.flexibleShift?.enabled);
    const scheduleSummary = isFlexibleMode
      ? formatFlexibleShiftSummary(weeklyDraft)
      : weeklyDraft.enabled
        ? formatEmployeeWeeklyScheduleSummary(weeklyDraft)
        : `ម៉ោងវេនរួម (${shiftAssignment})`;

    const decision = await confirm({
      title: editingId ? 'បញ្ជាក់ការកែសម្រួលបុគ្គលិក' : 'បញ្ជាក់ការបន្ថែមបុគ្គលិកថ្មី',
      message: editingId
        ? `តើអ្នកពិតជាចង់រក្សាទុកការផ្លាស់ប្តូរសម្រាប់បុគ្គលិក "${cleanName}" មែនទេ?`
        : `តើអ្នកពិតជាចង់បង្កើតបុគ្គលិកថ្មី "${cleanName}" និងរក្សាទុកចូលប្រព័ន្ធមែនទេ?`,
      details: [
        `កូដបុគ្គលិក: ${cleanEmpId}`,
        `នាយកដ្ឋាន / តួនាទី: ${department} · ${position.trim()} (${role})`,
        `លេខទូរស័ព្ទ: ${phone.trim()}`,
        `កាលវិភាគធ្វើការ: ${scheduleSummary}`,
      ],
      tone: 'primary',
      confirmText: editingId ? 'យល់ព្រម កែសម្រួល' : 'យល់ព្រម បង្កើតថ្មី',
      cancelText: 'ពិនិត្យម្តងទៀត',
    });

    if (decision !== 'confirm') return;

    const customPermissionsPayload = isAdminActor
      ? computeCustomPermissionDelta(role, permViews, permActions)
      : undefined;

    const maxDailyShifts = Object.values(weeklyDraft.days).reduce(
      (max, d) => (d.isWorkingDay ? Math.max(max, d.shifts.length) : max),
      1
    );
    const derivedShiftAssignment: EmployeeShiftMode = isFlexibleMode
      ? 'shift1'
      : weeklyDraft.enabled
        ? maxDailyShifts >= 2
          ? 'both'
          : 'shift1'
        : shiftAssignment;

    try {
      if (editingId) {
        onUpdateEmployee(editingId, {
          name: cleanName,
          gender,
          department,
          position: position.trim(),
          role,
          base_salary: Number(baseSalary) || 0,
          status,
          phone: phone.trim(),
          ...(cleanPin.length === 6 ? { login_pin: cleanPin } : {}),
          email: cleanEmail,
          username: username.trim() || cleanEmpId.toLowerCase(),
          shift_assignment: derivedShiftAssignment,
          ...(isAdminActor ? { custom_permissions: customPermissionsPayload } : {}),
        });
      } else {
        onAddEmployee({
          emp_id: cleanEmpId,
          name: cleanName,
          gender,
          department,
          position: position.trim(),
          role,
          base_salary: Number(baseSalary) || 0,
          salary_type: 'KHR',
          status,
          phone: phone.trim(),
          login_pin: cleanPin,
          username: username.trim() || cleanEmpId.toLowerCase(),
          email: cleanEmail,
          shift_assignment: derivedShiftAssignment,
          ...(isAdminActor ? { custom_permissions: customPermissionsPayload } : {}),
        });
      }

      if (onSaveWeeklySchedule) {
        const hasExistingCustom = Boolean(weeklySchedules[cleanEmpId]);
        if (weeklyDraft.enabled || isFlexibleMode || hasExistingCustom) {
          const finalizedSchedule = sanitizeEmployeeWeeklySchedule(
            {
              ...weeklyDraft,
              emp_id: cleanEmpId,
            },
            cleanEmpId,
            activeShiftConfig
          );
          finalizedSchedule.enabled = isFlexibleMode ? false : weeklyDraft.enabled;
          onSaveWeeklySchedule(cleanEmpId, finalizedSchedule);
        }
      }

      setIsModalOpen(false);
      setFieldErrors({});
      toast({
        type: 'success',
        title: editingId
          ? 'បានកែសម្រួលព័ត៌មានបុគ្គលិករួចរាល់'
          : 'បានបន្ថែមបុគ្គលិកថ្មីដោយជោគជ័យ',
        message: `${cleanName} (${cleanEmpId})`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មានបញ្ហាក្នុងការរក្សាទុកព័ត៌មានបុគ្គលិក',
        message: (err as Error)?.message,
      });
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSaveEmployee();
  };

  const handleAttemptCloseModal = async () => {
    if (isFormDirty()) {
      const decision = await confirm({
        title: 'សូមបញ្ជាក់មុនពេលបិទទម្រង់បុគ្គលិក',
        message: 'អ្នកមានទិន្នន័យបុគ្គលិក ឬកាលវិភាគធ្វើការកំពុងកែប្រែមិនទាន់រក្សាទុក។ តើអ្នកចង់បោះបង់ និងបិទទម្រង់មែនទេ?',
        tone: 'warning',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'រក្សាទុកឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });

      if (decision === 'secondary') {
        await executeSaveEmployee();
        return;
      }
      if (decision !== 'confirm') return;

      setIsModalOpen(false);
      setFieldErrors({});
      toast({
        type: 'info',
        title: 'បានបោះបង់ការកែប្រែព័ត៌មានបុគ្គលិក',
        durationMs: 2800,
      });
      return;
    }

    const decision = await confirm({
      title: 'បញ្ជាក់ការបិទទម្រង់',
      message: 'តើអ្នកចង់បិទទម្រង់ព័ត៌មានបុគ្គលិកនេះមែនទេ?',
      tone: 'info',
      confirmText: 'បិទទម្រង់',
      cancelText: 'នៅបន្ត',
    });
    if (decision !== 'confirm') return;

    setIsModalOpen(false);
    setFieldErrors({});
    toast({
      type: 'info',
      title: 'បានបិទទម្រង់រួចរាល់',
      durationMs: 2400,
    });
  };

  const handleResetDeviceConfirm = async (emp: Employee) => {
    const decision = await confirm({
      title: 'បញ្ជាក់ការ Reset ឧបករណ៍បុគ្គលិក',
      message: `តើអ្នកពិតជាចង់ដោះសោការចងឧបករណ៍ (${
        emp.bound_device_label || 'បានផ្ទៀងផ្ទាត់'
      }) សម្រាប់បុគ្គលិក "${emp.name}" មែនទេ?`,
      details: ['បន្ទាប់ពី Reset បុគ្គលិកអាច Log in លើទូរស័ព្ទថ្មីបាន។'],
      tone: 'warning',
      confirmText: 'យល់ព្រម Reset ឧបករណ៍',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    onResetDevice(emp.id);
    toast({
      type: 'success',
      title: 'បាន Reset ការចងឧបករណ៍រួចរាល់',
      message: `${emp.name} (${emp.emp_id}) អាចភ្ជាប់ឧបករណ៍ថ្មីបាន។`,
    });
  };

  const handleToggleStatusConfirm = async (emp: Employee) => {
    const willDeactivate = emp.status === 'Active';
    const decision = await confirm({
      title: willDeactivate ? 'បញ្ជាក់ការផ្អាកគណនីបុគ្គលិក' : 'បញ្ជាក់ការបើកដំណើរការបុគ្គលិក',
      message: willDeactivate
        ? `តើអ្នកចង់បិទដំណើរការបុគ្គលិក "${emp.name}" (${emp.emp_id}) បណ្តោះអាសន្នមែនទេ?`
        : `តើអ្នកចង់បើកដំណើរការបុគ្គលិក "${emp.name}" (${emp.emp_id}) ឡើងវិញមែនទេ?`,
      tone: willDeactivate ? 'warning' : 'success',
      confirmText: willDeactivate ? 'យល់ព្រម បិទដំណើរការ' : 'យល់ព្រម បើកដំណើរការ',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    onToggleStatus(emp.id);
    toast({
      type: 'success',
      title: willDeactivate ? 'បានបិទដំណើរការបុគ្គលិក' : 'បានបើកដំណើរការបុគ្គលិកឡើងវិញ',
      message: `${emp.name} (${emp.emp_id})`,
    });
  };

  const handleDeleteEmployeeConfirm = async (emp: Employee) => {
    const decision = await confirm({
      title: 'បញ្ជាក់ការលុបបុគ្គលិក',
      message: `តើអ្នកពិតជាចង់លុបបុគ្គលិក "${emp.name}" (${emp.emp_id}) ចេញពីប្រព័ន្ធមែនទេ?`,
      details: ['ការលុបបុគ្គលិកចេញអាចប៉ះពាល់ដល់ការគ្រប់គ្រងគណនីចូលប្រើរបស់គាត់។'],
      tone: 'danger',
      confirmText: 'យល់ព្រម លុបចោល',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    onDeleteEmployee(emp.id);
    toast({
      type: 'success',
      title: 'បានលុបបុគ្គលិករួចរាល់',
      message: `${emp.name} (${emp.emp_id})`,
    });
  };

  const handleExport = () => {
    const data = buildEmployeesExportRows(filtered, activeShiftConfig, weeklySchedules);
    exportToExcel(data, `employees_${new Date().toISOString().slice(0, 10)}`);
    toast({
      type: 'success',
      title: 'បានទាញយកឯកសារ Excel រួចរាល់',
      durationMs: 2600,
    });
  };

  const handleExportPdf = async (orientation: PdfOrientation) => {
    if (!canExport || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const deptLabel = filterDept === 'all' ? 'នាយកដ្ឋានទាំងអស់' : filterDept;
      const statusLabel =
        filterStatus === 'all'
          ? 'ទាំងអស់'
          : filterStatus === 'active'
            ? 'Active (សកម្ម)'
            : 'Inactive (អសកម្ម)';
      const res = await downloadEmployeesPdfReport(
        {
          storeName: storeName || 'VK Store',
          generatedBy: currentUser?.employee?.name || currentUser?.employee?.emp_id || 'System',
          deptFilterLabel: deptLabel,
          statusFilterLabel: statusLabel,
          shiftConfig: activeShiftConfig,
          weeklySchedules,
          employees: filtered,
        },
        orientation
      );
      setIsPdfDialogOpen(false);
      if (res.cancelled) return;
      toast({
        type: 'success',
        title: 'បានបង្កើត និងទាញយក PDF រួចរាល់',
        message: `${res.filename} (${orientation === 'landscape' ? 'ផ្ដេក' : 'បញ្ឈរ'})`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'បរាជ័យក្នុងការបង្កើត PDF',
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Toolbar */}
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        {canAdd && (
          <button
            type="button"
            onClick={handleOpenAdd}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>បន្ថែមបុគ្គលិក</span>
          </button>
        )}
        {canExport && (
          <>
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap cursor-pointer"
              title="Export Excel"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPdfDialogOpen(true)}
              disabled={isExportingPdf}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-sm inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap cursor-pointer"
              title="Export PDF"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>{isExportingPdf ? 'កំពុងបង្កើត PDF...' : 'Export PDF'}</span>
            </button>
          </>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="ស្វែងរកតាមឈ្មោះ, ID, លេខទូរស័ព្ទ..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-[15px] text-slate-900 focus:border-indigo-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:border-indigo-600 focus:outline-none"
          >
            <option value="all">នាយកដ្ឋានទាំងអស់</option>
            {departments.map((d) => (
              <option key={d.id} value={d.dept_name}>
                {d.dept_name}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:border-indigo-600 focus:outline-none"
          >
            <option value="all">ស្ថានភាពទាំងអស់</option>
            <option value="active">Active (សកម្ម)</option>
            <option value="inactive">Inactive (អសកម្ម)</option>
          </select>
        </div>
      </div>

      <EmployeeDirectoryList
        employeesTotalCount={employees.length}
        filtered={filtered}
        userRole={userRole}
        activeShiftConfig={activeShiftConfig}
        weeklySchedules={weeklySchedules}
        canEdit={canEdit}
        canDelete={canDelete}
        canToggle={canToggle}
        canResetDevice={canResetDevice}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={handleClearFilters}
        onOpenEdit={handleOpenEdit}
        onResetDevice={(emp) => void handleResetDeviceConfirm(emp)}
        onToggleStatus={(emp) => void handleToggleStatusConfirm(emp)}
        onDeleteEmployee={(emp) => void handleDeleteEmployeeConfirm(emp)}
      />

      <EmployeeFormModal
        isOpen={isModalOpen}
        formRef={formRef}
        editingId={editingId}
        employees={employees}
        departments={departments}
        isAdminActor={isAdminActor}
        canAdd={canAdd}
        canEdit={canEdit}
        empId={empId}
        name={name}
        gender={gender}
        department={department}
        position={position}
        role={role}
        baseSalary={baseSalary}
        phone={phone}
        loginPin={loginPin}
        showPin={showPin}
        username={username}
        email={email}
        fieldErrors={fieldErrors}
        activeShiftConfig={activeShiftConfig}
        dayOffConfig={dayOffConfig}
        weeklySchedules={weeklySchedules}
        shiftAssignment={shiftAssignment}
        weeklyDraft={weeklyDraft}
        isShiftEditorOpen={isShiftEditorOpen}
        editShift1Start={editShift1Start}
        editShift1End={editShift1End}
        editShift2Start={editShift2Start}
        editShift2End={editShift2End}
        editGraceMinutes={editGraceMinutes}
        editCutoffMinutes={editCutoffMinutes}
        editOpenBeforeMinutes={editOpenBeforeMinutes}
        permViews={permViews}
        permActions={permActions}
        enabledViewsCount={enabledViewsCount}
        allMatrixViewsCount={allMatrixViewIds.length}
        enabledActionsCount={enabledActionsCount}
        allMatrixActionsCount={allMatrixActionIds.length}
        currentDeltaSummary={currentDeltaSummary}
        roleDefaults={roleDefaults}
        onAttemptClose={() => void handleAttemptCloseModal()}
        onSubmit={handleSave}
        onChangeEmpId={(val) => {
          setEmpId(val);
          if (fieldErrors.empId) {
            setFieldErrors((prev) => ({ ...prev, empId: undefined }));
          }
        }}
        onChangeName={(val) => {
          setName(val);
          if (fieldErrors.name) {
            setFieldErrors((prev) => ({ ...prev, name: undefined }));
          }
        }}
        onChangeGender={setGender}
        onChangeDepartment={setDepartment}
        onChangeRole={handleRoleChange}
        onChangePosition={(val) => {
          setPosition(val);
          if (fieldErrors.position) {
            setFieldErrors((prev) => ({ ...prev, position: undefined }));
          }
        }}
        onChangeBaseSalary={(val) => {
          setBaseSalary(val);
          if (fieldErrors.baseSalary) {
            setFieldErrors((prev) => ({ ...prev, baseSalary: undefined }));
          }
        }}
        onChangePhone={(val) => {
          setPhone(val);
          if (fieldErrors.phone) {
            setFieldErrors((prev) => ({ ...prev, phone: undefined }));
          }
        }}
        onChangeLoginPin={(val) => {
          setLoginPin(val.replace(/\D/g, '').slice(0, 6));
          if (fieldErrors.loginPin) {
            setFieldErrors((prev) => ({ ...prev, loginPin: undefined }));
          }
        }}
        onGenerateRandomPin={generateRandomPin}
        onToggleShowPin={() => setShowPin((prev) => !prev)}
        onChangeUsername={setUsername}
        onChangeEmail={(val) => {
          setEmail(val);
          if (fieldErrors.email) {
            setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }
        }}
        onUpdateShiftConfig={onUpdateShiftConfig}
        onSaveWeeklySchedule={onSaveWeeklySchedule}
        onCopyWeeklySchedule={onCopyWeeklySchedule}
        onChangeWeeklyDraft={setWeeklyDraft}
        onClearWeeklyScheduleError={() =>
          setFieldErrors((prev) => ({ ...prev, weeklySchedule: undefined }))
        }
        onChangeShiftAssignment={setShiftAssignment}
        onToggleShiftEditorOpen={() => setIsShiftEditorOpen((prev) => !prev)}
        onCloseShiftEditor={() => setIsShiftEditorOpen(false)}
        onChangeEditShift1Start={setEditShift1Start}
        onChangeEditShift1End={setEditShift1End}
        onChangeEditShift2Start={setEditShift2Start}
        onChangeEditShift2End={setEditShift2End}
        onChangeEditGraceMinutes={setEditGraceMinutes}
        onChangeEditCutoffMinutes={setEditCutoffMinutes}
        onChangeEditOpenBeforeMinutes={setEditOpenBeforeMinutes}
        onSaveGlobalShiftHours={() => void handleSaveGlobalShiftHours()}
        onResetToRoleDefaults={() => applyChecklistForRole(role, null)}
        onToggleView={handleToggleView}
        onToggleAction={handleToggleAction}
      />

      <PdfOrientationDialog
        isOpen={isPdfDialogOpen}
        reportTitle="របាយការណ៍បញ្ជីឈ្មោះបុគ្គលិក"
        reportSubtitle={`${filtered.length} បុគ្គលិក`}
        defaultOrientation="landscape"
        isExporting={isExportingPdf}
        onConfirm={(orientation) => void handleExportPdf(orientation)}
        onClose={() => setIsPdfDialogOpen(false)}
      />
    </div>
  );
};
