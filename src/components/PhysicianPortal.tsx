import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  LogOut,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { DoctorAvatar } from './DoctorAvatar';
import { DoctorDirectoryView } from './DoctorDirectoryView';
import {
  computeDepartmentStats,
  CONSULTATION_TYPE_OPTIONS,
  filterQueuePatients,
  formatWaitDuration,
  getAcuityLabel,
  getAdmissionCategoryLabel,
  getDoctorRoleLabel,
  getStatusLabel,
  getVisitTypeLabel,
  sortDoctorExperience,
} from '../utils/queueLogic';
import type { PublicHospitalState } from '../utils/api';
import type {
  AuthSession,
  DoctorProfile,
  OutpatientVisitType,
  PatientRecord,
  PatientStatus,
  QueueType,
} from '../types/medflow';
import type { PatientModalTab } from './PatientDetailModal';

type PhysicianTab = 'OUTPATIENT' | 'INPATIENT' | 'WAITLIST' | 'COMPLETED' | 'COLLEAGUES';

interface PhysicianPortalProps {
  session: AuthSession;
  state: PublicHospitalState;
  aiLoading: boolean;
  aiError: string | null;
  onClearAiError: () => void;
  onAiOptimizeQueue: (scope?: { departmentCode?: string; queueType?: QueueType | 'ALL' }) => Promise<void>;
  onRefresh: () => void;
  onSignOut: () => void;
  onStatusChange: (patient: PatientRecord, nextStatus: PatientStatus) => void;
  onQuickComplete: (patient: PatientRecord) => void;
  onOpenPatient: (patient: PatientRecord, tab?: PatientModalTab) => void;
  onViewDoctor: (doctor: DoctorProfile) => void;
}

export function PhysicianPortal({
  session,
  state,
  aiLoading,
  aiError,
  onClearAiError,
  onAiOptimizeQueue,
  onRefresh,
  onSignOut,
  onStatusChange,
  onQuickComplete,
  onOpenPatient,
  onViewDoctor,
}: PhysicianPortalProps) {
  const doctor =
    state.doctors.find((d) => d.id === session.doctorId) ?? state.doctors[0];
  const activeRoleType = session.doctorRoleType ?? doctor?.roleType ?? 'CONSULTING';
  const activeDeptCode = session.departmentCode ?? doctor?.departmentCode ?? state.departments[0]?.code ?? 'CARD';

  const [tab, setTab] = useState<PhysicianTab>(() =>
    activeRoleType === 'WORKING' ? 'INPATIENT' : 'OUTPATIENT',
  );
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'DEPT' | 'MINE'>('DEPT');
  const [visitTypeFilter, setVisitTypeFilter] = useState<OutpatientVisitType | 'ALL'>('ALL');

  const dept = state.departments.find((d) => d.code === activeDeptCode);
  const deptNames = useMemo(
    () => Object.fromEntries(state.departments.map((d) => [d.code, d.name])),
    [state.departments],
  );

  const deptStat = useMemo(
    () =>
      computeDepartmentStats(state.departments, state.patients).find(
        (d) => d.code === activeDeptCode,
      ) ?? null,
    [state.departments, state.patients, activeDeptCode],
  );

  const outpatientList = useMemo(() => {
    const base = filterQueuePatients(state.patients, {
      queueType: 'OUTPATIENT',
      departmentCode: scope === 'DEPT' ? activeDeptCode : 'ALL',
      doctorId: scope === 'MINE' ? doctor?.id : 'ALL',
      search,
    });
    if (visitTypeFilter === 'ALL') return base;
    return base.filter((p) => p.outpatientDetails?.visitType === visitTypeFilter);
  }, [state.patients, scope, activeDeptCode, doctor, search, visitTypeFilter]);

  const inpatientList = useMemo(
    () =>
      filterQueuePatients(state.patients, {
        queueType: 'INPATIENT',
        departmentCode: scope === 'DEPT' ? activeDeptCode : 'ALL',
        doctorId: scope === 'MINE' ? doctor?.id : 'ALL',
        search,
      }),
    [state.patients, scope, activeDeptCode, doctor, search],
  );

  const deptWaitlist = useMemo(
    () =>
      filterQueuePatients(state.patients, {
        departmentCode: activeDeptCode,
        search,
        onlyWaitlisted: true,
      }),
    [state.patients, activeDeptCode, search],
  );

  const completedList = useMemo(
    () =>
      filterQueuePatients(state.patients, {
        departmentCode: scope === 'DEPT' ? activeDeptCode : 'ALL',
        doctorId: scope === 'MINE' ? doctor?.id : 'ALL',
        search,
        onlyCompleted: true,
      }),
    [state.patients, scope, activeDeptCode, doctor, search],
  );

  if (!doctor) return null;

  const isWorking = activeRoleType === 'WORKING';
  const activeConsults = outpatientList.filter((p) => p.status === 'IN_CONSULT').length;
  const activeSurgical = inpatientList.filter((p) => p.status !== 'WAITING').length;
  const recentHistory = sortDoctorExperience(doctor.experienceHistory).slice(0, 2);

  const latestPromotion =
    state.recentPromotions?.find((ev) => ev.departmentCode === activeDeptCode) ??
    state.recentPromotions?.[0] ??
    null;
  const promotedRecord = latestPromotion
    ? state.patients.find((p) => p.id === latestPromotion.patientId) ?? null
    : null;

  const activeList =
    tab === 'OUTPATIENT'
      ? outpatientList
      : tab === 'INPATIENT'
        ? inpatientList
        : tab === 'WAITLIST'
          ? deptWaitlist
          : completedList;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F4] text-[#111214]">
      {/* Strict 3-zone top bar */}
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E4E2DC] px-6 flex items-center justify-between gap-8">
        <BrandMark size="sm" />
        <p className="hidden md:block text-xs font-mono text-[#52545A] truncate">
          {session.hospitalName} · {dept?.name ?? activeDeptCode} · {getDoctorRoleLabel(activeRoleType)}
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
        {/* Left-Side Live Dashboard Panel */}
        <aside
          className="w-full lg:w-[276px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E4E2DC] p-4 flex flex-col gap-5"
          aria-label="Physician live priority sidebar"
        >
          <div className="space-y-1">
            <p
              className={`font-mono text-[11px] font-semibold ${
                isWorking ? 'text-[#0F766E]' : 'text-[#1D4ED8]'
              }`}
            >
              {isWorking ? 'WORKING DOCTOR · IPD' : 'CONSULTING DOCTOR · OPD'}
            </p>
            <p className="font-display font-bold text-sm text-[#111214] truncate">{doctor.name}</p>
            <p className="text-xs text-[#52545A] truncate">{dept?.name ?? activeDeptCode}</p>
          </div>

          {/* Left-side Vacant Seat · Auto-Promoted Patient Display */}
          <section
            aria-live="polite"
            data-testid="physician-left-promotion-panel"
            className={`rounded-xl border p-3.5 space-y-2 ${
              latestPromotion
                ? 'bg-[#EFF4FF] border-[#93C5FD]'
                : 'bg-[#FAF9F6] border-[#E4E2DC]'
            }`}
          >
            <p
              className={`font-mono text-[11px] ${
                latestPromotion ? 'text-[#1D4ED8] font-semibold' : 'text-[#76787E]'
              }`}
            >
              {latestPromotion ? 'Vacant Seat · Now Seated' : 'Priority Seat Watch'}
            </p>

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
                  <span className="text-[#BE123C] font-semibold">
                    {getAcuityLabel(latestPromotion.acuity)}
                  </span>
                </p>
                <p className="text-[11px] text-[#35373C] leading-snug">
                  Seated at <strong>{latestPromotion.seatLabel ?? 'first vacant seat'}</strong>
                </p>
                <p className="text-[11px] text-[#52545A] leading-snug">
                  Replaced {latestPromotion.vacatedByName}
                </p>
                {promotedRecord && (
                  <button
                    type="button"
                    onClick={() => onOpenPatient(promotedRecord, 'chart')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
                  >
                    <span>Open chart</span>
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#52545A] leading-relaxed">
                Mark a patient <strong>Done · Send Home</strong> when full to automatically seat and display the next highest-priority patient here.
              </p>
            )}
          </section>

          {/* Department live capacity & waitlist preview */}
          {deptStat && (
            <div className="pt-3 border-t border-[#ECEAE4] space-y-3 text-xs">
              <p className="font-mono text-[11px] text-[#76787E]">{deptStat.code} Seat Capacity</p>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#1D4ED8] font-medium">OPD Consults</span>
                  <span className={`font-mono tabular-nums ${deptStat.opdFull ? 'text-[#BE123C] font-semibold' : 'text-[#111214]'}`}>
                    {deptStat.opdActive}/{deptStat.opdQuota}
                    {deptStat.opdFull ? ' FULL' : ''}
                  </span>
                </div>
                {deptStat.opdWaitlisted > 0 && (
                  <p className="font-mono text-[11px] text-[#B45309] tabular-nums">
                    +{deptStat.opdWaitlisted} waitlisted
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#0F766E] font-medium">IPD Surgery / Beds</span>
                  <span className={`font-mono tabular-nums ${deptStat.ipdFull ? 'text-[#BE123C] font-semibold' : 'text-[#111214]'}`}>
                    {deptStat.ipdActive}/{deptStat.ipdQuota}
                    {deptStat.ipdFull ? ' FULL' : ''}
                  </span>
                </div>
                {deptStat.ipdWaitlisted > 0 && (
                  <p className="font-mono text-[11px] text-[#B45309] tabular-nums">
                    +{deptStat.ipdWaitlisted} waitlisted
                  </p>
                )}
              </div>
            </div>
          )}

          {deptWaitlist.length > 0 && (
            <div className="hidden lg:block pt-3 border-t border-[#ECEAE4] space-y-2">
              <p className="font-mono text-[11px] text-[#92400E] font-semibold">
                {activeDeptCode} Standby ({deptWaitlist.length})
              </p>
              <ul className="space-y-2">
                {deptWaitlist.slice(0, 4).map((w, idx) => (
                  <li key={w.id} className="text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenPatient(w, 'chart')}
                      className="text-left w-full hover:text-[#1D4ED8] transition-colors"
                    >
                      <p className="font-medium text-[#111214] truncate">
                        #{idx + 1} {w.name}
                      </p>
                      <p className="font-mono text-[11px] text-[#76787E] tabular-nums">
                        {w.ticketNumber} · {getAcuityLabel(w.acuity)}
                        {typeof w.aiPriorityScore === 'number' ? ` · AI ${w.aiPriorityScore}` : ''}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        <main className="flex-1 min-w-0 px-5 sm:px-8 py-7 space-y-6">
          {/* Physician Identity & Credential Summary Card */}
          <section className="bg-white border border-[#E4E2DC] rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
              <DoctorAvatar
                name={doctor.name}
                avatarUrl={doctor.avatarUrl}
                crop={doctor.avatarCrop}
                size="lg"
              />
              <div className="min-w-0">
                <p
                  className={`font-mono text-xs ${
                    isWorking ? 'text-[#0F766E]' : 'text-[#1D4ED8]'
                  }`}
                >
                  {getDoctorRoleLabel(activeRoleType)} · {dept?.name ?? activeDeptCode} · {doctor.yearsExperience} yrs practice
                </p>
                <h1 className="font-display font-bold text-2xl text-[#111214] tracking-tight mt-0.5">
                  {doctor.name}
                  <span className="ml-2 font-normal text-base text-[#52545A]">{doctor.credentials}</span>
                </h1>
                <p className="text-sm text-[#52545A] mt-0.5">
                  {doctor.title}
                  {recentHistory[1]
                    ? ` · Formerly ${recentHistory[1].role}, ${recentHistory[1].institution}`
                    : ''}
                </p>
                <p className="text-xs text-[#76787E] mt-1">
                  {doctor.qualifications
                    .slice(0, 2)
                    .map((q) => `${q.degree}, ${q.institution} (${q.year})`)
                    .join(' · ')}
                  {doctor.qualifications.length > 2
                    ? ` · +${doctor.qualifications.length - 2} more`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onAiOptimizeQueue({
                    departmentCode: activeDeptCode,
                    queueType: isWorking ? 'INPATIENT' : 'OUTPATIENT',
                  })
                }
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{aiLoading ? 'Scoring...' : 'AI Optimize Queue'}</span>
              </button>
              <button
                type="button"
                onClick={() => onViewDoctor(doctor)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#111214] bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap"
              >
                <span>Full History</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#52545A] bg-white border border-[#E4E2DC] rounded-lg hover:text-[#111214] transition-colors whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>
          </section>

          {aiError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 bg-[#FFF1F2] border border-[#FECDD3] rounded-xl px-4 py-3 text-xs text-[#BE123C]"
            >
              <span>{aiError}</span>
              <button type="button" onClick={onClearAiError} aria-label="Dismiss error">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Separate OPD vs IPD KPI strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
              <p className="text-xs text-[#76787E]">Outpatient Consults (OPD)</p>
              <p className="font-display font-bold text-[28px] text-[#1D4ED8] tabular-nums mt-1 leading-none">
                {outpatientList.length}
              </p>
              <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                {outpatientList.length - activeConsults} waiting · {activeConsults} active
              </p>
            </div>

            <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
              <p className="text-xs text-[#76787E]">Inpatient &amp; Surgical (IPD)</p>
              <p className="font-display font-bold text-[28px] text-[#0F766E] tabular-nums mt-1 leading-none">
                {inpatientList.length}
              </p>
              <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                {inpatientList.length - activeSurgical} awaiting prep · {activeSurgical} in workflow
              </p>
            </div>

            <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
              <p className="text-xs text-[#76787E]">Dept Priority Waitlist</p>
              <p
                className={`font-display font-bold text-[28px] tabular-nums mt-1 leading-none ${
                  deptWaitlist.length > 0 ? 'text-[#B45309]' : 'text-[#111214]'
                }`}
              >
                {deptWaitlist.length}
              </p>
              <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                Auto-seats on next discharge
              </p>
            </div>

            <div className="bg-white border border-[#E4E2DC] rounded-xl px-5 py-4">
              <p className="text-xs text-[#76787E]">Completed Today</p>
              <p className="font-display font-bold text-[28px] text-[#15803D] tabular-nums mt-1 leading-none">
                {completedList.length}
              </p>
              <p className="font-mono text-[11px] text-[#76787E] tabular-nums mt-2">
                Finalized consults &amp; discharges
              </p>
            </div>
          </section>

          {/* Queue tabs + search + scope + consultation type filter */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-[#ECEAE4] rounded-xl overflow-x-auto max-w-full" role="tablist">
              {[
                { id: 'OUTPATIENT' as const, label: `Outpatient Consults (${outpatientList.length})` },
                { id: 'INPATIENT' as const, label: `Inpatient & Surgery (${inpatientList.length})` },
                { id: 'WAITLIST' as const, label: `Waitlist (${deptWaitlist.length})` },
                { id: 'COMPLETED' as const, label: `Completed (${completedList.length})` },
                { id: 'COLLEAGUES' as const, label: `Physicians (${state.doctors.length})` },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    tab === item.id ? 'bg-white text-[#111214]' : 'text-[#52545A] hover:text-[#111214]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {tab !== 'COLLEAGUES' && (
              <div className="flex flex-wrap items-center gap-2">
                {tab === 'OUTPATIENT' && (
                  <select
                    value={visitTypeFilter}
                    onChange={(e) => setVisitTypeFilter(e.target.value as OutpatientVisitType | 'ALL')}
                    aria-label="Filter consultation type"
                    className="h-9 px-3 bg-white border border-[#E4E2DC] rounded-lg text-xs text-[#111214]"
                  >
                    <option value="ALL">All Consultation Types</option>
                    {CONSULTATION_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
                {tab !== 'WAITLIST' && (
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as 'DEPT' | 'MINE')}
                    aria-label="Queue scope"
                    className="h-9 px-3 bg-white border border-[#E4E2DC] rounded-lg text-xs text-[#111214]"
                  >
                    <option value="DEPT">All {activeDeptCode} Queue</option>
                    <option value="MINE">Assigned to Me</option>
                  </select>
                )}
                <div className="relative w-48">
                  <Search className="h-3.5 w-3.5 text-[#76787E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search patient..."
                    aria-label="Search patients"
                    className="w-full h-9 pl-8.5 pr-3 bg-white border border-[#E4E2DC] rounded-lg text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Queue list or colleague directory */}
          {tab === 'COLLEAGUES' ? (
            <DoctorDirectoryView
              doctors={state.doctors}
              departments={state.departments}
              patients={state.patients}
              title="Hospital Physician Directory"
              subtitle="Consulting and Working doctors across every department, with verified prior experience and qualifications."
              onViewProfile={onViewDoctor}
            />
          ) : activeList.length === 0 ? (
            <div className="bg-white border border-[#E4E2DC] rounded-2xl px-6 py-14 text-center">
              <p className="font-display font-semibold text-base text-[#111214]">
                {tab === 'OUTPATIENT'
                  ? 'No seated outpatient consultations'
                  : tab === 'INPATIENT'
                    ? 'No seated inpatient or surgical admissions'
                    : tab === 'WAITLIST'
                      ? 'No patients currently waitlisted'
                      : 'No completed visits yet today'}
              </p>
              <p className="text-sm text-[#76787E] mt-1">
                {tab === 'WAITLIST'
                  ? 'Overflow cases appear here ordered by clinical priority when seats are full.'
                  : 'New referrals and admissions appear here automatically.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5" data-testid={`physician-list-${tab.toLowerCase()}`}>
              {activeList.map((p, idx) => {
                const isIpd = p.queueType === 'INPATIENT';
                const isCritical = p.acuity === 'CRITICAL';
                const isWaitlisted = p.status === 'WAITLISTED';
                const isPromoted = Boolean(p.promotedFromWaitlistAt && p.status !== 'COMPLETED');
                return (
                  <article
                    key={p.id}
                    className={`bg-white border rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      isPromoted
                        ? 'border-[#93C5FD] bg-[#EFF4FF]/40'
                        : isWaitlisted
                          ? 'border-[#FDE68A] bg-[#FFFDF7]'
                          : isCritical
                            ? 'border-[#FDA4AF]'
                            : 'border-[#E4E2DC]'
                    }`}
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                        {isWaitlisted && (
                          <>
                            <span className="font-mono font-semibold text-[#B45309] tabular-nums">
                              #{idx + 1} Next
                            </span>
                            <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                          </>
                        )}
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            isIpd ? 'text-[#0F766E]' : 'text-[#1D4ED8]'
                          }`}
                        >
                          {p.ticketNumber}
                        </span>
                        <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                        <span className="text-[#52545A] font-medium">
                          {isIpd ? 'Inpatient / Surgical' : 'Outpatient Consult'}
                        </span>
                        <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                        <span
                          className={
                            p.acuity === 'CRITICAL'
                              ? 'text-[#BE123C] font-semibold'
                              : p.acuity === 'HIGH'
                                ? 'text-[#B45309] font-semibold'
                                : 'text-[#52545A]'
                          }
                        >
                          {getAcuityLabel(p.acuity)} acuity
                        </span>
                        {typeof p.aiPriorityScore === 'number' && (
                          <>
                            <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                            <span className="font-mono font-medium text-[#111214] tabular-nums">
                              AI {p.aiPriorityScore}/100
                            </span>
                          </>
                        )}
                        <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                        <span className="font-semibold text-[#111214]">{getStatusLabel(p.status)}</span>
                        {isPromoted && (
                          <>
                            <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                            <span className="text-[#1D4ED8] font-semibold">Just promoted</span>
                          </>
                        )}
                        <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                        <span className="font-mono text-[#76787E] tabular-nums">
                          {formatWaitDuration(p.createdAt)}
                        </span>
                      </div>

                      <h2 className="font-display font-bold text-lg text-[#111214]">
                        {p.name}
                        {p.returningPatient && (
                          <span className="ml-2 font-sans font-medium text-xs text-[#1D4ED8]">
                            · Returning #{p.visitNumber ?? 2}
                          </span>
                        )}
                        <span className="ml-2 font-mono font-normal text-xs text-[#76787E] tabular-nums">
                          {p.mrn} · {p.age} yrs {p.gender} · {deptNames[p.departmentCode] ?? p.departmentCode}
                          {p.seatLabel && !isWaitlisted ? ` · ${p.seatLabel}` : ''}
                        </span>
                      </h2>

                      {isIpd && p.inpatientDetails ? (
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-[#111214]">
                            Planned procedure: {p.inpatientDetails.plannedProcedure}
                          </p>
                          <p className="text-xs text-[#52545A]">
                            {getAdmissionCategoryLabel(p.inpatientDetails.category)} · {p.inpatientDetails.wardPreference}
                            {p.inpatientDetails.bedNumber ? ` (${p.inpatientDetails.bedNumber})` : ''}
                            {p.inpatientDetails.orSuite ? ` · ${p.inpatientDetails.orSuite}` : ''}
                            {p.inpatientDetails.scheduledSlot ? ` · ${p.inpatientDetails.scheduledSlot}` : ''}
                          </p>
                        </div>
                      ) : (
                        <p className="text-sm text-[#35373C]">
                          <span className="text-[#76787E]">Presentation: </span>
                          {p.chiefPresentation}
                        </p>
                      )}

                      <p className="font-mono text-xs text-[#76787E] tabular-nums">
                        BP {p.vitals.bp} mmHg · HR {p.vitals.hr} bpm · SpO2 {p.vitals.spo2}% · Temp {p.vitals.tempC}°C
                        {!isIpd && p.outpatientDetails
                          ? ` · ${getVisitTypeLabel(p.outpatientDetails.visitType)}`
                          : ''}
                        {isIpd && p.inpatientDetails
                          ? ` · ${p.inpatientDetails.preOpCleared ? 'Pre-op cleared' : 'Pre-op pending'}`
                          : ''}
                      </p>
                      {p.diagnosis && (
                        <p className="text-xs text-[#15803D]">
                          Outcome: {p.diagnosis}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenPatient(p, 'chart')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111214] bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap"
                      >
                        <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Chart</span>
                      </button>

                      {p.status !== 'COMPLETED' && !isWaitlisted && !isIpd && (
                        <button
                          type="button"
                          onClick={() => onOpenPatient(p, 'convert')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] rounded-lg hover:bg-[#CCFBF1]/70 transition-colors whitespace-nowrap"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Admit Inpatient</span>
                        </button>
                      )}

                      {isWaitlisted && (
                        <button
                          type="button"
                          onClick={() => onStatusChange(p, 'WAITING')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#92400E] bg-[#FEF3C7] rounded-lg hover:bg-[#FDE68A] whitespace-nowrap"
                        >
                          <span>Seat Now</span>
                        </button>
                      )}

                      {p.status !== 'COMPLETED' && !isWaitlisted && (
                        <>
                          {!isIpd && p.status === 'WAITING' && (
                            <button
                              type="button"
                              onClick={() => onStatusChange(p, 'IN_CONSULT')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] whitespace-nowrap"
                            >
                              <Play className="h-3 w-3" aria-hidden="true" />
                              <span>Start Consult</span>
                            </button>
                          )}
                          {isIpd && p.status === 'WAITING' && (
                            <button
                              type="button"
                              onClick={() => onStatusChange(p, 'PRE_OP')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] whitespace-nowrap"
                            >
                              <Play className="h-3 w-3" aria-hidden="true" />
                              <span>Start Pre-Op</span>
                            </button>
                          )}
                          {isIpd && p.status === 'PRE_OP' && (
                            <button
                              type="button"
                              onClick={() => onStatusChange(p, 'IN_SURGERY')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] whitespace-nowrap"
                            >
                              <Play className="h-3 w-3" aria-hidden="true" />
                              <span>Begin Operation</span>
                            </button>
                          )}
                          {isIpd && p.status === 'IN_SURGERY' && (
                            <button
                              type="button"
                              onClick={() => onStatusChange(p, 'POST_OP')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] whitespace-nowrap"
                            >
                              <span>Move to Recovery</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onQuickComplete(p)}
                            data-testid={`physician-done-btn-${p.ticketNumber}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Done · Send Home</span>
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
