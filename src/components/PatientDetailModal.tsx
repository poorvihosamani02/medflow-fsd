import { useEffect, useState } from 'react';
import { X, ArrowRightLeft } from 'lucide-react';
import { DoctorAvatar } from './DoctorAvatar';
import {
  filterDoctorsByQueueType,
  getAcuityLabel,
  getDoctorRoleShortLabel,
  getStatusLabel,
} from '../utils/queueLogic';
import type {
  AcuityLevel,
  AdmissionCategory,
  Department,
  DoctorProfile,
  InpatientDetails,
  PatientRecord,
  PatientStatus,
  QueueType,
} from '../types/medflow';

export type PatientModalTab = 'chart' | 'triage' | 'transfer' | 'convert' | 'finalize';

interface PatientDetailModalProps {
  patient: PatientRecord | null;
  initialTab: PatientModalTab;
  departments: Department[];
  doctors: DoctorProfile[];
  onClose: () => void;
  onUpdate: (
    id: string,
    patch: Partial<PatientRecord> & { auditAction?: string; auditDetails?: string },
  ) => Promise<void>;
  onTransfer: (
    id: string,
    payload: { departmentCode: string; assignedDoctorId: string; emergencyOverride?: boolean },
  ) => Promise<void>;
  onConvertQueue: (
    id: string,
    payload: {
      targetType: QueueType;
      inpatientDetails?: InpatientDetails;
      assignedDoctorId?: string;
      note?: string;
      emergencyOverride?: boolean;
    },
  ) => Promise<void>;
  onInspectDoctor: (doctor: DoctorProfile) => void;
}

export function PatientDetailModal({
  patient,
  initialTab,
  departments,
  doctors,
  onClose,
  onUpdate,
  onTransfer,
  onConvertQueue,
  onInspectDoctor,
}: PatientDetailModalProps) {
  const [tab, setTab] = useState<PatientModalTab>(initialTab);
  const [acuity, setAcuity] = useState<AcuityLevel>('MODERATE');
  const [status, setStatus] = useState<PatientStatus>('WAITING');
  const [bp, setBp] = useState('');
  const [hr, setHr] = useState('75');
  const [spo2, setSpo2] = useState('98');
  const [tempC, setTempC] = useState('36.7');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [bedNumber, setBedNumber] = useState('');
  const [orSuite, setOrSuite] = useState('');
  const [fastingConfirmed, setFastingConfirmed] = useState(false);
  const [preOpCleared, setPreOpCleared] = useState(false);

  // Transfer
  const [targetDept, setTargetDept] = useState('');
  const [targetDoc, setTargetDoc] = useState('');
  const [override, setOverride] = useState(false);

  // Escalate / Convert queue
  const [convCategory, setConvCategory] = useState<AdmissionCategory>('SURGERY');
  const [convProcedure, setConvProcedure] = useState('');
  const [convReason, setConvReason] = useState('');
  const [convWard, setConvWard] = useState('Surgical Ward 4B');
  const [convAnesthesia, setConvAnesthesia] = useState('General Endotracheal');
  const [convStay, setConvStay] = useState('2');
  const [convNote, setConvNote] = useState('');
  const [convOverride, setConvOverride] = useState(false);

  // Finalize
  const [diagnosis, setDiagnosis] = useState('');
  const [dischargePlan, setDischargePlan] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!patient) return;
    setTab(initialTab);
    setAcuity(patient.acuity);
    setStatus(patient.status);
    setBp(patient.vitals.bp);
    setHr(String(patient.vitals.hr));
    setSpo2(String(patient.vitals.spo2));
    setTempC(String(patient.vitals.tempC));
    setClinicalNotes(patient.clinicalNotes);
    setBedNumber(patient.inpatientDetails?.bedNumber ?? '');
    setOrSuite(patient.inpatientDetails?.orSuite ?? '');
    setFastingConfirmed(Boolean(patient.inpatientDetails?.fastingConfirmed));
    setPreOpCleared(Boolean(patient.inpatientDetails?.preOpCleared));
    setTargetDept(patient.departmentCode);
    setTargetDoc(patient.assignedDoctorId);
    setOverride(false);
    setConvProcedure(patient.inpatientDetails?.plannedProcedure ?? '');
    setConvReason(patient.inpatientDetails?.admissionReason ?? patient.chiefPresentation);
    setConvWard(patient.inpatientDetails?.wardPreference ?? 'Surgical Ward 4B');
    setConvNote('');
    setConvOverride(false);
    setDiagnosis(patient.diagnosis ?? '');
    setDischargePlan(patient.dischargePlan ?? '');
    setError(null);
  }, [patient, initialTab]);

  if (!patient) return null;

  const isInpatient = patient.queueType === 'INPATIENT';
  const assignedDoctor = doctors.find((d) => d.id === patient.assignedDoctorId);
  const targetType: QueueType = isInpatient ? 'OUTPATIENT' : 'INPATIENT';
  const groupedTransfer = filterDoctorsByQueueType(doctors, targetDept, patient.queueType);
  const transferDoctorChoices = [...groupedTransfer.primary, ...groupedTransfer.fallback];

  const handleSaveTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onUpdate(patient.id, {
        acuity,
        status,
        clinicalNotes,
        vitals: { bp, hr: Number(hr), spo2: Number(spo2), tempC: Number(tempC) },
        inpatientDetails: isInpatient && patient.inpatientDetails
          ? {
              ...patient.inpatientDetails,
              bedNumber: bedNumber.trim() || undefined,
              orSuite: orSuite.trim() || undefined,
              fastingConfirmed,
              preOpCleared,
            }
          : undefined,
        auditAction: 'Updated Triage & Chart',
        auditDetails: `Acuity: ${acuity} · Status: ${status}`,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update patient.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onTransfer(patient.id, {
        departmentCode: targetDept,
        assignedDoctorId: targetDoc,
        emergencyOverride: override,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to transfer patient.');
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (targetType === 'INPATIENT' && !convProcedure.trim()) {
      setError('Specify the planned operation, surgery, or procedure to admit as inpatient.');
      return;
    }
    setSaving(true);
    try {
      await onConvertQueue(patient.id, {
        targetType,
        note: convNote,
        emergencyOverride: convOverride,
        inpatientDetails:
          targetType === 'INPATIENT'
            ? {
                category: convCategory,
                plannedProcedure: convProcedure.trim(),
                admissionReason: convReason.trim() || patient.chiefPresentation,
                wardPreference: convWard,
                anesthesiaType: convAnesthesia,
                estimatedStayDays: Math.max(1, Number(convStay) || 2),
                fastingConfirmed: false,
                preOpCleared: false,
              }
            : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch queue.');
    } finally {
      setSaving(false);
    }
  };

  const handleFinalize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diagnosis.trim()) {
      setError('Enter a clinical diagnosis or outcome summary before completing.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onUpdate(patient.id, {
        status: 'COMPLETED',
        diagnosis: diagnosis.trim(),
        dischargePlan: dischargePlan.trim() || 'Routine follow-up instructions provided.',
        clinicalNotes,
        auditAction: isInpatient ? 'Discharged Inpatient' : 'Completed Outpatient Consult',
        auditDetails: `Diagnosis: ${diagnosis.trim()}`,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete visit.');
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: PatientModalTab; label: string }> = [
    { id: 'chart', label: 'Chart' },
    { id: 'triage', label: 'Triage & Prep' },
    { id: 'convert', label: isInpatient ? 'Move to OPD' : 'Admit to IPD' },
    { id: 'transfer', label: 'Reassign' },
    { id: 'finalize', label: isInpatient ? 'Discharge' : 'Finalize' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111214]/45 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="patient-detail-title"
    >
      <div className="bg-white border border-[#E4E2DC] rounded-2xl w-full max-w-[680px] max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 pt-5 pb-0 border-b border-[#E4E2DC]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-mono tabular-nums text-[#52545A]">
                <span className={isInpatient ? 'text-[#0F766E] font-semibold' : 'text-[#1D4ED8] font-semibold'}>
                  {patient.ticketNumber}
                </span>
                {' · '}
                {isInpatient ? 'Inpatient / Surgical Queue' : 'Outpatient Consultation Queue'}
                {' · '}
                {patient.mrn}
              </p>
              <h2 id="patient-detail-title" className="font-display font-bold text-xl text-[#111214] mt-1">
                {patient.name}
                {patient.returningPatient && (
                  <span className="ml-2 font-sans font-medium text-xs text-[#1D4ED8]">
                    · Returning patient (Visit #{patient.visitNumber ?? 2})
                  </span>
                )}
              </h2>
              <p className="text-xs text-[#76787E] mt-0.5">
                {patient.age} yrs · {patient.gender} · {patient.phone} · Allergies: {patient.allergies}
                {patient.seatLabel ? ` · ${patient.seatLabel}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close patient modal"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#52545A] hover:text-[#111214] hover:bg-[#F3F2EE]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-5 mt-5 overflow-x-auto" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  setTab(t.id);
                  setError(null);
                }}
                className={`pb-3 text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 ${
                  tab === t.id
                    ? isInpatient
                      ? 'border-[#0F766E] text-[#0F766E]'
                      : 'border-[#1D4ED8] text-[#1D4ED8]'
                    : 'border-transparent text-[#52545A] hover:text-[#111214]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <p role="alert" className="text-xs font-medium text-[#BE123C] bg-[#FFF1F2] border border-[#FECDD3] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {tab === 'chart' && (
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#ECEAE4] font-mono tabular-nums">
                <div>
                  <p className="text-[11px] font-sans text-[#76787E]">Blood Pressure</p>
                  <p className="font-semibold text-[#111214] mt-0.5">{patient.vitals.bp}</p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-[#76787E]">Heart Rate</p>
                  <p className="font-semibold text-[#111214] mt-0.5">{patient.vitals.hr} bpm</p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-[#76787E]">SpO2</p>
                  <p className="font-semibold text-[#111214] mt-0.5">{patient.vitals.spo2}%</p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-[#76787E]">Temperature</p>
                  <p className="font-semibold text-[#111214] mt-0.5">{patient.vitals.tempC} °C</p>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#76787E] mb-1">Chief Presentation</p>
                <p className="text-[#111214] leading-relaxed">{patient.chiefPresentation}</p>
              </div>

              {isInpatient && patient.inpatientDetails && (
                <div className="bg-[#F0FDFA] border border-[#CCFBF1] rounded-xl p-4 space-y-2">
                  <p className="text-xs font-semibold text-[#0F766E]">Inpatient &amp; Surgical Plan</p>
                  <p className="font-display font-semibold text-[#111214]">
                    {patient.inpatientDetails.plannedProcedure}
                  </p>
                  <p className="text-xs text-[#35373C]">{patient.inpatientDetails.admissionReason}</p>
                  <p className="text-xs font-mono text-[#52545A] tabular-nums pt-1">
                    {patient.inpatientDetails.wardPreference}
                    {patient.inpatientDetails.bedNumber ? ` · Bed ${patient.inpatientDetails.bedNumber}` : ''}
                    {patient.inpatientDetails.orSuite ? ` · ${patient.inpatientDetails.orSuite}` : ''}
                    {' · '}Anesthesia: {patient.inpatientDetails.anesthesiaType}
                    {' · '}Est. {patient.inpatientDetails.estimatedStayDays}d
                  </p>
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-[#76787E] mb-1">
                  Status &amp; Priority
                </p>
                <p className="text-xs text-[#111214]">
                  {getStatusLabel(patient.status)} · {getAcuityLabel(patient.acuity)} priority
                  {typeof patient.aiPriorityScore === 'number'
                    ? ` · Gemini AI Score ${patient.aiPriorityScore}/100`
                    : ''}
                  {patient.previousTicket ? ` · Transferred from ${patient.previousTicket}` : ''}
                </p>
                {patient.aiPriorityReason && (
                  <p className="text-xs text-[#52545A] mt-1">{patient.aiPriorityReason}</p>
                )}
              </div>

              {assignedDoctor && (
                <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#ECEAE4]">
                  <div className="flex items-center gap-3 min-w-0">
                    <DoctorAvatar
                      name={assignedDoctor.name}
                      avatarUrl={assignedDoctor.avatarUrl}
                      crop={assignedDoctor.avatarCrop}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#111214] truncate">
                        {assignedDoctor.name}, {assignedDoctor.credentials}
                      </p>
                      <p className="text-xs text-[#76787E] truncate">
                        {assignedDoctor.title} · {assignedDoctor.yearsExperience} yrs experience
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectDoctor(assignedDoctor)}
                    className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                  >
                    Doctor Profile
                  </button>
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-[#76787E] mb-1">Clinical Notes</p>
                <p className="text-xs text-[#35373C] whitespace-pre-wrap leading-relaxed bg-[#FAF9F6] border border-[#E4E2DC] rounded-lg p-3">
                  {patient.clinicalNotes || 'No clinical notes recorded yet.'}
                </p>
              </div>

              {patient.diagnosis && (
                <div className="pt-3 border-t border-[#ECEAE4] space-y-1">
                  <p className="text-xs font-semibold text-[#15803D]">Final Diagnosis &amp; Discharge Plan</p>
                  <p className="text-sm font-medium text-[#111214]">{patient.diagnosis}</p>
                  <p className="text-xs text-[#52545A]">{patient.dischargePlan}</p>
                </div>
              )}
            </div>
          )}

          {tab === 'triage' && (
            <form onSubmit={handleSaveTriage} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="edit-acuity" className="block text-xs font-semibold text-[#111214] mb-1">
                    Acuity Tier
                  </label>
                  <select
                    id="edit-acuity"
                    value={acuity}
                    onChange={(e) => setAcuity(e.target.value as AcuityLevel)}
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm"
                  >
                    <option value="CRITICAL">Critical</option>
                    <option value="HIGH">High</option>
                    <option value="MODERATE">Moderate</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-status" className="block text-xs font-semibold text-[#111214] mb-1">
                    Queue Stage
                  </label>
                  <select
                    id="edit-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as PatientStatus)}
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm"
                  >
                    <option value="WAITLISTED">Waitlisted (Priority Standby)</option>
                    <option value="WAITING">Seated · Waiting</option>
                    {isInpatient ? (
                      <>
                        <option value="PRE_OP">Pre-op prep</option>
                        <option value="IN_SURGERY">In surgery / OR</option>
                        <option value="POST_OP">Post-op recovery</option>
                        <option value="ADMITTED">Admitted (bed)</option>
                      </>
                    ) : (
                      <option value="IN_CONSULT">In consult</option>
                    )}
                    <option value="COMPLETED">Completed</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="edit-bp" className="block text-xs font-semibold text-[#111214] mb-1">BP</label>
                  <input id="edit-bp" type="text" value={bp} onChange={(e) => setBp(e.target.value)} className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
                </div>
                <div>
                  <label htmlFor="edit-hr" className="block text-xs font-semibold text-[#111214] mb-1">HR (bpm)</label>
                  <input id="edit-hr" type="number" value={hr} onChange={(e) => setHr(e.target.value)} className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
                </div>
                <div>
                  <label htmlFor="edit-spo2" className="block text-xs font-semibold text-[#111214] mb-1">SpO2 (%)</label>
                  <input id="edit-spo2" type="number" value={spo2} onChange={(e) => setSpo2(e.target.value)} className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
                </div>
                <div>
                  <label htmlFor="edit-temp" className="block text-xs font-semibold text-[#111214] mb-1">Temp (°C)</label>
                  <input id="edit-temp" type="number" step="0.1" value={tempC} onChange={(e) => setTempC(e.target.value)} className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
                </div>
              </div>

              {isInpatient && (
                <div className="pt-3 border-t border-[#ECEAE4] space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="edit-bed" className="block text-xs font-semibold text-[#111214] mb-1">Assigned Bed #</label>
                      <input id="edit-bed" type="text" value={bedNumber} onChange={(e) => setBedNumber(e.target.value)} placeholder="e.g. CICU-04" className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs" />
                    </div>
                    <div>
                      <label htmlFor="edit-or" className="block text-xs font-semibold text-[#111214] mb-1">OR / Procedure Suite</label>
                      <input id="edit-or" type="text" value={orSuite} onChange={(e) => setOrSuite(e.target.value)} placeholder="e.g. OR Suite 2" className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-xs" />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-6 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={fastingConfirmed} onChange={(e) => setFastingConfirmed(e.target.checked)} className="h-4 w-4 accent-[#0F766E]" />
                      <span>Fasting confirmed (NPO)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={preOpCleared} onChange={(e) => setPreOpCleared(e.target.checked)} className="h-4 w-4 accent-[#0F766E]" />
                      <span>Pre-op clearance complete</span>
                    </label>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="edit-notes" className="block text-xs font-semibold text-[#111214] mb-1">Clinical Notes</label>
                <textarea id="edit-notes" rows={3} value={clinicalNotes} onChange={(e) => setClinicalNotes(e.target.value)} className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-[#52545A] border border-[#E4E2DC] rounded-lg">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-[#111214] rounded-lg hover:bg-[#27292E] disabled:opacity-60">
                  {saving ? 'Saving...' : 'Save Triage Update'}
                </button>
              </div>
            </form>
          )}

          {tab === 'convert' && (
            <form onSubmit={handleConvert} className="space-y-4">
              <div className="flex items-start gap-3 bg-[#FAF9F6] border border-[#E4E2DC] rounded-xl p-4">
                <ArrowRightLeft className="h-4 w-4 text-[#0F766E] mt-0.5 shrink-0" />
                <div className="text-xs text-[#35373C] leading-relaxed">
                  {targetType === 'INPATIENT' ? (
                    <>
                      <strong className="text-[#111214]">Escalate to Inpatient &amp; Surgical Queue:</strong> Moves{' '}
                      {patient.name} out of Outpatient Consultations (<span className="font-mono">{patient.ticketNumber}</span>) and assigns a new{' '}
                      <span className="font-mono text-[#0F766E] font-semibold">IPD-{patient.departmentCode}-##</span> ticket for operation, surgery, or monitored bed admission.
                    </>
                  ) : (
                    <>
                      <strong className="text-[#111214]">Reclassify to Outpatient Queue:</strong> Moves{' '}
                      {patient.name} from Inpatient Admissions (<span className="font-mono">{patient.ticketNumber}</span>) to a routine Outpatient consultation (<span className="font-mono text-[#1D4ED8] font-semibold">OPD-{patient.departmentCode}-##</span>).
                    </>
                  )}
                </div>
              </div>

              {targetType === 'INPATIENT' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="conv-cat" className="block text-xs font-semibold text-[#111214] mb-1">Admission Type</label>
                    <select id="conv-cat" value={convCategory} onChange={(e) => setConvCategory(e.target.value as AdmissionCategory)} className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm">
                      <option value="SURGERY">Surgery</option>
                      <option value="OPERATION">Operation / Cath Lab</option>
                      <option value="OBSERVATION">Inpatient Observation</option>
                      <option value="ICU_ADMISSION">ICU Admission</option>
                      <option value="DAY_PROCEDURE">Day Surgery Procedure</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="conv-ward" className="block text-xs font-semibold text-[#111214] mb-1">Target Ward</label>
                    <input id="conv-ward" type="text" value={convWard} onChange={(e) => setConvWard(e.target.value)} className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="conv-proc" className="block text-xs font-semibold text-[#111214] mb-1">Planned Operation / Surgery *</label>
                    <input id="conv-proc" type="text" value={convProcedure} onChange={(e) => setConvProcedure(e.target.value)} placeholder="e.g. Diagnostic Cardiac Catheterization & Stent" className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="conv-reason" className="block text-xs font-semibold text-[#111214] mb-1">Admission Indication</label>
                    <input id="conv-reason" type="text" value={convReason} onChange={(e) => setConvReason(e.target.value)} className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
                  </div>
                  <div>
                    <label htmlFor="conv-anes" className="block text-xs font-semibold text-[#111214] mb-1">Anesthesia</label>
                    <input id="conv-anes" type="text" value={convAnesthesia} onChange={(e) => setConvAnesthesia(e.target.value)} className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
                  </div>
                  <div>
                    <label htmlFor="conv-stay" className="block text-xs font-semibold text-[#111214] mb-1">Est. Stay (Days)</label>
                    <input id="conv-stay" type="number" min={1} max={180} value={convStay} onChange={(e) => setConvStay(e.target.value)} className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-sm" />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="conv-note" className="block text-xs font-semibold text-[#111214] mb-1">Transfer Note</label>
                <textarea id="conv-note" rows={2} value={convNote} onChange={(e) => setConvNote(e.target.value)} placeholder="Explain why this patient is being escalated or reclassified..." className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[#52545A] cursor-pointer">
                <input type="checkbox" checked={convOverride} onChange={(e) => setConvOverride(e.target.checked)} className="h-4 w-4 accent-[#0F766E]" />
                <span>Override destination quota (otherwise enters Priority Waitlist if full)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-[#52545A] border border-[#E4E2DC] rounded-lg">Cancel</button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-60 ${
                    targetType === 'INPATIENT'
                      ? 'bg-[#0F766E] hover:bg-[#115E59]'
                      : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                  }`}
                >
                  {saving
                    ? 'Moving...'
                    : targetType === 'INPATIENT'
                      ? 'Escalate to Inpatient Admission'
                      : 'Move to Outpatient Queue'}
                </button>
              </div>
            </form>
          )}

          {tab === 'transfer' && (
            <form onSubmit={handleSaveTransfer} className="space-y-4">
              <div>
                <label htmlFor="xfer-dept" className="block text-xs font-semibold text-[#111214] mb-1">Target Department</label>
                <select
                  id="xfer-dept"
                  value={targetDept}
                  onChange={(e) => {
                    setTargetDept(e.target.value);
                    const grouped = filterDoctorsByQueueType(doctors, e.target.value, patient.queueType);
                    const nextDoc = grouped.primary[0] ?? grouped.fallback[0];
                    if (nextDoc) setTargetDoc(nextDoc.id);
                  }}
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm"
                >
                  {departments.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="xfer-doc" className="block text-xs font-semibold text-[#111214] mb-1">Assign Physician</label>
                <select
                  id="xfer-doc"
                  value={targetDoc}
                  onChange={(e) => setTargetDoc(e.target.value)}
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm"
                >
                  {transferDoctorChoices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}, {d.credentials} · {getDoctorRoleShortLabel(d.roleType)}
                    </option>
                  ))}
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#52545A] cursor-pointer">
                <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="h-4 w-4 accent-[#1D4ED8]" />
                <span>Override department quota if full</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-[#52545A] border border-[#E4E2DC] rounded-lg">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60">
                  {saving ? 'Transferring...' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          )}

          {tab === 'finalize' && (
            <form onSubmit={handleFinalize} className="space-y-4">
              <div>
                <label htmlFor="fin-diag" className="block text-xs font-semibold text-[#111214] mb-1">
                  {isInpatient ? 'Procedure Outcome & Final Diagnosis *' : 'Clinical Diagnosis / Assessment *'}
                </label>
                <input
                  id="fin-diag"
                  type="text"
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="Enter final diagnosis or operative summary"
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="fin-plan" className="block text-xs font-semibold text-[#111214] mb-1">
                  Discharge Instructions &amp; Follow-Up Plan
                </label>
                <textarea
                  id="fin-plan"
                  rows={3}
                  value={dischargePlan}
                  onChange={(e) => setDischargePlan(e.target.value)}
                  placeholder="Medications, wound care, recovery guidance, follow-up timeframe..."
                  className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="fin-notes" className="block text-xs font-semibold text-[#111214] mb-1">Updated Chart Notes</label>
                <textarea id="fin-notes" rows={2} value={clinicalNotes} onChange={(e) => setClinicalNotes(e.target.value)} className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-[#52545A] border border-[#E4E2DC] rounded-lg">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] disabled:opacity-60">
                  {saving ? 'Completing...' : isInpatient ? 'Complete & Discharge Patient' : 'Finalize Consultation'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
