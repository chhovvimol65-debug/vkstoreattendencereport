import React, { useState } from 'react';
import { ClipboardList, Search, Clock, Shield } from 'lucide-react';
import { AuditLogEntry } from '../../types';
import { formatDateTime12h } from '../../services/shifts';

interface AuditLogViewProps {
  logs: AuditLogEntry[];
}

export const AuditLogView: React.FC<AuditLogViewProps> = ({ logs }) => {
  const [searchTerm, setSearchTerm] = useState('');

  const filtered = logs.filter(
    (l) =>
      l.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.actor_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.target.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-indigo-600" />
            <span>Audit Log &amp; ប្រវត្តិសកម្មភាពប្រព័ន្ធ</span>
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            កត់ត្រារាល់សកម្មភាពសំខាន់ៗដូចជា Check-In, Check-Out, ការកែប្រែទិន្នន័យ និងការគណនាប្រាក់ខែ
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="ស្វែងរកតាមសកម្មភាព..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-indigo-600 bg-white"
          />
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px] border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-700 text-[13px] font-bold border-b border-slate-200">
                <th className="py-3.5 px-4">ពេលវេលា</th>
                <th className="py-3.5 px-4">អ្នកធ្វើសកម្មភាព (Actor)</th>
                <th className="py-3.5 px-4">សកម្មភាព (Action)</th>
                <th className="py-3.5 px-4">គោលដៅ (Target)</th>
                <th className="py-3.5 px-4">ព័ត៌មានលម្អិត</th>
                <th className="py-3.5 px-4 text-center">លទ្ធផល</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length > 0 ? (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-[13px] text-slate-700 whitespace-nowrap">
                      {formatDateTime12h(log.timestamp, { includeSeconds: true })}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{log.actor_name}</div>
                      <div className="text-[12.5px] text-slate-600">{log.actor_role}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-mono font-bold text-[12.5px] px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-800 text-[13px]">{log.target}</td>
                    <td className="py-3.5 px-4 text-slate-700 text-[13px] max-w-sm truncate">
                      {log.details || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="px-2.5 py-0.5 rounded-full text-[12px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        {log.result}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-slate-600">
                    គ្មានទិន្នន័យ Audit Log ទេ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
