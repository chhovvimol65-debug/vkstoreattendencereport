import React from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { PayrollItem } from '../../../types';

interface PaySlipStatusBadgeProps {
  status: PayrollItem['review_status'];
  payrollStatus: PayrollItem['status'];
}

export const PaySlipStatusBadge: React.FC<PaySlipStatusBadgeProps> = ({
  status,
  payrollStatus,
}) => {
  if (payrollStatus === 'Finalized') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>បិទបញ្ជី &amp; ទូទាត់ (Finalized)</span>
      </span>
    );
  }
  if (status === 'Approved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>បានយល់ព្រម (Approved)</span>
      </span>
    );
  }
  if (status === 'Rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
        <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
        <span>បានបដិសេធ (Rejected)</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
      <span>រង់ចាំការពិនិត្យ (Pending)</span>
    </span>
  );
};
