import React from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { PayrollItem } from '../../../types';

interface PayrollStatusBadgeProps {
  item: PayrollItem;
}

export const PayrollStatusBadge: React.FC<PayrollStatusBadgeProps> = ({ item: p }) => {
  if (!p.sent_to_employee && p.status !== 'Finalized') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600 whitespace-nowrap">
        <Clock className="w-4 h-4 text-slate-500 shrink-0" />
        <span>មិនទាន់ផ្ញើ</span>
      </span>
    );
  }
  if (p.review_status === 'Approved' || p.status === 'Finalized') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
        <span>បុគ្គលិកយល់ព្រម</span>
      </span>
    );
  }
  if (p.review_status === 'Rejected') {
    return (
      <div className="space-y-0.5">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-rose-700 whitespace-nowrap">
          <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>បុគ្គលិកបដិសេធ</span>
        </span>
        {p.employee_comment && (
          <div
            className="text-[12.5px] font-medium text-rose-700 max-w-[220px] truncate"
            title={p.employee_comment}
          >
            {p.employee_comment}
          </div>
        )}
      </div>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-amber-800 whitespace-nowrap">
      <Clock className="w-4 h-4 text-amber-600 shrink-0" />
      <span>រង់ចាំបុគ្គលិកពិនិត្យ</span>
    </span>
  );
};
