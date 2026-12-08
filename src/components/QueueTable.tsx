import { ArrowRightLeft, ArrowUpCircle, CheckCircle2, ClipboardList, Play, Plus } from 'lucide-react';
import {
  formatWaitDuration,
  getAcuityLabel,
  getAdmissionCategoryLabel,
  getStatusLabel,
  getVisitTypeLabel,
} from '../utils/queueLogic';
import type { AcuityLevel, DoctorProfile, PatientRecord, PatientStatus, QueueType } from '../types/medflow';

interface QueueTableProps {
  queueType: QueueType;
  patients: PatientRecord[];
  doctors: DoctorProfile[];
  departmentNames: Record<string, string>;
  compact?: boolean;
  mode?: 'seated' | 'waitlist';
  onStatusChange: (patient: PatientRecord, nextStatus: PatientStatus) => void;
  onQuickComplete: (patient: PatientRecord) => void;
  onOpenDetail: (patient: PatientRecord, initialTab?: 'chart' | 'triage' | 'transfer' | 'convert' | 'finalize') => void;
  onViewDoctor: (doctor: DoctorProfile) => void;
  onQuickAdd?: (queueType: QueueType) => void;
}

function acuityTextClass(acuity: AcuityLevel): string {
  switch (acuity) {
    case 'CRITICAL':
      return 'text-[#BE123C] font-semibold';
    case 'HIGH':
      return 'text-[#B45309] font-semibold';
    case 'MODERATE':
      return 'text-[#1D4ED8] font-medium';
    case 'LOW':
      return 'text-[#52545A] font-normal';
  }
}

function statusTextClass(status: PatientStatus): string {
  switch (status) {
    case 'WAITLISTED':
      return 'text-[#B45309] font-semibold';
    case 'IN_SURGERY':
      return 'text-[#BE123C] font-semibold';
    case 'IN_CONSULT':
      return 'text-[#1D4ED8] font-semibold';
    case 'PRE_OP':
      return 'text-[#0F766E] font-semibold';
    case 'ADMITTED':
    case 'POST_OP':
      return 'text-[#0F766E] font-medium';
    case 'COMPLETED':
      return 'text-[#15803D] font-medium';
    case 'WAITING':
      return 'text-[#52545A] font-medium';
  }
}

function getNextStageAction(
  patient: PatientRecord,
): { label: string; nextStatus: PatientStatus; tone: 'dark' | 'teal' } | null {
  if (patient.status === 'COMPLETED' || patient.status === 'WAITLISTED') return null;

  if (patient.queueType === 'OUTPATIENT') {
    if (patient.status === 'WAITING') {
      return { label: 'Call In', nextStatus: 'IN_CONSULT', tone: 'dark' };
    }
    return null;
  }

  switch (patient.status) {
    case 'WAITING':
      return { label: 'Start Pre-Op', nextStatus: 'PRE_OP', tone: 'teal' };
    case 'PRE_OP':
      return { label: 'Move to OR', nextStatus: 'IN_SURGERY', tone: 'dark' };
    case 'IN_SURGERY':
      return { label: 'To Recovery', nextStatus: 'POST_OP', tone: 'teal' };
    default:
      return null;
  }
}

export function QueueTable({
  queueType,
  patients,
  doctors,
  departmentNames,
  compact = false,
  mode = 'seated',
  onStatusChange,
  onQuickComplete,
  onOpenDetail,
  onViewDoctor,
  onQuickAdd,
}: QueueTableProps) {
  const isInpatient = queueType === 'INPATIENT';
  const isWaitlist = mode === 'waitlist';
  const doctorMap = new Map(doctors.map((d) => [d.id, d]));

  if (patients.length === 0) {
    return (
      <div className="bg-white border border-[#E4E2DC] rounded-xl px-6 py-10 text-center">
        <p className="font-display font-semibold text-base text-[#111214]">
          {isWaitlist
            ? `No waitlisted ${isInpatient ? 'inpatient admissions' : 'outpatient consultations'}`
            : `No ${isInpatient ? 'inpatient or surgical admissions' : 'outpatient consultations'} match these filters`}
        </p>
        <p className="text-sm text-[#76787E] mt-1 max-w-md mx-auto">
          {isWaitlist
            ? 'Overflow patients appear here ordered by clinical priority when a department reaches full capacity.'
            : isInpatient
              ? 'Patients needing admission for surgery, operations, or overnight monitoring appear in this dedicated queue.'
              : 'Walk-in, specialist, follow-up, and diagnostic consultation visits appear in this dedicated queue.'}
        </p>
        {onQuickAdd && !isWaitlist && (
          <button
            type="button"
            onClick={() => onQuickAdd(queueType)}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isInpatient ? 'Admit Inpatient / Surgery' : 'Register Outpatient Consult'}</span>
          </button>
        )}
      </div>
    );
  }

  // Compact card-rows (Split View or embedded Priority Waitlist block)
  if (compact) {
    return (
      <div
        className={`bg-white border rounded-xl divide-y divide-[#ECEAE4] overflow-hidden ${
          isWaitlist ? 'border-[#FDE68A]' : 'border-[#E4E2DC]'
        }`}
        data-testid={`${isWaitlist ? 'waitlist' : 'queue-list'}-${queueType.toLowerCase()}`}
      >
        {patients.map((p, index) => {
          const doc = doctorMap.get(p.assignedDoctorId);
          const nextStage = getNextStageAction(p);
          const deptName = departmentNames[p.departmentCode] ?? p.departmentCode;
          const isPromoted = Boolean(p.promotedFromWaitlistAt && p.status !== 'COMPLETED');
          const seatText =
            p.seatLabel ||
            (isInpatient ? p.inpatientDetails?.bedNumber : p.outpatientDetails?.examRoom);

          return (
            <article
              key={p.id}
              className={`px-5 py-4 transition-colors ${
                isPromoted
                  ? 'bg-[#EFF4FF]/60 hover:bg-[#EFF4FF]'
                  : isWaitlist
                    ? 'bg-[#FFFDF7] hover:bg-[#FFFBEB]'
                    : 'hover:bg-[#FAF9F6]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    {isWaitlist && (
                      <>
                        <span className="font-mono font-semibold text-[#B45309] tabular-nums whitespace-nowrap">
                          #{index + 1} {index === 0 ? 'Next for seat' : 'Standby'}
                        </span>
                        <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                      </>
                    )}
                    <span
                      className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                        isInpatient ? 'text-[#0F766E]' : 'text-[#1D4ED8]'
                      }`}
                    >
                      {p.ticketNumber}
                    </span>
                    <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                    <span className={`${acuityTextClass(p.acuity)} whitespace-nowrap`}>
                      {getAcuityLabel(p.acuity)}
                    </span>
                    {typeof p.aiPriorityScore === 'number' && (
                      <>
                        <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                        <span className="font-mono text-[#111214] font-medium tabular-nums whitespace-nowrap">
                          AI {p.aiPriorityScore}
                        </span>
                      </>
                    )}
                    <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                    <span className={`${statusTextClass(p.status)} whitespace-nowrap`}>
                      {getStatusLabel(p.status)}
                    </span>
                    {isPromoted && (
                      <>
                        <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                        <span className="text-[#1D4ED8] font-semibold whitespace-nowrap">
                          Just promoted
                        </span>
                      </>
                    )}
                    {p.returningPatient && (
                      <>
                        <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                        <span className="text-[#52545A] font-medium whitespace-nowrap">
                          Returning{p.visitNumber ? ` #${p.visitNumber}` : ''}
                        </span>
                      </>
                    )}
                    <span className="text-[#CECCC4]" aria-hidden="true">·</span>
                    <span className="font-mono text-[#76787E] tabular-nums whitespace-nowrap">
                      {formatWaitDuration(p.createdAt)}
                    </span>
                  </div>

                  <h3 className="font-display font-semibold text-[15px] text-[#111214] mt-1 leading-snug">
                    {p.name}
                    <span className="ml-2 font-mono font-normal text-xs text-[#76787E] tabular-nums">
                      {p.mrn} · {p.age}y {p.gender}
                      {seatText && !isWaitlist ? ` · ${seatText}` : ''}
                    </span>
                  </h3>
                </div>
              </div>

              {isInpatient && p.inpatientDetails ? (
                <div className="mt-2 space-y-1">
                  <p className="text-[13px] font-medium text-[#111214] leading-snug">
                    {p.inpatientDetails.plannedProcedure}
                  </p>
                  <p className="text-xs text-[#52545A]">
                    {getAdmissionCategoryLabel(p.inpatientDetails.category)}
                    <span className="mx-1.5 text-[#CECCC4]" aria-hidden="true">·</span>
                    {p.inpatientDetails.wardPreference}
                    {p.inpatientDetails.bedNumber ? ` (${p.inpatientDetails.bedNumber})` : ''}
                    {p.inpatientDetails.orSuite ? ` · ${p.inpatientDetails.orSuite}` : ''}
                    <span className="mx-1.5 text-[#CECCC4]" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Est. {p.inpatientDetails.estimatedStayDays}d stay
                    </span>
                  </p>
                  <p className="text-xs text-[#76787E] font-mono tabular-nums">
                    {p.inpatientDetails.preOpCleared ? 'Pre-op cleared' : 'Pre-op pending'}
                    {' · '}
                    BP {p.vitals.bp} · HR {p.vitals.hr} · SpO2 {p.vitals.spo2}%
                  </p>
                </div>
              ) : (
                <div className="mt-2 space-y-1">
                  <p className="text-[13px] text-[#35373C] leading-snug line-clamp-2">
                    {p.chiefPresentation}
                  </p>
                  <p className="text-xs text-[#76787E] font-mono tabular-nums">
                    {p.outpatientDetails ? getVisitTypeLabel(p.outpatientDetails.visitType) : 'Consultation'}
                    {' · '}BP {p.vitals.bp} · HR {p.vitals.hr} · SpO2 {p.vitals.spo2}%
                  </p>
                </div>
              )}

              {p.aiPriorityReason && (
                <p className="mt-1.5 text-[11px] text-[#52545A] line-clamp-1">
                  AI note: {p.aiPriorityReason}
                </p>
              )}

              <div className="mt-3 pt-3 border-t border-[#F2F0EB] flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-[#52545A] min-w-0">
                  <span>{deptName}</span>
                  {doc && (
                    <>
                      <span className="mx-1.5 text-[#CECCC4]" aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => onViewDoctor(doc)}
                        className="font-medium text-[#111214] hover:text-[#1D4ED8] underline-offset-2 hover:underline transition-colors"
                      >
                        {doc.name}
                      </button>
                      <span className="text-[#76787E] ml-1">
                        ({doc.roleType === 'WORKING' ? 'Working' : 'Consulting'})
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {isWaitlist ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onStatusChange(p, 'WAITING')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#92400E] bg-[#FEF3C7] rounded-lg hover:bg-[#FDE68A] transition-colors whitespace-nowrap shrink-0"
                      >
                        <ArrowUpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Seat Now</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(p, 'triage')}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#111214] bg-white border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap shrink-0"
                      >
                        Triage
                      </button>
                    </>
                  ) : (
                    <>
                      {nextStage && (
                        <button
                          type="button"
                          onClick={() => onStatusChange(p, nextStage.nextStatus)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            nextStage.tone === 'teal'
                              ? 'bg-[#0F766E] text-white hover:bg-[#115E59]'
                              : 'bg-[#111214] text-white hover:bg-[#27292E]'
                          }`}
                        >
                          {nextStage.label}
                        </button>
                      )}
                      {p.status !== 'COMPLETED' && (
                        <button
                          type="button"
                          onClick={() => onQuickComplete(p)}
                          data-testid={`done-btn-${p.ticketNumber}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Done · Send Home</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenDetail(p, 'triage')}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#111214] bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap shrink-0"
                      >
                        Triage
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(p, 'convert')}
                        title={isInpatient ? 'Move to Outpatient Queue' : 'Escalate to Inpatient Admission'}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#52545A] bg-white border border-[#E4E2DC] rounded-lg hover:text-[#111214] hover:border-[#CECCC4] transition-colors whitespace-nowrap shrink-0"
                      >
                        {isInpatient ? 'To OPD' : 'Admit IPD'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  // Full-width dense clinical data grid for focused view
  return (
    <div
      className={`bg-white border rounded-xl overflow-x-auto ${
        isWaitlist ? 'border-[#FDE68A]' : 'border-[#E4E2DC]'
      }`}
      data-testid={`${isWaitlist ? 'waitlist-table' : 'queue-table'}-${queueType.toLowerCase()}`}
    >
      <table className="w-full text-left border-collapse min-w-[980px]">
        <thead>
          <tr className="border-b border-[#E4E2DC] bg-[#FAF9F6] text-xs font-semibold text-[#52545A]">
            <th className="py-3 px-3.5 whitespace-nowrap">{isWaitlist ? 'Rank / Ticket' : 'Ticket'}</th>
            <th className="py-3 px-3.5 whitespace-nowrap">Patient</th>
            <th className="py-3 px-3.5 whitespace-nowrap">Department &amp; Physician</th>
            <th className="py-3 px-3 whitespace-nowrap">Priority</th>
            <th className="py-3 px-3.5 min-w-[260px]">
              {isInpatient ? 'Planned Operation & Ward' : 'Consultation Type & Vitals'}
            </th>
            <th className="py-3 px-3 whitespace-nowrap">Status</th>
            <th className="py-3 px-3.5 text-right whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#ECEAE4] text-sm">
          {patients.map((p, index) => {
            const doc = doctorMap.get(p.assignedDoctorId);
            const nextStage = getNextStageAction(p);
            const deptName = departmentNames[p.departmentCode] ?? p.departmentCode;
            const isPromoted = Boolean(p.promotedFromWaitlistAt && p.status !== 'COMPLETED');
            const seatText =
              p.seatLabel ||
              (isInpatient ? p.inpatientDetails?.bedNumber : p.outpatientDetails?.examRoom);

            return (
              <tr
                key={p.id}
                className={`transition-colors align-top ${
                  isPromoted
                    ? 'bg-[#EFF4FF]/60 hover:bg-[#EFF4FF]'
                    : isWaitlist
                      ? 'bg-[#FFFDF7] hover:bg-[#FFFBEB]'
                      : 'hover:bg-[#FAF9F6]'
                }`}
              >
                <td className="py-3.5 px-3.5 whitespace-nowrap">
                  {isWaitlist && (
                    <div className="font-mono text-[11px] font-semibold text-[#B45309] tabular-nums mb-0.5">
                      #{index + 1} {index === 0 ? 'Next' : 'Standby'}
                    </div>
                  )}
                  <div
                    className={`font-mono text-[13px] font-semibold tabular-nums ${
                      isInpatient ? 'text-[#0F766E]' : 'text-[#1D4ED8]'
                    }`}
                  >
                    {p.ticketNumber}
                  </div>
                  <div className="font-mono text-[11px] text-[#76787E] tabular-nums mt-0.5">
                    {formatWaitDuration(p.createdAt)} wait
                  </div>
                  {seatText && !isWaitlist && (
                    <div className="font-mono text-[11px] text-[#52545A] mt-0.5">{seatText}</div>
                  )}
                </td>

                <td className="py-3.5 px-3.5">
                  <div className="font-semibold text-[#111214] whitespace-nowrap">
                    {p.name}
                    {p.returningPatient && (
                      <span className="ml-1.5 font-normal text-[11px] text-[#1D4ED8]">
                        · Returning
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-xs text-[#76787E] tabular-nums mt-0.5 whitespace-nowrap">
                    {p.mrn} · {p.age}y {p.gender}
                  </div>
                </td>

                <td className="py-3.5 px-3.5">
                  <div className="text-[13px] font-medium text-[#111214] whitespace-nowrap">{deptName}</div>
                  {doc && (
                    <button
                      type="button"
                      onClick={() => onViewDoctor(doc)}
                      className="text-xs text-[#52545A] hover:text-[#1D4ED8] hover:underline underline-offset-2 mt-0.5 text-left transition-colors whitespace-nowrap"
                    >
                      {doc.name} · {doc.roleType === 'WORKING' ? 'Working' : 'Consulting'}
                    </button>
                  )}
                </td>

                <td className="py-3.5 px-3 whitespace-nowrap">
                  <div className={`text-xs ${acuityTextClass(p.acuity)}`}>
                    {getAcuityLabel(p.acuity)}
                  </div>
                  {typeof p.aiPriorityScore === 'number' && (
                    <div className="font-mono text-[11px] text-[#52545A] tabular-nums mt-0.5">
                      AI {p.aiPriorityScore}/100
                    </div>
                  )}
                </td>

                <td className="py-3.5 px-3.5 max-w-[320px]">
                  {isInpatient && p.inpatientDetails ? (
                    <div className="space-y-0.5">
                      <p className="text-[13px] font-medium text-[#111214] leading-snug">
                        {p.inpatientDetails.plannedProcedure}
                      </p>
                      <p className="text-xs text-[#52545A]">
                        {getAdmissionCategoryLabel(p.inpatientDetails.category)} · {p.inpatientDetails.wardPreference}
                        {p.inpatientDetails.orSuite ? ` · ${p.inpatientDetails.orSuite}` : ''}
                      </p>
                      <p className="font-mono text-[11px] text-[#76787E] tabular-nums">
                        {p.inpatientDetails.preOpCleared ? 'Pre-op cleared' : 'Pre-op pending'} · Est.{' '}
                        {p.inpatientDetails.estimatedStayDays}d · BP {p.vitals.bp} · HR {p.vitals.hr}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <p className="text-[13px] text-[#111214] leading-snug line-clamp-2">
                        {p.chiefPresentation}
                      </p>
                      <p className="font-mono text-[11px] text-[#76787E] tabular-nums">
                        {p.outpatientDetails ? getVisitTypeLabel(p.outpatientDetails.visitType) : 'Consultation'} · BP{' '}
                        {p.vitals.bp} · HR {p.vitals.hr} · SpO2 {p.vitals.spo2}%
                      </p>
                    </div>
                  )}
                </td>

                <td className="py-3.5 px-3 whitespace-nowrap">
                  <div className={`text-xs whitespace-nowrap ${statusTextClass(p.status)}`}>
                    {getStatusLabel(p.status)}
                  </div>
                  {isPromoted && (
                    <div className="text-[11px] font-semibold text-[#1D4ED8] mt-0.5">
                      Just promoted
                    </div>
                  )}
                </td>

                <td className="py-3.5 px-3.5 text-right whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    {isWaitlist ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onStatusChange(p, 'WAITING')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#92400E] bg-[#FEF3C7] rounded-lg hover:bg-[#FDE68A] transition-colors whitespace-nowrap shrink-0"
                        >
                          <ArrowUpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Seat Now</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenDetail(p, 'triage')}
                          aria-label={`Triage ${p.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#111214] bg-white border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap shrink-0"
                        >
                          <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Triage</span>
                        </button>
                      </>
                    ) : (
                      <>
                        {nextStage && (
                          <button
                            type="button"
                            onClick={() => onStatusChange(p, nextStage.nextStatus)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                              nextStage.tone === 'teal'
                                ? 'bg-[#0F766E] text-white hover:bg-[#115E59]'
                                : 'bg-[#111214] text-white hover:bg-[#27292E]'
                            }`}
                          >
                            <Play className="h-3 w-3" aria-hidden="true" />
                            <span>{nextStage.label}</span>
                          </button>
                        )}
                        {p.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            onClick={() => onQuickComplete(p)}
                            data-testid={`done-btn-${p.ticketNumber}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Done · Send Home</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenDetail(p, 'triage')}
                          aria-label={`Triage ${p.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#111214] bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg hover:border-[#CECCC4] transition-colors whitespace-nowrap shrink-0"
                        >
                          <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Triage</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenDetail(p, 'convert')}
                          aria-label={isInpatient ? `Move ${p.name} to Outpatient` : `Admit ${p.name} to Inpatient`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#52545A] bg-white border border-[#E4E2DC] rounded-lg hover:text-[#111214] hover:border-[#CECCC4] transition-colors whitespace-nowrap shrink-0"
                        >
                          <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
                          <span>{isInpatient ? 'To OPD' : 'Admit IPD'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
