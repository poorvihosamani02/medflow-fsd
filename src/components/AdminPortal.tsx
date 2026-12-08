import { useMemo, useState } from 'react';
import {
  Activity,
  BedDouble,
  Building2,
  Download,
  FileText,
  LogOut,
  Plus,
  RotateCcw,
  Sparkles,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { DoctorDirectoryView } from './DoctorDirectoryView';
import {
  computeDepartmentStats,
  computeQueueSummary,
  exportPatientsToCsv,
  getAcuityLabel,
  getStatusLabel,
} from '../utils/queueLogic';
import type { PublicHospitalState } from '../utils/api';
import type {
  AuthSession,
  Department,
  DoctorProfile,
  HospitalResource,
  PatientRecord,
  QueueType,
} from '../types/medflow';
import type { PatientModalTab } from './PatientDetailModal';

type AdminNav = 'overview' | 'departments' | 'doctors' | 'patients' | 'resources' | 'audit';

interface AdminPortalProps {
  session: AuthSession;
  state: PublicHospitalState;
  aiLoading: boolean;
  aiError: string | null;
  onClearAiError: () => void;
  onAiOptimizeQueue: (scope?: { departmentCode?: string; queueType?: QueueType | 'ALL' }) => Promise<void>;
  onSignOut: () => void;
  onViewDoctor: (doctor: DoctorProfile) => void;
  onEditDoctor: (doctor: DoctorProfile) => void;
  onAddDoctor: () => void;
  onOpenPatient: (patient: PatientRecord, tab?: PatientModalTab) => void;
  onCreateDepartment: (dept: Department) => Promise<void>;
  onUpdateDepartment: (code: string, patch: Partial<Department>) => Promise<void>;
  onCreateResource: (res: Omit<HospitalResource, 'id'>) => Promise<void>;
  onUpdateResource: (id: string, patch: Partial<HospitalResource>) => Promise<void>;
  onLoadSampleBatch: () => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function AdminPortal({
  session,
  state,
  aiLoading,
  aiError,
  onClearAiError,
  onAiOptimizeQueue,
  onSignOut,
  onViewDoctor,
  onEditDoctor,
  onAddDoctor,
  onOpenPatient,
  onCreateDepartment,
  onUpdateDepartment,
  onCreateResource,
  onUpdateResource,
  onLoadSampleBatch,
  onResetDemo,
}: AdminPortalProps) {
  const [nav, setNav] = useState<AdminNav>('overview');
  const [busy, setBusy] = useState(false);

  // Create Department form
  const [showNewDept, setShowNewDept] = useState(false);
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptFloor, setDeptFloor] = useState('');
  const [deptOpd, setDeptOpd] = useState('8');
  const [deptIpd, setDeptIpd] = useState('4');
  const [deptErr, setDeptErr] = useState<string | null>(null);

  // Create Resource form
  const [showNewRes, setShowNewRes] = useState(false);
  const [resName, setResName] = useState('');
  const [resCat, setResCat] = useState<HospitalResource['category']>('INPATIENT_BED');
  const [resTotal, setResTotal] = useState('4');
  const [resInUse, setResInUse] = useState('0');
  const [resLoc, setResLoc] = useState('');

  const summary = useMemo(() => computeQueueSummary(state.patients), [state.patients]);
  const deptStats = useMemo(
    () => computeDepartmentStats(state.departments, state.patients),
    [state.departments, state.patients],
  );
  const deptNames = useMemo(
    () => Object.fromEntries(state.departments.map((d) => [d.code, d.name])),
    [state.departments],
  );

  const handleExportCsv = () => {
    const csv = exportPatientsToCsv(state.patients, state.doctors);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medflow-${session.hospitalId.toLowerCase()}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeptErr(null);
    if (!deptCode.trim() || !deptName.trim()) {
      setDeptErr('Provide both a short code and department name.');
      return;
    }
    try {
      await onCreateDepartment({
        code: deptCode.trim().toUpperCase(),
        name: deptName.trim(),
        floor: deptFloor.trim() || 'Main Wing',
        opdQuota: Math.max(1, Number(deptOpd) || 6),
        ipdQuota: Math.max(1, Number(deptIpd) || 4),
      });
      setDeptCode('');
      setDeptName('');
      setDeptFloor('');
      setShowNewDept(false);
    } catch (err) {
      setDeptErr(err instanceof Error ? err.message : 'Unable to create department.');
    }
  };

  const handleAddRes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resName.trim()) return;
    await onCreateResource({
      name: resName.trim(),
      category: resCat,
      total: Math.max(1, Number(resTotal) || 1),
      inUse: Math.max(0, Number(resInUse) || 0),
      location: resLoc.trim() || 'Main Facility',
    });
    setResName('');
    setResLoc('');
    setShowNewRes(false);
  };

  const totalOpdShare =
    summary.totalActive > 0 ? Math.round((summary.opdActive / summary.totalActive) * 100) : 50;
  const totalIpdShare = 100 - totalOpdShare;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F4] text-[#111214]">
      {/* Strict 3-zone top bar */}
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E4E2DC] px-6 flex items-center justify-between gap-8">
        <BrandMark size="sm" />
        <p className="hidden md:block text-xs font-mono text-[#52545A] truncate">
          {session.hospitalName} · {session.hospitalId} · {session.displayName}
        </p>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#111214] bg-white border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row">
        <aside className="w-full lg:w-[252px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E4E2DC] p-4 flex flex-col gap-5">
          <nav className="flex lg:flex-col gap-1 overflow-x-auto" aria-label="Administration sections">
            {[
              { id: 'overview' as const, label: 'Executive Overview', icon: Activity },
              { id: 'departments' as const, label: 'Quotas & Units', count: state.departments.length, icon: Building2 },
              { id: 'doctors' as const, label: 'Physicians & History', count: state.doctors.length, icon: Stethoscope },
              { id: 'patients' as const, label: 'Patient Registry', count: state.patients.length, icon: Users },
              { id: 'resources' as const, label: 'OR & Bed Resources', count: state.resources.length, icon: BedDouble },
              { id: 'audit' as const, label: 'Audit Trail', count: state.auditLog.length, icon: FileText },
            ].map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setNav(item.id)}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#111214] text-white'
                      : 'text-[#52545A] hover:text-[#111214] hover:bg-[#F3F2EE]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-white/80' : 'text-[#76787E]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:flex flex-col gap-2 pt-3 border-t border-[#ECEAE4]">
            <button
              type="button"
              onClick={onAddDoctor}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#111214] bg-[#F8F7F4] border border-[#E4E2DC] rounded-xl hover:border-[#CECCC4] transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Physician</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setNav('departments');
                setShowNewDept(true);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#111214] bg-[#F8F7F4] border border-[#E4E2DC] rounded-xl hover:border-[#CECCC4] transition-colors whitespace-nowrap"
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Create Department</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                setBusy(true);
                try {
                  await onResetDemo();
                } finally {
                  setBusy(false);
                }
              }}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#52545A] hover:text-[#111214] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Seed Data</span>
            </button>
          </div>
        </aside>

        <main className="flex-1 min-w-0 px-5 sm:px-8 py-7 space-y-6">
          {nav === 'overview' && (
            <>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display font-bold text-2xl sm:text-[28px] tracking-tight text-[#111214]">
                    Operations Center
                    <span className="inline-block ml-1 h-2 w-2 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
                  </h1>
                  <p className="text-sm text-[#52545A] mt-1">
                    Separate outpatient consultation and inpatient surgical utilization across {session.hospitalName}.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => onAiOptimizeQueue()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{aiLoading ? 'Optimizing...' : 'AI Optimize Queue'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onLoadSampleBatch();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-[#1D4ED8] bg-[#EFF4FF] border border-[#DBE7FE] rounded-lg hover:bg-[#DBE7FE] transition-colors whitespace-nowrap"
                  >
                    + Load 4 Sample Cases
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] transition-colors whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {aiError && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-3 bg-[#FFF1F2] border border-[#FECDD3] rounded-xl px-4 py-3 text-xs text-[#BE123C]"
                >
                  <span>{aiError}</span>
                  <button type="button" onClick={onClearAiError} aria-label="Dismiss AI error">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* 4 KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
                  <p className="text-xs text-[#76787E]">Outpatient Consults (OPD)</p>
                  <p className="font-display font-bold text-[28px] text-[#1D4ED8] tabular-nums mt-1 leading-none">
                    {summary.opdActive}
                  </p>
                  <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                    {summary.opdWaiting} waiting · {summary.opdInConsult} active
                  </p>
                </div>
                <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
                  <p className="text-xs text-[#76787E]">Inpatient &amp; Surgical (IPD)</p>
                  <p className="font-display font-bold text-[28px] text-[#0F766E] tabular-nums mt-1 leading-none">
                    {summary.ipdActive}
                  </p>
                  <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                    {summary.ipdPreOp} pre-op · {summary.ipdInSurgery} in OR · {summary.ipdAdmittedOrPostOp} ward
                  </p>
                </div>
                <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
                  <p className="text-xs text-[#76787E]">Active Physicians</p>
                  <p className="font-display font-bold text-[28px] text-[#111214] tabular-nums mt-1 leading-none">
                    {state.doctors.length}
                  </p>
                  <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                    Avg {Math.round(state.doctors.reduce((s, d) => s + d.yearsExperience, 0) / Math.max(1, state.doctors.length))} yrs practice
                  </p>
                </div>
                <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
                  <p className="text-xs text-[#76787E]">Priority Waitlist</p>
                  <p
                    className={`font-display font-bold text-[28px] tabular-nums mt-1 leading-none ${
                      summary.totalWaitlisted > 0 ? 'text-[#B45309]' : 'text-[#111214]'
                    }`}
                  >
                    {summary.totalWaitlisted}
                  </p>
                  <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                    {summary.opdWaitlisted} OPD · {summary.ipdWaitlisted} IPD · {summary.completedToday} done
                  </p>
                </div>
              </div>

              {/* Dual Queue Balance bar */}
              <div className="bg-white border border-[#E4E2DC] rounded-2xl p-6 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="font-display font-bold text-base text-[#111214]">
                      Active Queue Mix · Outpatient vs Inpatient
                    </h2>
                    <p className="text-xs text-[#76787E]">
                      {summary.totalActive} total active tickets across isolated consultation and surgical admission queues
                    </p>
                  </div>
                  <div className="font-mono text-xs tabular-nums">
                    <span className="text-[#1D4ED8] font-semibold">OPD {totalOpdShare}% ({summary.opdActive})</span>
                    <span className="text-[#CECCC4] mx-2">·</span>
                    <span className="text-[#0F766E] font-semibold">IPD {totalIpdShare}% ({summary.ipdActive})</span>
                  </div>
                </div>
                <div className="h-3 rounded-full overflow-hidden flex bg-[#F0EFEA]">
                  <div className="bg-[#1D4ED8] h-full transition-all" style={{ width: `${totalOpdShare}%` }} />
                  <div className="bg-[#0F766E] h-full transition-all" style={{ width: `${totalIpdShare}%` }} />
                </div>
              </div>

              {/* Department Dual Quotas grid */}
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display font-bold text-base text-[#111214]">
                    Department Capacities (OPD &amp; IPD)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setNav('departments')}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Adjust Quotas
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {deptStats.map((d) => (
                    <div
                      key={d.code}
                      className={`bg-white border rounded-xl p-5 space-y-3.5 ${
                        d.opdFull || d.ipdFull ? 'border-[#FDA4AF]' : 'border-[#E4E2DC]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-display font-bold text-[15px] text-[#111214] truncate">{d.name}</h3>
                        <span className="font-mono text-xs text-[#76787E]">{d.code}</span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#1D4ED8] font-medium">
                            OPD Consults{d.opdFull ? ' · FULL' : ''}
                          </span>
                          <span className="font-mono tabular-nums text-[#111214]">
                            {d.opdActive}/{d.opdQuota}
                            {d.opdWaitlisted > 0 && (
                              <span className="text-[#B45309] font-semibold ml-1">+{d.opdWaitlisted} wl</span>
                            )}
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#F0EFEA] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${d.opdFull ? 'bg-[#BE123C]' : 'bg-[#1D4ED8]'}`}
                            style={{ width: `${Math.min(100, d.opdPct)}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#0F766E] font-medium">
                            IPD Admissions{d.ipdFull ? ' · FULL' : ''}
                          </span>
                          <span className="font-mono tabular-nums text-[#111214]">
                            {d.ipdActive}/{d.ipdQuota}
                            {d.ipdWaitlisted > 0 && (
                              <span className="text-[#B45309] font-semibold ml-1">+{d.ipdWaitlisted} wl</span>
                            )}
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#F0EFEA] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${d.ipdFull ? 'bg-[#BE123C]' : 'bg-[#0F766E]'}`}
                            style={{ width: `${Math.min(100, d.ipdPct)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Recent Audit Highlights */}
              <section className="bg-white border border-[#E4E2DC] rounded-2xl p-6 space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display font-bold text-base text-[#111214]">Recent Activity</h2>
                  <button
                    type="button"
                    onClick={() => setNav('audit')}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    View Full Audit Trail
                  </button>
                </div>
                <ul className="divide-y divide-[#F0EFEA]">
                  {state.auditLog.slice(0, 5).map((entry) => (
                    <li key={entry.id} className="py-2.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-xs">
                      <div>
                        <span className="font-semibold text-[#111214]">{entry.action}</span>
                        <span className="text-[#CECCC4] mx-1.5">·</span>
                        <span className="font-mono text-[#35373C]">{entry.target}</span>
                        <span className="text-[#76787E] ml-2">{entry.details}</span>
                      </div>
                      <span className="font-mono text-[11px] text-[#76787E] tabular-nums shrink-0">
                        {entry.actor} · {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}

          {nav === 'departments' && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display font-bold text-2xl tracking-tight text-[#111214]">
                    Departments &amp; Dual Quotas
                    <span className="inline-block ml-1 h-2 w-2 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
                  </h1>
                  <p className="text-sm text-[#52545A] mt-1">
                    Set separate intake ceilings for outpatient consultations (OPD) and inpatient surgical beds (IPD).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewDept((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] whitespace-nowrap self-start"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{showNewDept ? 'Close Form' : 'New Department'}</span>
                </button>
              </div>

              {showNewDept && (
                <form onSubmit={handleAddDept} className="bg-white border border-[#E4E2DC] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-2">
                    <label htmlFor="nd-code" className="block text-xs font-semibold mb-1">Code *</label>
                    <input id="nd-code" type="text" maxLength={6} value={deptCode} onChange={(e) => setDeptCode(e.target.value.toUpperCase())} placeholder="ONCO" className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
                  </div>
                  <div className="sm:col-span-3">
                    <label htmlFor="nd-name" className="block text-xs font-semibold mb-1">Department Name *</label>
                    <input id="nd-name" type="text" value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Oncology" className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-xs" />
                  </div>
                  <div className="sm:col-span-3">
                    <label htmlFor="nd-floor" className="block text-xs font-semibold mb-1">Location</label>
                    <input id="nd-floor" type="text" value={deptFloor} onChange={(e) => setDeptFloor(e.target.value)} placeholder="7th Floor · East" className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-xs" />
                  </div>
                  <div className="sm:col-span-1">
                    <label htmlFor="nd-opd" className="block text-xs font-semibold mb-1">OPD</label>
                    <input id="nd-opd" type="number" min={1} value={deptOpd} onChange={(e) => setDeptOpd(e.target.value)} className="w-full h-9 px-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
                  </div>
                  <div className="sm:col-span-1">
                    <label htmlFor="nd-ipd" className="block text-xs font-semibold mb-1">IPD</label>
                    <input id="nd-ipd" type="number" min={1} value={deptIpd} onChange={(e) => setDeptIpd(e.target.value)} className="w-full h-9 px-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
                  </div>
                  <div className="sm:col-span-2">
                    <button type="submit" className="w-full h-9 bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg hover:bg-[#1E40AF]">Create</button>
                  </div>
                  {deptErr && <p className="sm:col-span-12 text-xs text-[#BE123C]">{deptErr}</p>}
                </form>
              )}

              <div className="bg-white border border-[#E4E2DC] rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[700px] text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-xs font-semibold text-[#52545A]">
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Location</th>
                      <th className="py-3 px-4">OPD Active / Limit</th>
                      <th className="py-3 px-4">IPD Active / Limit</th>
                      <th className="py-3 px-4 text-right">Adjust Quotas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEAE4]">
                    {deptStats.map((d) => (
                      <tr key={d.code}>
                        <td className="py-3.5 px-4">
                          <span className="font-semibold text-[#111214]">{d.name}</span>
                          <span className="ml-2 font-mono text-xs text-[#76787E]">{d.code}</span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#52545A]">{d.floor}</td>
                        <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#1D4ED8] font-medium">
                          {d.opdActive} / {d.opdQuota} ({d.opdPct}%)
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#0F766E] font-medium">
                          {d.ipdActive} / {d.ipdQuota} ({d.ipdPct}%)
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3 text-xs font-mono">
                            <span className="inline-flex items-center gap-1">
                              <span className="text-[#76787E]">OPD</span>
                              <button
                                type="button"
                                aria-label={`Decrease ${d.name} OPD quota`}
                                onClick={() => onUpdateDepartment(d.code, { opdQuota: Math.max(1, d.opdQuota - 1) })}
                                className="h-7 w-7 border border-[#E4E2DC] rounded hover:bg-[#F3F2EE]"
                              >
                                -
                              </button>
                              <button
                                type="button"
                                aria-label={`Increase ${d.name} OPD quota`}
                                onClick={() => onUpdateDepartment(d.code, { opdQuota: d.opdQuota + 1 })}
                                className="h-7 w-7 border border-[#E4E2DC] rounded hover:bg-[#F3F2EE]"
                              >
                                +
                              </button>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span className="text-[#76787E]">IPD</span>
                              <button
                                type="button"
                                aria-label={`Decrease ${d.name} IPD quota`}
                                onClick={() => onUpdateDepartment(d.code, { ipdQuota: Math.max(1, d.ipdQuota - 1) })}
                                className="h-7 w-7 border border-[#E4E2DC] rounded hover:bg-[#F3F2EE]"
                              >
                                -
                              </button>
                              <button
                                type="button"
                                aria-label={`Increase ${d.name} IPD quota`}
                                onClick={() => onUpdateDepartment(d.code, { ipdQuota: d.ipdQuota + 1 })}
                                className="h-7 w-7 border border-[#E4E2DC] rounded hover:bg-[#F3F2EE]"
                              >
                                +
                              </button>
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {nav === 'doctors' && (
            <DoctorDirectoryView
              doctors={state.doctors}
              departments={state.departments}
              patients={state.patients}
              title="Physicians & Credential History"
              subtitle="Add or update physician degrees, board certifications, and prior hospital experience records."
              onViewProfile={onViewDoctor}
              onEditDoctor={onEditDoctor}
              onAddDoctor={onAddDoctor}
            />
          )}

          {nav === 'patients' && (
            <section className="space-y-5">
              <div>
                <h1 className="font-display font-bold text-2xl tracking-tight text-[#111214]">
                  Hospital Patient Registry
                  <span className="inline-block ml-1 h-2 w-2 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
                </h1>
                <p className="text-sm text-[#52545A] mt-1">
                  All outpatient consultation and inpatient surgical records across {session.hospitalId}.
                </p>
              </div>
              <div className="bg-white border border-[#E4E2DC] rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[780px] text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-xs font-semibold text-[#52545A]">
                      <th className="py-3 px-4">Ticket</th>
                      <th className="py-3 px-4">Queue</th>
                      <th className="py-3 px-4">Patient</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Acuity</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEAE4]">
                    {state.patients.map((p) => (
                      <tr key={p.id} className="hover:bg-[#FAF9F6]">
                        <td className="py-3 px-4 font-mono text-xs font-semibold whitespace-nowrap">
                          <span className={p.queueType === 'INPATIENT' ? 'text-[#0F766E]' : 'text-[#1D4ED8]'}>
                            {p.ticketNumber}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#52545A] whitespace-nowrap">
                          {p.queueType === 'INPATIENT' ? 'Inpatient / Surgical' : 'Outpatient Consult'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#111214]">{p.name}</div>
                          <div className="font-mono text-xs text-[#76787E]">{p.mrn} · {p.age}y {p.gender}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#35373C]">
                          {deptNames[p.departmentCode] ?? p.departmentCode}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#52545A]">{getAcuityLabel(p.acuity)}</td>
                        <td className="py-3 px-4 text-xs text-[#52545A]">{getStatusLabel(p.status)}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenPatient(p, 'chart')}
                            className="text-xs font-medium text-[#1D4ED8] hover:underline"
                          >
                            Chart
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {nav === 'resources' && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display font-bold text-2xl tracking-tight text-[#111214]">
                    Operating Rooms &amp; Beds
                    <span className="inline-block ml-1 h-2 w-2 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
                  </h1>
                  <p className="text-sm text-[#52545A] mt-1">
                    Track OR suites, ICU/ward inpatient beds, and outpatient clinic rooms.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewRes((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg whitespace-nowrap self-start"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{showNewRes ? 'Close Form' : 'Add Resource'}</span>
                </button>
              </div>

              {showNewRes && (
                <form onSubmit={handleAddRes} className="bg-white border border-[#E4E2DC] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-4">
                    <label htmlFor="nr-name" className="block text-xs font-semibold mb-1">Resource Name</label>
                    <input id="nr-name" type="text" value={resName} onChange={(e) => setResName(e.target.value)} placeholder="Hybrid Cardiac OR" className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-xs" />
                  </div>
                  <div className="sm:col-span-3">
                    <label htmlFor="nr-cat" className="block text-xs font-semibold mb-1">Category</label>
                    <select id="nr-cat" value={resCat} onChange={(e) => setResCat(e.target.value as HospitalResource['category'])} className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-xs">
                      <option value="OR_SUITE">OR Suite</option>
                      <option value="ICU_BED">ICU Bed</option>
                      <option value="INPATIENT_BED">Inpatient Bed</option>
                      <option value="CONSULT_ROOM">Consult Room</option>
                      <option value="DIAGNOSTIC">Diagnostic Unit</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="nr-loc" className="block text-xs font-semibold mb-1">Location</label>
                    <input id="nr-loc" type="text" value={resLoc} onChange={(e) => setResLoc(e.target.value)} placeholder="3rd Floor" className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-xs" />
                  </div>
                  <div className="sm:col-span-1">
                    <label htmlFor="nr-tot" className="block text-xs font-semibold mb-1">Total</label>
                    <input id="nr-tot" type="number" min={1} value={resTotal} onChange={(e) => setResTotal(e.target.value)} className="w-full h-9 px-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
                  </div>
                  <div className="sm:col-span-2">
                    <button type="submit" className="w-full h-9 bg-[#111214] text-white text-xs font-semibold rounded-lg">Save</button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {state.resources.map((r) => {
                  const pct = Math.round((r.inUse / Math.max(1, r.total)) * 100);
                  const isHigh = pct >= 85;
                  return (
                    <div key={r.id} className="bg-white border border-[#E4E2DC] rounded-xl p-5 space-y-3">
                      <div>
                        <p className="text-[11px] font-mono text-[#76787E]">{r.location}</p>
                        <h3 className="font-display font-bold text-base text-[#111214] mt-0.5">{r.name}</h3>
                        {r.notes && <p className="text-xs text-[#52545A] mt-0.5">{r.notes}</p>}
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-mono tabular-nums">
                          <span className="text-[#52545A]">{r.total - r.inUse} free</span>
                          <span className="font-semibold text-[#111214]">{r.inUse} / {r.total} ({pct}%)</span>
                        </div>
                        <div className="h-1.5 bg-[#F0EFEA] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${isHigh ? 'bg-[#BE123C]' : 'bg-[#0F766E]'}`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-1 text-xs font-mono">
                        <button
                          type="button"
                          aria-label={`Release one ${r.name}`}
                          onClick={() => onUpdateResource(r.id, { inUse: Math.max(0, r.inUse - 1) })}
                          className="px-2.5 py-1 border border-[#E4E2DC] rounded hover:bg-[#F3F2EE]"
                        >
                          -1 Used
                        </button>
                        <button
                          type="button"
                          aria-label={`Occupy one ${r.name}`}
                          onClick={() => onUpdateResource(r.id, { inUse: Math.min(r.total, r.inUse + 1) })}
                          className="px-2.5 py-1 border border-[#E4E2DC] rounded hover:bg-[#F3F2EE]"
                        >
                          +1 Used
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {nav === 'audit' && (
            <section className="space-y-5">
              <div>
                <h1 className="font-display font-bold text-2xl tracking-tight text-[#111214]">
                  Clinical Audit Trail
                  <span className="inline-block ml-1 h-2 w-2 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
                </h1>
                <p className="text-sm text-[#52545A] mt-1">
                  Chronological log of outpatient registrations, inpatient admissions, escalations, and physician credential edits.
                </p>
              </div>
              <div className="bg-white border border-[#E4E2DC] rounded-xl divide-y divide-[#ECEAE4]">
                {state.auditLog.map((entry) => (
                  <div key={entry.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <p className="text-[#111214]">
                        <span className="font-semibold">{entry.action}</span>
                        <span className="text-[#CECCC4] mx-1.5">·</span>
                        <span className="font-mono">{entry.target}</span>
                        {entry.queueType && (
                          <>
                            <span className="text-[#CECCC4] mx-1.5">·</span>
                            <span className={entry.queueType === 'INPATIENT' ? 'text-[#0F766E] font-medium' : 'text-[#1D4ED8] font-medium'}>
                              {entry.queueType === 'INPATIENT' ? 'IPD' : 'OPD'}
                            </span>
                          </>
                        )}
                      </p>
                      <p className="text-[#52545A]">{entry.details}</p>
                    </div>
                    <p className="font-mono text-[11px] text-[#76787E] tabular-nums shrink-0">
                      {entry.actor} · {new Date(entry.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
