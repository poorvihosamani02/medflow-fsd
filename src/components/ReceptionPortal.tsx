import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Clock,
  Download,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { QueueTable } from './QueueTable';
import { DoctorDirectoryView } from './DoctorDirectoryView';
import {
  computeDepartmentStats,
  computeQueueSummary,
  exportPatientsToCsv,
  filterQueuePatients,
  getAcuityLabel,
  getStatusLabel,
  sortWaitlistedPatients,
} from '../utils/queueLogic';
import type { PublicHospitalState } from '../utils/api';
import type {
  AcuityLevel,
  AuthSession,
  DoctorProfile,
  PatientRecord,
  PatientStatus,
  QueueType,
} from '../types/medflow';
import type { PatientModalTab } from './PatientDetailModal';

type ReceptionNav = 'queues' | 'doctors' | 'directory' | 'capacities';
type QueueLayoutMode = 'SPLIT' | 'OUTPATIENT' | 'INPATIENT' | 'WAITLIST';

interface ReceptionPortalProps {
  session: AuthSession;
  state: PublicHospitalState;
  aiLoading: boolean;
  aiError: string | null;
  onClearAiError: () => void;
  onAiOptimizeQueue: (scope?: { departmentCode?: string; queueType?: QueueType | 'ALL' }) => Promise<void>;
  onRefresh: () => void;
  onSignOut: () => void;
  onOpenIntake: (queueType: QueueType, doctorId?: string) => void;
  onStatusChange: (patient: PatientRecord, nextStatus: PatientStatus) => void;
  onQuickComplete: (patient: PatientRecord) => void;
  onOpenPatient: (patient: PatientRecord, tab?: PatientModalTab) => void;
  onViewDoctor: (doctor: DoctorProfile) => void;
}

export function ReceptionPortal({
  session,
  state,
  aiLoading,
  aiError,
  onClearAiError,
  onAiOptimizeQueue,
  onRefresh,
  onSignOut,
  onOpenIntake,
  onStatusChange,
  onQuickComplete,
  onOpenPatient,
  onViewDoctor,
}: ReceptionPortalProps) {
  const [nav, setNav] = useState<ReceptionNav>('queues');
  const [queueView, setQueueView] = useState<QueueLayoutMode>('SPLIT');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [acuityFilter, setAcuityFilter] = useState<AcuityLevel | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [dirQueueFilter, setDirQueueFilter] = useState<QueueType | 'ALL'>('ALL');
  const [hideAiPanel, setHideAiPanel] = useState(false);

  const deptNames = useMemo(
    () => Object.fromEntries(state.departments.map((d) => [d.code, d.name])),
    [state.departments],
  );
  const summary = useMemo(() => computeQueueSummary(state.patients), [state.patients]);
  const deptStats = useMemo(
    () => computeDepartmentStats(state.departments, state.patients),
    [state.departments, state.patients],
  );

  const outpatientQueue = useMemo(
    () =>
      filterQueuePatients(state.patients, {
        queueType: 'OUTPATIENT',
        departmentCode: deptFilter,
        acuity: acuityFilter,
        search,
      }),
    [state.patients, deptFilter, acuityFilter, search],
  );

  const inpatientQueue = useMemo(
    () =>
      filterQueuePatients(state.patients, {
        queueType: 'INPATIENT',
        departmentCode: deptFilter,
        acuity: acuityFilter,
        search,
      }),
    [state.patients, deptFilter, acuityFilter, search],
  );

  const opdWaitlist = useMemo(
    () =>
      filterQueuePatients(state.patients, {
        queueType: 'OUTPATIENT',
        departmentCode: deptFilter,
        acuity: acuityFilter,
        search,
        onlyWaitlisted: true,
      }),
    [state.patients, deptFilter, acuityFilter, search],
  );

  const ipdWaitlist = useMemo(
    () =>
      filterQueuePatients(state.patients, {
        queueType: 'INPATIENT',
        departmentCode: deptFilter,
        acuity: acuityFilter,
        search,
        onlyWaitlisted: true,
      }),
    [state.patients, deptFilter, acuityFilter, search],
  );

  const topWaitlisted = useMemo(
    () => sortWaitlistedPatients(state.patients)[0] ?? null,
    [state.patients],
  );

  const latestPromotion = state.recentPromotions?.[0] ?? null;
  const promotedRecord = latestPromotion
    ? state.patients.find((p) => p.id === latestPromotion.patientId) ?? null
    : null;

  const directoryPatients = useMemo(
    () =>
      filterQueuePatients(state.patients, {
        queueType: dirQueueFilter,
        departmentCode: deptFilter,
        search,
        includeCompleted: true,
        includeWaitlisted: true,
      }),
    [state.patients, dirQueueFilter, deptFilter, search],
  );

  const handleExportCsv = () => {
    const csv = exportPatientsToCsv(state.patients, state.doctors);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medflow-${session.hospitalId.toLowerCase()}-queues.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunOptimize = async () => {
    setHideAiPanel(false);
    await onAiOptimizeQueue({
      departmentCode: deptFilter,
      queueType:
        queueView === 'OUTPATIENT'
          ? 'OUTPATIENT'
          : queueView === 'INPATIENT'
            ? 'INPATIENT'
            : 'ALL',
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F4] text-[#111214]">
      {/* Clean 3-zone top bar */}
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E4E2DC] px-6 flex items-center justify-between gap-8">
        <BrandMark size="sm" />
        <p className="hidden md:block text-xs font-mono text-[#52545A] truncate">
          {session.hospitalName} · {session.hospitalId} · Reception Desk
        </p>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#111214] bg-white border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Left-Side Main Dashboard Sidebar */}
        <aside
          className="w-full lg:w-[276px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E4E2DC] p-4 flex flex-col gap-5"
          aria-label="Reception main sidebar"
        >
          <nav className="flex lg:flex-col gap-1 overflow-x-auto" aria-label="Reception sections">
            {[
              { id: 'queues' as const, label: 'Dual Queues', count: summary.totalActive, icon: Clock },
              { id: 'doctors' as const, label: 'Physicians', count: state.doctors.length, icon: Stethoscope },
              { id: 'directory' as const, label: 'Patient Registry', count: summary.totalPatients, icon: Users },
              { id: 'capacities' as const, label: 'Live Capacities', icon: Building2 },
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

          {/* Left-side Vacant Seat / Auto-Promoted Patient Display */}
          <section
            aria-live="polite"
            data-testid="left-dashboard-promotion-panel"
            className={`rounded-xl border p-3.5 space-y-2 ${
              latestPromotion
                ? 'bg-[#EFF4FF] border-[#93C5FD]'
                : 'bg-[#FAF9F6] border-[#E4E2DC]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
              <span
                className={`whitespace-nowrap truncate ${
                  latestPromotion ? 'text-[#1D4ED8] font-semibold' : 'text-[#76787E]'
                }`}
              >
                {latestPromotion ? 'Vacant Seat Filled' : 'Priority Seat Watch'}
              </span>
              {latestPromotion && (
                <span className="text-[#52545A] tabular-nums whitespace-nowrap shrink-0">
                  {new Date(latestPromotion.promotedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            {latestPromotion ? (
              <div className="space-y-1.5">
                <p className="font-display font-bold text-[15px] text-[#111214] leading-snug">
                  {latestPromotion.patientName}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-[#35373C]">
                  <span
                    className={
                      latestPromotion.queueType === 'INPATIENT'
                        ? 'text-[#0F766E] font-semibold'
                        : 'text-[#1D4ED8] font-semibold'
                    }
                  >
                    {latestPromotion.ticketNumber}
                  </span>
                  {' · '}
                  <span
                    className={
                      latestPromotion.acuity === 'CRITICAL'
                        ? 'text-[#BE123C] font-semibold'
                        : latestPromotion.acuity === 'HIGH'
                          ? 'text-[#B45309] font-semibold'
                          : 'text-[#111214]'
                    }
                  >
                    {getAcuityLabel(latestPromotion.acuity)}
                  </span>
                  {typeof latestPromotion.aiPriorityScore === 'number'
                    ? ` · AI ${latestPromotion.aiPriorityScore}`
                    : ''}
                </p>
                <p className="text-[11px] text-[#35373C] leading-snug">
                  Assigned to <strong>{latestPromotion.seatLabel ?? 'first vacant seat'}</strong> ·{' '}
                  {latestPromotion.assignedDoctorName}
                </p>
                <p className="text-[11px] text-[#52545A] leading-snug">
                  Cleared by {latestPromotion.vacatedByName} ({latestPromotion.vacatedByTicket})
                </p>
                {promotedRecord && (
                  <button
                    type="button"
                    onClick={() => onOpenPatient(promotedRecord, 'chart')}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
                  >
                    <span>Open patient chart</span>
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#52545A] leading-relaxed">
                When a full queue clears a patient via <strong>Done · Send Home</strong>, the highest-priority
                waitlisted patient is seated automatically and shown here.
              </p>
            )}

            {topWaitlisted && (
              <div className="pt-2 mt-2 border-t border-[#E4E2DC]/80 text-[11px] space-y-0.5">
                <p className="text-[#76787E] font-mono">
                  Next for vacant seat ({summary.totalWaitlisted} waitlisted)
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setNav('queues');
                    setQueueView('WAITLIST');
                  }}
                  className="text-left font-semibold text-[#111214] hover:text-[#1D4ED8] transition-colors block truncate w-full"
                >
                  {topWaitlisted.name} ·{' '}
                  <span
                    className={
                      topWaitlisted.acuity === 'CRITICAL'
                        ? 'text-[#BE123C]'
                        : topWaitlisted.acuity === 'HIGH'
                          ? 'text-[#B45309]'
                          : 'text-[#52545A]'
                    }
                  >
                    {getAcuityLabel(topWaitlisted.acuity)}
                  </span>{' '}
                  ({topWaitlisted.ticketNumber})
                </button>
              </div>
            )}
          </section>

          {/* Direct dual-queue intake actions */}
          <div className="hidden lg:flex flex-col gap-2 pt-3 border-t border-[#ECEAE4]">
            <button
              type="button"
              onClick={() => onOpenIntake('OUTPATIENT')}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-xl hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Register Outpatient</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenIntake('INPATIENT')}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-white bg-[#0F766E] rounded-xl hover:bg-[#115E59] transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Admit Inpatient / Surgery</span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#52545A] hover:text-[#111214] transition-colors whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh Queue State</span>
            </button>
          </div>

          {/* Separate OPD / IPD department quota tracker with FULL & waitlist indicators */}
          <div className="hidden lg:block pt-3 border-t border-[#ECEAE4] space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#76787E]">
              <span>Department slots</span>
              <span>OPD / IPD</span>
            </div>
            <div className="space-y-2">
              {deptStats.map((d) => (
                <button
                  key={d.code}
                  type="button"
                  onClick={() => {
                    setNav('queues');
                    setDeptFilter(deptFilter === d.code ? 'ALL' : d.code);
                  }}
                  className={`w-full flex items-center justify-between gap-2 text-left text-xs py-1 rounded transition-colors ${
                    deptFilter === d.code ? 'text-[#111214] font-semibold' : 'text-[#52545A] hover:text-[#111214]'
                  }`}
                >
                  <span className="truncate">
                    {d.name.split('&')[0].trim()}
                    {d.totalWaitlisted > 0 && (
                      <span className="ml-1 font-mono text-[10px] text-[#B45309] font-semibold">
                        +{d.totalWaitlisted} wl
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
                    <span className={d.opdFull ? 'text-[#BE123C] font-semibold' : 'text-[#1D4ED8]'}>
                      {d.opdActive}/{d.opdQuota}
                    </span>
                    <span className="text-[#CECCC4] mx-1">/</span>
                    <span className={d.ipdFull ? 'text-[#BE123C] font-semibold' : 'text-[#0F766E]'}>
                      {d.ipdActive}/{d.ipdQuota}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 px-5 sm:px-8 py-7 space-y-6">
          {nav === 'queues' && (
            <>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display font-bold text-2xl sm:text-[28px] tracking-tight text-[#111214]">
                    Hospital Intake Queues
                    <span className="inline-block ml-1 h-2 w-2 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
                  </h1>
                  <p className="text-sm text-[#52545A] mt-1">
                    Separate outpatient consultation and inpatient surgical queues with automatic highest-priority promotion on vacant seats.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleRunOptimize}
                    disabled={aiLoading}
                    data-testid="ai-optimize-queue-btn"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{aiLoading ? 'Optimizing via Gemini...' : 'AI Optimize Queue'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111214] bg-white border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenIntake('OUTPATIENT')}
                    className="lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Outpatient</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenIntake('INPATIENT')}
                    className="lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-lg whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Inpatient</span>
                  </button>
                </div>
              </div>

              {/* Honest Gemini AI error banner */}
              {aiError && (
                <div
                  role="alert"
                  data-testid="ai-error-banner"
                  className="flex items-start justify-between gap-3 bg-[#FFF1F2] border border-[#FECDD3] rounded-xl px-4 py-3 text-xs text-[#BE123C]"
                >
                  <div>
                    <p className="font-semibold">Gemini AI Queue Management unavailable</p>
                    <p className="mt-0.5 text-[#9F1239]">{aiError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={onClearAiError}
                    aria-label="Dismiss AI error"
                    className="p-1 text-[#9F1239] hover:text-[#111214]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Gemini AI Queue Management Summary Panel */}
              {state.lastAiAnalysis && !hideAiPanel && (
                <section
                  data-testid="ai-analysis-panel"
                  className="bg-white border border-[#DBE7FE] rounded-xl px-5 py-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-display font-bold text-sm text-[#111214]">
                        <Sparkles className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                        <span>Gemini AI Queue Analysis</span>
                      </span>
                      <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-[#52545A]">
                        {state.lastAiAnalysis.model} · {state.lastAiAnalysis.rankedCount} scored ·{' '}
                        {state.lastAiAnalysis.scopeLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHideAiPanel(true)}
                      aria-label="Hide AI analysis"
                      className="p-1 text-[#76787E] hover:text-[#111214]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-[#35373C] leading-relaxed">
                    {state.lastAiAnalysis.bottleneckSummary}
                  </p>
                  {state.lastAiAnalysis.nextToSeat && (
                    <p className="text-xs text-[#111214]">
                      <span className="font-semibold text-[#1D4ED8]">Next recommended seat: </span>
                      <span className="font-mono font-semibold">
                        {state.lastAiAnalysis.nextToSeat.ticketNumber}
                      </span>{' '}
                      {state.lastAiAnalysis.nextToSeat.patientName} — {state.lastAiAnalysis.nextToSeat.reason}
                    </p>
                  )}
                  {state.lastAiAnalysis.recommendations.length > 0 && (
                    <ul className="pt-2 border-t border-[#F0EFEA] grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] text-[#52545A]">
                      {state.lastAiAnalysis.recommendations.slice(0, 3).map((rec, i) => (
                        <li key={i} className="leading-snug">
                          {i + 1}. {rec}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {/* 4-column flat KPI strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
                  <p className="text-xs text-[#76787E]">Outpatient Seated (OPD)</p>
                  <p className="font-display font-bold text-[28px] text-[#1D4ED8] tabular-nums mt-1 leading-none">
                    {summary.opdActive}
                  </p>
                  <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                    {summary.opdWaiting} waiting · {summary.opdInConsult} in consult
                  </p>
                </div>

                <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
                  <p className="text-xs text-[#76787E]">Inpatient Seated (IPD)</p>
                  <p className="font-display font-bold text-[28px] text-[#0F766E] tabular-nums mt-1 leading-none">
                    {summary.ipdActive}
                  </p>
                  <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                    {summary.ipdPreOp} pre-op · {summary.ipdInSurgery} in OR · {summary.ipdAdmittedOrPostOp} ward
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
                    {summary.opdWaitlisted} OPD · {summary.ipdWaitlisted} IPD standby
                  </p>
                </div>

                <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
                  <p className="text-xs text-[#76787E]">High &amp; Critical Acuity</p>
                  <p className="font-display font-bold text-[28px] text-[#BE123C] tabular-nums mt-1 leading-none">
                    {summary.criticalCount}
                  </p>
                  <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                    {summary.completedToday} completed today
                  </p>
                </div>
              </div>

              {/* Queue mode switcher + filters */}
              <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3">
                <div
                  className="inline-flex items-center p-1 bg-[#ECEAE4] rounded-xl self-start max-w-full overflow-x-auto shrink-0"
                  role="tablist"
                  aria-label="Queue layout view"
                >
                  {[
                    { id: 'SPLIT' as const, label: `Split View (${outpatientQueue.length + inpatientQueue.length})` },
                    { id: 'OUTPATIENT' as const, label: `Outpatient Consults (${outpatientQueue.length})` },
                    { id: 'INPATIENT' as const, label: `Inpatient & Surgery (${inpatientQueue.length})` },
                    { id: 'WAITLIST' as const, label: `Priority Waitlist (${opdWaitlist.length + ipdWaitlist.length})` },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      role="tab"
                      aria-selected={queueView === mode.id}
                      onClick={() => setQueueView(mode.id)}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        queueView === mode.id
                          ? 'bg-white text-[#111214] shadow-xs'
                          : 'text-[#52545A] hover:text-[#111214]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 sm:flex-initial sm:w-56">
                    <Search className="h-3.5 w-3.5 text-[#76787E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, ticket, surgery..."
                      aria-label="Search queues"
                      className="w-full h-9 pl-8.5 pr-3 bg-white border border-[#E4E2DC] rounded-lg text-xs text-[#111214] placeholder:text-[#76787E] focus:border-[#1D4ED8]"
                    />
                  </div>
                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    aria-label="Filter by department"
                    className="h-9 pl-3 pr-7 bg-white border border-[#E4E2DC] rounded-lg text-xs text-[#111214]"
                  >
                    <option value="ALL">All Departments</option>
                    {state.departments.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={acuityFilter}
                    onChange={(e) => setAcuityFilter(e.target.value as AcuityLevel | 'ALL')}
                    aria-label="Filter by acuity"
                    className="h-9 pl-3 pr-7 bg-white border border-[#E4E2DC] rounded-lg text-xs text-[#111214]"
                  >
                    <option value="ALL">All Acuities</option>
                    <option value="CRITICAL">Critical</option>
                    <option value="HIGH">High</option>
                    <option value="MODERATE">Moderate</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>
              </div>

              {/* Dual Queue Rendering */}
              {queueView === 'SPLIT' ? (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                  {/* Left: Outpatient Consultation Queue + Waitlist */}
                  <section className="space-y-4" aria-label="Outpatient consultation queue">
                    <div className="flex items-center justify-between gap-3 px-1">
                      <div>
                        <h2 className="font-display font-bold text-base text-[#111214]">
                          Outpatient Consultation Queue
                          <span className="ml-2 font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                            OPD · {outpatientQueue.length}
                          </span>
                          {opdWaitlist.length > 0 && (
                            <span className="ml-2 font-mono text-xs font-semibold text-[#B45309] tabular-nums">
                              +{opdWaitlist.length} waitlisted
                            </span>
                          )}
                        </h2>
                        <p className="text-xs text-[#76787E]">
                          Managed by Consulting Doctors · Click Done · Send Home to seat next priority patient
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenIntake('OUTPATIENT')}
                        className="text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                      >
                        + Add OPD
                      </button>
                    </div>
                    <QueueTable
                      queueType="OUTPATIENT"
                      compact
                      patients={outpatientQueue}
                      doctors={state.doctors}
                      departmentNames={deptNames}
                      onStatusChange={onStatusChange}
                      onQuickComplete={onQuickComplete}
                      onOpenDetail={onOpenPatient}
                      onViewDoctor={onViewDoctor}
                      onQuickAdd={(qt) => onOpenIntake(qt)}
                    />

                    {opdWaitlist.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-baseline justify-between px-1 text-xs">
                          <h3 className="font-display font-semibold text-[#92400E]">
                            OPD Priority Waitlist ({opdWaitlist.length})
                          </h3>
                          <span className="text-[11px] text-[#76787E]">
                            Highest priority takes first vacant seat
                          </span>
                        </div>
                        <QueueTable
                          queueType="OUTPATIENT"
                          compact
                          mode="waitlist"
                          patients={opdWaitlist}
                          doctors={state.doctors}
                          departmentNames={deptNames}
                          onStatusChange={onStatusChange}
                          onQuickComplete={onQuickComplete}
                          onOpenDetail={onOpenPatient}
                          onViewDoctor={onViewDoctor}
                        />
                      </div>
                    )}
                  </section>

                  {/* Right: Inpatient & Surgical Admission Queue + Waitlist */}
                  <section className="space-y-4" aria-label="Inpatient surgical admission queue">
                    <div className="flex items-center justify-between gap-3 px-1">
                      <div>
                        <h2 className="font-display font-bold text-base text-[#111214]">
                          Inpatient &amp; Surgical Queue
                          <span className="ml-2 font-mono text-xs font-semibold text-[#0F766E] tabular-nums">
                            IPD · {inpatientQueue.length}
                          </span>
                          {ipdWaitlist.length > 0 && (
                            <span className="ml-2 font-mono text-xs font-semibold text-[#B45309] tabular-nums">
                              +{ipdWaitlist.length} waitlisted
                            </span>
                          )}
                        </h2>
                        <p className="text-xs text-[#76787E]">
                          Managed by Working Doctors · Admissions, operations, surgery &amp; beds
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenIntake('INPATIENT')}
                        className="text-xs font-semibold text-[#0F766E] hover:underline whitespace-nowrap shrink-0"
                      >
                        + Admit IPD
                      </button>
                    </div>
                    <QueueTable
                      queueType="INPATIENT"
                      compact
                      patients={inpatientQueue}
                      doctors={state.doctors}
                      departmentNames={deptNames}
                      onStatusChange={onStatusChange}
                      onQuickComplete={onQuickComplete}
                      onOpenDetail={onOpenPatient}
                      onViewDoctor={onViewDoctor}
                      onQuickAdd={(qt) => onOpenIntake(qt)}
                    />

                    {ipdWaitlist.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-baseline justify-between px-1 text-xs">
                          <h3 className="font-display font-semibold text-[#92400E]">
                            IPD Surgical Priority Waitlist ({ipdWaitlist.length})
                          </h3>
                          <span className="text-[11px] text-[#76787E]">
                            Highest priority takes first vacant bed
                          </span>
                        </div>
                        <QueueTable
                          queueType="INPATIENT"
                          compact
                          mode="waitlist"
                          patients={ipdWaitlist}
                          doctors={state.doctors}
                          departmentNames={deptNames}
                          onStatusChange={onStatusChange}
                          onQuickComplete={onQuickComplete}
                          onOpenDetail={onOpenPatient}
                          onViewDoctor={onViewDoctor}
                        />
                      </div>
                    )}
                  </section>
                </div>
              ) : queueView === 'OUTPATIENT' ? (
                <section className="space-y-5" aria-label="Outpatient consultation queue">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-[#52545A]">
                      Showing <strong className="font-mono tabular-nums text-[#111214]">{outpatientQueue.length}</strong>{' '}
                      seated outpatient consultations{opdWaitlist.length > 0 ? ` and ${opdWaitlist.length} priority waitlisted` : ''}.
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenIntake('OUTPATIENT')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] whitespace-nowrap"
                    >
                      + Register Outpatient
                    </button>
                  </div>
                  <QueueTable
                    queueType="OUTPATIENT"
                    patients={outpatientQueue}
                    doctors={state.doctors}
                    departmentNames={deptNames}
                    onStatusChange={onStatusChange}
                    onQuickComplete={onQuickComplete}
                    onOpenDetail={onOpenPatient}
                    onViewDoctor={onViewDoctor}
                    onQuickAdd={(qt) => onOpenIntake(qt)}
                  />
                  {opdWaitlist.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="font-display font-bold text-sm text-[#92400E]">
                        OPD Priority Waitlist ({opdWaitlist.length}) — Ordered by Priority &amp; AI Score
                      </h3>
                      <QueueTable
                        queueType="OUTPATIENT"
                        mode="waitlist"
                        patients={opdWaitlist}
                        doctors={state.doctors}
                        departmentNames={deptNames}
                        onStatusChange={onStatusChange}
                        onQuickComplete={onQuickComplete}
                        onOpenDetail={onOpenPatient}
                        onViewDoctor={onViewDoctor}
                      />
                    </div>
                  )}
                </section>
              ) : queueView === 'INPATIENT' ? (
                <section className="space-y-5" aria-label="Inpatient surgical admission queue">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-[#52545A]">
                      Showing <strong className="font-mono tabular-nums text-[#111214]">{inpatientQueue.length}</strong>{' '}
                      seated inpatient &amp; surgical admissions{ipdWaitlist.length > 0 ? ` and ${ipdWaitlist.length} priority waitlisted` : ''}.
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenIntake('INPATIENT')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] whitespace-nowrap"
                    >
                      + Admit Inpatient / Surgery
                    </button>
                  </div>
                  <QueueTable
                    queueType="INPATIENT"
                    patients={inpatientQueue}
                    doctors={state.doctors}
                    departmentNames={deptNames}
                    onStatusChange={onStatusChange}
                    onQuickComplete={onQuickComplete}
                    onOpenDetail={onOpenPatient}
                    onViewDoctor={onViewDoctor}
                    onQuickAdd={(qt) => onOpenIntake(qt)}
                  />
                  {ipdWaitlist.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="font-display font-bold text-sm text-[#92400E]">
                        IPD Surgical Priority Waitlist ({ipdWaitlist.length}) — Ordered by Priority &amp; AI Score
                      </h3>
                      <QueueTable
                        queueType="INPATIENT"
                        mode="waitlist"
                        patients={ipdWaitlist}
                        doctors={state.doctors}
                        departmentNames={deptNames}
                        onStatusChange={onStatusChange}
                        onQuickComplete={onQuickComplete}
                        onOpenDetail={onOpenPatient}
                        onViewDoctor={onViewDoctor}
                      />
                    </div>
                  )}
                </section>
              ) : (
                <section className="space-y-6" aria-label="Full capacity priority waitlist">
                  <p className="text-xs text-[#52545A]">
                    Patients queued when a department reaches full seat/bed capacity. Ordered strictly by{' '}
                    <strong className="text-[#111214]">Acuity (Critical &gt; High &gt; Moderate &gt; Low)</strong>, then{' '}
                    <strong className="text-[#111214]">Gemini AI Priority Score</strong>, then arrival time.
                  </p>
                  <div className="space-y-2.5">
                    <h2 className="font-display font-bold text-base text-[#111214]">
                      Outpatient Priority Waitlist ({opdWaitlist.length})
                    </h2>
                    <QueueTable
                      queueType="OUTPATIENT"
                      mode="waitlist"
                      patients={opdWaitlist}
                      doctors={state.doctors}
                      departmentNames={deptNames}
                      onStatusChange={onStatusChange}
                      onQuickComplete={onQuickComplete}
                      onOpenDetail={onOpenPatient}
                      onViewDoctor={onViewDoctor}
                    />
                  </div>
                  <div className="space-y-2.5">
                    <h2 className="font-display font-bold text-base text-[#111214]">
                      Inpatient &amp; Surgical Priority Waitlist ({ipdWaitlist.length})
                    </h2>
                    <QueueTable
                      queueType="INPATIENT"
                      mode="waitlist"
                      patients={ipdWaitlist}
                      doctors={state.doctors}
                      departmentNames={deptNames}
                      onStatusChange={onStatusChange}
                      onQuickComplete={onQuickComplete}
                      onOpenDetail={onOpenPatient}
                      onViewDoctor={onViewDoctor}
                    />
                  </div>
                </section>
              )}
            </>
          )}

          {nav === 'doctors' && (
            <DoctorDirectoryView
              doctors={state.doctors}
              departments={state.departments}
              patients={state.patients}
              onViewProfile={onViewDoctor}
              onAssignPatient={(doc, qt) => onOpenIntake(qt, doc.id)}
            />
          )}

          {nav === 'directory' && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display font-bold text-2xl tracking-tight text-[#111214]">
                    Patient Registry
                    <span className="inline-block ml-1 h-2 w-2 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
                  </h1>
                  <p className="text-sm text-[#52545A] mt-1">
                    Seated, waitlisted, and completed records. Returning names reuse their existing MRN automatically.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="inline-flex p-1 bg-[#ECEAE4] rounded-lg">
                    {(['ALL', 'OUTPATIENT', 'INPATIENT'] as const).map((qt) => (
                      <button
                        key={qt}
                        type="button"
                        onClick={() => setDirQueueFilter(qt)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          dirQueueFilter === qt ? 'bg-white text-[#111214]' : 'text-[#52545A]'
                        }`}
                      >
                        {qt === 'ALL' ? 'All' : qt === 'OUTPATIENT' ? 'Outpatient' : 'Inpatient'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-[#E4E2DC] rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[780px] text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-xs font-semibold text-[#52545A]">
                      <th className="py-3 px-4">Ticket / Queue</th>
                      <th className="py-3 px-4">Patient</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Acuity</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Clinical Summary</th>
                      <th className="py-3 px-4 text-right">Chart</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEAE4]">
                    {directoryPatients.map((p) => (
                      <tr key={p.id} className="hover:bg-[#FAF9F6]">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div
                            className={`font-mono text-xs font-semibold ${
                              p.queueType === 'INPATIENT' ? 'text-[#0F766E]' : 'text-[#1D4ED8]'
                            }`}
                          >
                            {p.ticketNumber}
                          </div>
                          <div className="text-[11px] text-[#76787E]">
                            {p.queueType === 'INPATIENT' ? 'Inpatient' : 'Outpatient'}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-[#111214]">
                            {p.name}
                            {p.returningPatient && (
                              <span className="ml-1.5 font-normal text-[11px] text-[#1D4ED8]">
                                · Returning #{p.visitNumber ?? 2}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-[#76787E]">{p.mrn} · {p.age}y {p.gender}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#35373C] whitespace-nowrap">
                          {deptNames[p.departmentCode] ?? p.departmentCode}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#52545A] whitespace-nowrap">
                          {getAcuityLabel(p.acuity)}
                          {typeof p.aiPriorityScore === 'number' ? ` · AI ${p.aiPriorityScore}` : ''}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#52545A] whitespace-nowrap">
                          {getStatusLabel(p.status)}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#35373C] max-w-[280px] truncate">
                          {p.queueType === 'INPATIENT' && p.inpatientDetails
                            ? p.inpatientDetails.plannedProcedure
                            : p.chiefPresentation}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenPatient(p, 'chart')}
                            className="text-xs font-medium text-[#1D4ED8] hover:underline"
                          >
                            Open
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {nav === 'capacities' && (
            <section className="space-y-5">
              <div>
                <h1 className="font-display font-bold text-2xl tracking-tight text-[#111214]">
                  Live Queue Capacities
                  <span className="inline-block ml-1 h-2 w-2 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
                </h1>
                <p className="text-sm text-[#52545A] mt-1">
                  Independent utilization limits and priority waitlist counts per department.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {deptStats.map((d) => (
                  <div
                    key={d.code}
                    className={`bg-white border rounded-xl p-5 space-y-4 ${
                      d.opdFull || d.ipdFull ? 'border-[#FDA4AF]' : 'border-[#E4E2DC]'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="font-display font-bold text-base text-[#111214]">{d.name}</h2>
                        <span className="font-mono text-xs text-[#76787E]">{d.code}</span>
                      </div>
                      <p className="text-xs text-[#76787E] mt-0.5">{d.floor}</p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#1D4ED8] font-medium">
                          Outpatient Consults (OPD)
                          {d.opdFull && <span className="ml-1.5 font-mono text-[#BE123C] font-semibold">FULL</span>}
                        </span>
                        <span className="font-mono tabular-nums text-[#111214]">
                          {d.opdActive}/{d.opdQuota} ({d.opdPct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-[#F0EFEA] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${d.opdFull ? 'bg-[#BE123C]' : 'bg-[#1D4ED8]'}`}
                          style={{ width: `${Math.min(100, d.opdPct)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-[#76787E] font-mono tabular-nums">
                        {d.opdWaiting} waiting · {d.opdInConsult} in consult
                        {d.opdWaitlisted > 0 ? ` · ${d.opdWaitlisted} waitlisted` : ''}
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#F0EFEA]">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#0F766E] font-medium">
                          Inpatient &amp; Surgical (IPD)
                          {d.ipdFull && <span className="ml-1.5 font-mono text-[#BE123C] font-semibold">FULL</span>}
                        </span>
                        <span className="font-mono tabular-nums text-[#111214]">
                          {d.ipdActive}/{d.ipdQuota} ({d.ipdPct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-[#F0EFEA] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${d.ipdFull ? 'bg-[#BE123C]' : 'bg-[#0F766E]'}`}
                          style={{ width: `${Math.min(100, d.ipdPct)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-[#76787E] font-mono tabular-nums">
                        {d.ipdWaiting} waiting · {d.ipdInProgress} pre-op / OR / admitted
                        {d.ipdWaitlisted > 0 ? ` · ${d.ipdWaitlisted} waitlisted` : ''}
                      </p>
                    </div>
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
