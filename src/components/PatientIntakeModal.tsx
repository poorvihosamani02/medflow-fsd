import { useEffect, useMemo, useState } from 'react';
import { Sparkles, UserCheck, X } from 'lucide-react';
import { DoctorAvatar } from './DoctorAvatar';
import {
  canAddToQueue,
  CONSULTATION_TYPE_OPTIONS,
  filterDoctorsByQueueType,
  findExistingPatientByName,
  getDoctorRoleShortLabel,
  validatePatientInput,
} from '../utils/queueLogic';
import type {
  AcuityLevel,
  AdmissionCategory,
  AiTriageSuggestion,
  Department,
  DoctorProfile,
  OutpatientVisitType,
  PatientCreateInput,
  PatientRecord,
  PatientVitals,
  QueueType,
  ValidationErrors,
} from '../types/medflow';

interface PatientIntakeModalProps {
  open: boolean;
  defaultQueueType: QueueType;
  defaultDoctorId?: string;
  departments: Department[];
  doctors: DoctorProfile[];
  patients: PatientRecord[];
  onClose: () => void;
  onSubmit: (input: PatientCreateInput) => Promise<void>;
  onInspectDoctor: (doctor: DoctorProfile) => void;
  onRequestAiTriage?: (payload: {
    age: number;
    gender: string;
    queueType: QueueType;
    departmentCode: string;
    chiefPresentation: string;
    vitals: PatientVitals;
    allergies?: string;
    plannedProcedure?: string;
  }) => Promise<AiTriageSuggestion>;
}

const WARD_OPTIONS = [
  'Cardiac ICU',
  'Neuro ICU',
  'Surgical Ward 2C',
  'Surgical Ward 4B',
  'Pediatric Surgical Unit 5B',
  'Day Surgery Annex 1C',
  'General Inpatient Ward',
];

export function PatientIntakeModal({
  open,
  defaultQueueType,
  defaultDoctorId,
  departments,
  doctors,
  patients,
  onClose,
  onSubmit,
  onInspectDoctor,
  onRequestAiTriage,
}: PatientIntakeModalProps) {
  const [queueType, setQueueType] = useState<QueueType>(defaultQueueType);
  const [name, setName] = useState('');
  const [age, setAge] = useState('42');
  const [gender, setGender] = useState<'Female' | 'Male' | 'Other'>('Female');
  const [phone, setPhone] = useState('');
  const [departmentCode, setDepartmentCode] = useState(departments[0]?.code ?? 'CARD');
  const [assignedDoctorId, setAssignedDoctorId] = useState(defaultDoctorId ?? doctors[0]?.id ?? '');
  const [acuity, setAcuity] = useState<AcuityLevel>('MODERATE');
  const [chiefPresentation, setChiefPresentation] = useState('');
  const [allergies, setAllergies] = useState('None known');
  const [bp, setBp] = useState('124/80');
  const [hr, setHr] = useState('78');
  const [spo2, setSpo2] = useState('98');
  const [tempC, setTempC] = useState('36.8');

  // Outpatient fields
  const [visitType, setVisitType] = useState<OutpatientVisitType>('INITIAL_CONSULT');
  const [referralSource, setReferralSource] = useState('Walk-in / Direct');
  const [examRoom, setExamRoom] = useState('');
  const [estimatedDurationMin, setEstimatedDurationMin] = useState('25');

  // Inpatient / Surgical fields
  const [category, setCategory] = useState<AdmissionCategory>('SURGERY');
  const [plannedProcedure, setPlannedProcedure] = useState('');
  const [admissionReason, setAdmissionReason] = useState('');
  const [wardPreference, setWardPreference] = useState('Surgical Ward 4B');
  const [bedNumber, setBedNumber] = useState('');
  const [orSuite, setOrSuite] = useState('');
  const [anesthesiaType, setAnesthesiaType] = useState('General Endotracheal');
  const [estimatedStayDays, setEstimatedStayDays] = useState('2');
  const [scheduledSlot, setScheduledSlot] = useState('');
  const [fastingConfirmed, setFastingConfirmed] = useState(false);
  const [preOpCleared, setPreOpCleared] = useState(false);

  // Gemini AI triage state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<AiTriageSuggestion | null>(null);

  const [emergencyOverride, setEmergencyOverride] = useState(false);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQueueType(defaultQueueType);
    setName('');
    setAge('42');
    setGender('Female');
    setPhone('');
    setChiefPresentation('');
    setAllergies('None known');
    setBp('124/80');
    setHr('78');
    setSpo2('98');
    setTempC('36.8');
    setAcuity(defaultQueueType === 'INPATIENT' ? 'HIGH' : 'MODERATE');
    setVisitType('INITIAL_CONSULT');
    setEstimatedDurationMin('25');
    setPlannedProcedure('');
    setAdmissionReason('');
    setBedNumber('');
    setOrSuite('');
    setScheduledSlot('');
    setFastingConfirmed(false);
    setPreOpCleared(false);
    setEmergencyOverride(false);
    setAiSuggestion(null);
    setAiError(null);
    setErrors({});
    setServerError(null);

    if (defaultDoctorId) {
      const targetDoc = doctors.find((d) => d.id === defaultDoctorId);
      if (targetDoc) {
        setDepartmentCode(targetDoc.departmentCode);
        setAssignedDoctorId(targetDoc.id);
        return;
      }
    }
    const firstDept = departments[0]?.code ?? 'CARD';
    setDepartmentCode(firstDept);
    const { primary, fallback } = filterDoctorsByQueueType(doctors, firstDept, defaultQueueType);
    const firstMatch = primary[0] ?? fallback[0] ?? doctors[0];
    if (firstMatch) setAssignedDoctorId(firstMatch.id);
  }, [open, defaultQueueType, defaultDoctorId, departments, doctors]);

  const returningHit = useMemo(
    () => findExistingPatientByName(patients, name),
    [patients, name],
  );

  if (!open) return null;

  const { primary: matchingTrackDoctors, fallback: otherTrackDoctors } = filterDoctorsByQueueType(
    doctors,
    departmentCode,
    queueType,
  );
  const doctorChoices = [...matchingTrackDoctors, ...otherTrackDoctors];
  const selectedDoctor =
    doctorChoices.find((d) => d.id === assignedDoctorId) ??
    doctors.find((d) => d.id === assignedDoctorId) ??
    doctorChoices[0];
  const selectedDept = departments.find((d) => d.code === departmentCode);
  const quotaStatus = selectedDept ? canAddToQueue(selectedDept, patients, queueType) : null;
  const willWaitlist = Boolean(quotaStatus && !quotaStatus.allowed && !emergencyOverride);
  const isInpatient = queueType === 'INPATIENT';

  const pickDoctorFor = (dept: string, qt: QueueType) => {
    const grouped = filterDoctorsByQueueType(doctors, dept, qt);
    const best = grouped.primary[0] ?? grouped.fallback[0] ?? doctors[0];
    if (best) setAssignedDoctorId(best.id);
  };

  const handleQueueTypeSwitch = (nextType: QueueType) => {
    setQueueType(nextType);
    if (nextType === 'INPATIENT') {
      setAcuity((prev) => (prev === 'LOW' ? 'MODERATE' : prev));
    }
    pickDoctorFor(departmentCode, nextType);
    setErrors({});
  };

  const handleDeptChange = (code: string) => {
    setDepartmentCode(code);
    pickDoctorFor(code, queueType);
  };

  const handleVisitTypeChange = (nextVisit: OutpatientVisitType) => {
    setVisitType(nextVisit);
    const opt = CONSULTATION_TYPE_OPTIONS.find((o) => o.value === nextVisit);
    if (opt) setEstimatedDurationMin(String(opt.defaultDurationMin));
  };

  const handlePrefillReturning = () => {
    if (!returningHit) return;
    const prev = returningHit.existing;
    setName(prev.name);
    setAge(String(prev.age));
    setGender(prev.gender);
    setPhone(prev.phone);
    setAllergies(prev.allergies || 'None known');
  };

  const handleRunAiTriage = async () => {
    if (!onRequestAiTriage) return;
    setAiError(null);
    if (chiefPresentation.trim().length < 4) {
      setAiError('Enter the chief presentation & symptoms first so Gemini can score priority.');
      return;
    }
    setAiLoading(true);
    try {
      const suggestion = await onRequestAiTriage({
        age: Number(age) || 40,
        gender,
        queueType,
        departmentCode,
        chiefPresentation: chiefPresentation.trim(),
        vitals: {
          bp: bp.trim() || '120/80',
          hr: Number(hr) || 78,
          spo2: Number(spo2) || 98,
          tempC: Number(tempC) || 36.8,
        },
        allergies: allergies.trim() || undefined,
        plannedProcedure: isInpatient ? plannedProcedure.trim() || undefined : undefined,
      });
      setAiSuggestion(suggestion);
      setAcuity(suggestion.recommendedAcuity);
      if (suggestion.recommendedVisitType && !isInpatient) {
        handleVisitTypeChange(suggestion.recommendedVisitType);
      }
      if (
        suggestion.recommendedDepartmentCode &&
        departments.some((d) => d.code === suggestion.recommendedDepartmentCode)
      ) {
        setDepartmentCode(suggestion.recommendedDepartmentCode);
        pickDoctorFor(suggestion.recommendedDepartmentCode, queueType);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach Gemini triage service.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    const payload: PatientCreateInput = {
      name,
      age: Number(age),
      gender,
      phone,
      queueType,
      departmentCode,
      assignedDoctorId: selectedDoctor?.id ?? assignedDoctorId,
      acuity,
      aiPriorityScore: aiSuggestion?.aiPriorityScore,
      aiPriorityReason: aiSuggestion?.rationale,
      chiefPresentation,
      allergies,
      vitals: {
        bp,
        hr: Number(hr),
        spo2: Number(spo2),
        tempC: Number(tempC),
      },
      emergencyOverride,
      allowWaitlist: true,
      outpatientDetails:
        queueType === 'OUTPATIENT'
          ? {
              visitType,
              referralSource,
              examRoom: examRoom.trim() || undefined,
              estimatedDurationMin: Number(estimatedDurationMin) || 20,
            }
          : undefined,
      inpatientDetails:
        queueType === 'INPATIENT'
          ? {
              category,
              plannedProcedure,
              admissionReason,
              wardPreference,
              bedNumber: bedNumber.trim() || undefined,
              orSuite: orSuite.trim() || undefined,
              anesthesiaType,
              estimatedStayDays: Number(estimatedStayDays),
              fastingConfirmed,
              preOpCleared,
              scheduledSlot: scheduledSlot.trim() || undefined,
            }
          : undefined,
    };

    const validation = validatePatientInput(payload);
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to save patient record.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111214]/45 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="intake-modal-title"
    >
      <div className="bg-white border border-[#E4E2DC] rounded-2xl w-full max-w-[760px] max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-5 border-b border-[#E4E2DC] flex items-start justify-between gap-4">
          <div>
            <h2 id="intake-modal-title" className="font-display font-bold text-lg text-[#111214]">
              {isInpatient ? 'Admit Patient — Inpatient & Surgical Queue' : 'Register Patient — Outpatient Consultation'}
            </h2>
            <p className="text-xs text-[#52545A] mt-0.5">
              {isInpatient
                ? 'Issues an IPD ticket handled by Working Doctors for operations, surgery, or bed admission.'
                : 'Issues an OPD ticket handled by Consulting Doctors for clinic consultation.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close registration modal"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#52545A] hover:text-[#111214] hover:bg-[#F3F2EE] transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="overflow-y-auto px-6 py-5 space-y-6" noValidate>
          {/* Queue selector */}
          <div>
            <span className="block text-xs font-semibold text-[#111214] mb-2">Select Destination Queue</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Queue type">
              <button
                type="button"
                role="radio"
                aria-checked={queueType === 'OUTPATIENT'}
                onClick={() => handleQueueTypeSwitch('OUTPATIENT')}
                className={`text-left px-4 py-3 rounded-xl border transition-colors ${
                  queueType === 'OUTPATIENT'
                    ? 'border-[#1D4ED8] bg-[#EFF4FF]'
                    : 'border-[#E4E2DC] bg-[#FAF9F6] hover:border-[#CECCC4]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-sm text-[#111214]">Outpatient Consultation</span>
                  <span className="font-mono text-[11px] font-semibold text-[#1D4ED8]">OPD · Consulting</span>
                </div>
                <p className="text-xs text-[#52545A] mt-0.5">Initial, specialist, follow-up, lab review, second opinion</p>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={queueType === 'INPATIENT'}
                onClick={() => handleQueueTypeSwitch('INPATIENT')}
                className={`text-left px-4 py-3 rounded-xl border transition-colors ${
                  queueType === 'INPATIENT'
                    ? 'border-[#0F766E] bg-[#F0FDFA]'
                    : 'border-[#E4E2DC] bg-[#FAF9F6] hover:border-[#CECCC4]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-sm text-[#111214]">Inpatient &amp; Surgical</span>
                  <span className="font-mono text-[11px] font-semibold text-[#0F766E]">IPD · Working</span>
                </div>
                <p className="text-xs text-[#52545A] mt-0.5">Operations, surgery, pre-op &amp; overnight beds</p>
              </button>
            </div>
          </div>

          {/* Patient demographics */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-6">
                <label htmlFor="intake-name" className="block text-xs font-semibold text-[#111214] mb-1">
                  Patient Full Name *
                </label>
                <input
                  id="intake-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Clara Henderson"
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                />
                {errors.name && <p className="text-xs text-[#BE123C] mt-1">{errors.name}</p>}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="intake-age" className="block text-xs font-semibold text-[#111214] mb-1">
                  Age *
                </label>
                <input
                  id="intake-age"
                  type="number"
                  min={0}
                  max={125}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-sm tabular-nums focus:bg-white focus:border-[#1D4ED8]"
                />
                {errors.age && <p className="text-xs text-[#BE123C] mt-1">{errors.age}</p>}
              </div>

              <div className="sm:col-span-4">
                <label htmlFor="intake-gender" className="block text-xs font-semibold text-[#111214] mb-1">
                  Gender
                </label>
                <select
                  id="intake-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'Female' | 'Male' | 'Other')}
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                >
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            {/* Returning / duplicate patient live banner (exact required phrase) */}
            {returningHit && (
              <div
                role="status"
                data-testid="returning-patient-notice"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#EFF4FF] border border-[#BFDBFE] rounded-xl px-4 py-3 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#1E3A8A]">
                    Already registered, only adding to the queue
                  </p>
                  <p className="text-[#35373C] font-mono text-[11px] tabular-nums">
                    Existing MRN {returningHit.existing.mrn} · {returningHit.priorVisits}{' '}
                    {returningHit.priorVisits === 1 ? 'prior record' : 'prior records'} · Visit #{returningHit.priorVisits + 1}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handlePrefillReturning}
                  className="px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-white border border-[#BFDBFE] rounded-lg hover:bg-[#DBE7FE]/50 transition-colors whitespace-nowrap self-start sm:self-center shrink-0"
                >
                  Fill saved details
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-6">
                <label htmlFor="intake-phone" className="block text-xs font-semibold text-[#111214] mb-1">
                  Contact Phone *
                </label>
                <input
                  id="intake-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(312) 555-0199"
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                />
                {errors.phone && <p className="text-xs text-[#BE123C] mt-1">{errors.phone}</p>}
              </div>

              <div className="sm:col-span-6">
                <label htmlFor="intake-allergies" className="block text-xs font-semibold text-[#111214] mb-1">
                  Known Allergies
                </label>
                <input
                  id="intake-allergies"
                  type="text"
                  value={allergies}
                  onChange={(e) => setAllergies(e.target.value)}
                  placeholder="None known"
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                />
              </div>
            </div>
          </div>

          {/* Routing: Department, Acuity, Physician grouped by track */}
          <div className="pt-4 border-t border-[#ECEAE4] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5">
                <label htmlFor="intake-dept" className="block text-xs font-semibold text-[#111214] mb-1">
                  Department *
                </label>
                <select
                  id="intake-dept"
                  value={departmentCode}
                  onChange={(e) => handleDeptChange(e.target.value)}
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                >
                  {departments.map((d) => {
                    const q = canAddToQueue(d, patients, queueType);
                    const wl = q.waitlisted > 0 ? ` +${q.waitlisted} wl` : '';
                    return (
                      <option key={d.code} value={d.code}>
                        {d.name} ({q.active}/{q.quota}
                        {!q.allowed ? ' FULL' : ''}
                        {wl})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="intake-acuity" className="block text-xs font-semibold text-[#111214] mb-1">
                  Priority / Acuity *
                </label>
                <select
                  id="intake-acuity"
                  value={acuity}
                  onChange={(e) => setAcuity(e.target.value as AcuityLevel)}
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                >
                  <option value="CRITICAL">Critical (Highest)</option>
                  <option value="HIGH">High</option>
                  <option value="MODERATE">Moderate</option>
                  <option value="LOW">Low</option>
                </select>
              </div>

              <div className="sm:col-span-4">
                <label htmlFor="intake-doctor" className="block text-xs font-semibold text-[#111214] mb-1">
                  {isInpatient ? 'Working Doctor *' : 'Consulting Doctor *'}
                </label>
                <select
                  id="intake-doctor"
                  value={selectedDoctor?.id ?? ''}
                  onChange={(e) => setAssignedDoctorId(e.target.value)}
                  className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                >
                  {matchingTrackDoctors.length > 0 && (
                    <optgroup
                      label={
                        isInpatient
                          ? 'Working Doctors (Admit / Surgery)'
                          : 'Consulting Doctors (OPD)'
                      }
                    >
                      {matchingTrackDoctors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.yearsExperience}y)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherTrackDoctors.length > 0 && (
                    <optgroup label="Other Department Physicians">
                      {otherTrackDoctors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} · {d.roleType === 'WORKING' ? 'Working' : 'Consulting'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            </div>

            {selectedDoctor && (
              <div className="flex items-center justify-between gap-3 bg-[#FAF9F6] border border-[#E4E2DC] rounded-xl px-4 py-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <DoctorAvatar
                    name={selectedDoctor.name}
                    avatarUrl={selectedDoctor.avatarUrl}
                    crop={selectedDoctor.avatarCrop}
                    size="sm"
                  />
                  <div className="min-w-0 text-xs">
                    <p className="font-semibold text-[#111214] truncate">
                      {selectedDoctor.name}, {selectedDoctor.credentials}
                      <span
                        className={`ml-2 font-mono text-[11px] font-medium ${
                          selectedDoctor.roleType === 'WORKING' ? 'text-[#0F766E]' : 'text-[#1D4ED8]'
                        }`}
                      >
                        {getDoctorRoleShortLabel(selectedDoctor.roleType)}
                      </span>
                    </p>
                    <p className="text-[#52545A] truncate">
                      {selectedDoctor.yearsExperience} yrs experience · {selectedDoctor.qualifications[0]?.institution}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onInspectDoctor(selectedDoctor)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>View History</span>
                </button>
              </div>
            )}
          </div>

          {/* Conditional Inpatient vs Outpatient section */}
          {isInpatient ? (
            <div className="pt-4 border-t border-[#ECEAE4] space-y-4">
              <div className="flex items-baseline justify-between">
                <h3 className="font-display font-semibold text-sm text-[#0F766E]">
                  Inpatient Admission &amp; Operation Details
                </h3>
                <span className="text-xs text-[#76787E]">Required for surgical &amp; inpatient beds</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-4">
                  <label htmlFor="ipd-category" className="block text-xs font-semibold text-[#111214] mb-1">
                    Admission Type *
                  </label>
                  <select
                    id="ipd-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AdmissionCategory)}
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#0F766E]"
                  >
                    <option value="SURGERY">Surgery</option>
                    <option value="OPERATION">Operation / Cath Lab</option>
                    <option value="OBSERVATION">Inpatient Observation</option>
                    <option value="ICU_ADMISSION">ICU Admission</option>
                    <option value="DAY_PROCEDURE">Day Surgery Procedure</option>
                  </select>
                </div>

                <div className="sm:col-span-8">
                  <label htmlFor="ipd-procedure" className="block text-xs font-semibold text-[#111214] mb-1">
                    Planned Operation / Surgery / Procedure *
                  </label>
                  <input
                    id="ipd-procedure"
                    type="text"
                    value={plannedProcedure}
                    onChange={(e) => setPlannedProcedure(e.target.value)}
                    placeholder="e.g. Laparoscopic Cholecystectomy"
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#0F766E]"
                  />
                  {errors.plannedProcedure && (
                    <p className="text-xs text-[#BE123C] mt-1">{errors.plannedProcedure}</p>
                  )}
                </div>

                <div className="sm:col-span-12">
                  <label htmlFor="ipd-reason" className="block text-xs font-semibold text-[#111214] mb-1">
                    Admission Indication / Clinical Reason *
                  </label>
                  <input
                    id="ipd-reason"
                    type="text"
                    value={admissionReason}
                    onChange={(e) => setAdmissionReason(e.target.value)}
                    placeholder="e.g. Acute symptomatic gallstones requiring same-day surgical removal"
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#0F766E]"
                  />
                  {errors.admissionReason && (
                    <p className="text-xs text-[#BE123C] mt-1">{errors.admissionReason}</p>
                  )}
                </div>

                <div className="sm:col-span-5">
                  <label htmlFor="ipd-ward" className="block text-xs font-semibold text-[#111214] mb-1">
                    Target Ward / Unit *
                  </label>
                  <select
                    id="ipd-ward"
                    value={wardPreference}
                    onChange={(e) => setWardPreference(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#0F766E]"
                  >
                    {WARD_OPTIONS.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="ipd-bed" className="block text-xs font-semibold text-[#111214] mb-1">
                    Bed #
                  </label>
                  <input
                    id="ipd-bed"
                    type="text"
                    value={bedNumber}
                    onChange={(e) => setBedNumber(e.target.value)}
                    placeholder="4B-08"
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-sm focus:bg-white focus:border-[#0F766E]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="ipd-or" className="block text-xs font-semibold text-[#111214] mb-1">
                    OR / Suite
                  </label>
                  <input
                    id="ipd-or"
                    type="text"
                    value={orSuite}
                    onChange={(e) => setOrSuite(e.target.value)}
                    placeholder="OR Suite 2"
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#0F766E]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="ipd-stay" className="block text-xs font-semibold text-[#111214] mb-1">
                    Est. Days *
                  </label>
                  <input
                    id="ipd-stay"
                    type="number"
                    min={1}
                    max={180}
                    value={estimatedStayDays}
                    onChange={(e) => setEstimatedStayDays(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-sm tabular-nums focus:bg-white focus:border-[#0F766E]"
                  />
                  {errors.estimatedStayDays && (
                    <p className="text-xs text-[#BE123C] mt-1">{errors.estimatedStayDays}</p>
                  )}
                </div>

                <div className="sm:col-span-7">
                  <label htmlFor="ipd-anesthesia" className="block text-xs font-semibold text-[#111214] mb-1">
                    Anesthesia Plan
                  </label>
                  <input
                    id="ipd-anesthesia"
                    type="text"
                    value={anesthesiaType}
                    onChange={(e) => setAnesthesiaType(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#0F766E]"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label htmlFor="ipd-slot" className="block text-xs font-semibold text-[#111214] mb-1">
                    Scheduled OR Time
                  </label>
                  <input
                    id="ipd-slot"
                    type="text"
                    value={scheduledSlot}
                    onChange={(e) => setScheduledSlot(e.target.value)}
                    placeholder="e.g. 14:30 PM"
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-sm focus:bg-white focus:border-[#0F766E]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 text-xs text-[#111214]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fastingConfirmed}
                    onChange={(e) => setFastingConfirmed(e.target.checked)}
                    className="h-4 w-4 accent-[#0F766E]"
                  />
                  <span>NPO / fasting confirmed</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preOpCleared}
                    onChange={(e) => setPreOpCleared(e.target.checked)}
                    className="h-4 w-4 accent-[#0F766E]"
                  />
                  <span>Pre-op labs &amp; consent cleared</span>
                </label>
              </div>
            </div>
          ) : (
            <div className="pt-4 border-t border-[#ECEAE4] space-y-4">
              <h3 className="font-display font-semibold text-sm text-[#1D4ED8]">
                Outpatient Consultation Details
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-5">
                  <label htmlFor="opd-visit" className="block text-xs font-semibold text-[#111214] mb-1">
                    Consultation Type *
                  </label>
                  <select
                    id="opd-visit"
                    value={visitType}
                    onChange={(e) => handleVisitTypeChange(e.target.value as OutpatientVisitType)}
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                  >
                    {CONSULTATION_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} ({opt.defaultDurationMin}m)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label htmlFor="opd-ref" className="block text-xs font-semibold text-[#111214] mb-1">
                    Referral Source
                  </label>
                  <input
                    id="opd-ref"
                    type="text"
                    value={referralSource}
                    onChange={(e) => setReferralSource(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="opd-room" className="block text-xs font-semibold text-[#111214] mb-1">
                    Room
                  </label>
                  <input
                    id="opd-room"
                    type="text"
                    value={examRoom}
                    onChange={(e) => setExamRoom(e.target.value)}
                    placeholder="3A-2"
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="opd-mins" className="block text-xs font-semibold text-[#111214] mb-1">
                    Est. Min
                  </label>
                  <input
                    id="opd-mins"
                    type="number"
                    min={10}
                    max={120}
                    value={estimatedDurationMin}
                    onChange={(e) => setEstimatedDurationMin(e.target.value)}
                    className="w-full h-10 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-sm tabular-nums focus:bg-white focus:border-[#1D4ED8]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Symptoms, Vitals & Gemini AI Triage */}
          <div className="pt-4 border-t border-[#ECEAE4] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="intake-symptoms" className="text-xs font-semibold text-[#111214]">
                Chief Presentation &amp; Symptoms *
              </label>
              {onRequestAiTriage && (
                <button
                  type="button"
                  onClick={handleRunAiTriage}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#111214] bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{aiLoading ? 'Scoring with Gemini...' : 'AI Triage & Priority'}</span>
                </button>
              )}
            </div>
            <div>
              <textarea
                id="intake-symptoms"
                rows={2}
                value={chiefPresentation}
                onChange={(e) => setChiefPresentation(e.target.value)}
                placeholder="Describe primary complaint, duration, and pertinent history..."
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg text-sm focus:bg-white focus:border-[#1D4ED8]"
              />
              {errors.chiefPresentation && (
                <p className="text-xs text-[#BE123C] mt-1">{errors.chiefPresentation}</p>
              )}
            </div>

            {aiSuggestion && (
              <div className="bg-[#FAF9F6] border border-[#E4E2DC] rounded-xl px-4 py-3 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#111214]">
                    Gemini Triage · {aiSuggestion.recommendedAcuity} · Priority Score{' '}
                    <span className="font-mono tabular-nums text-[#1D4ED8]">
                      {aiSuggestion.aiPriorityScore}/100
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-[#76787E]">{aiSuggestion.model}</span>
                </div>
                <p className="text-[#35373C] leading-relaxed">{aiSuggestion.rationale}</p>
                {aiSuggestion.clinicalFlags.length > 0 && (
                  <p className="font-mono text-[11px] text-[#52545A]">
                    Flags: {aiSuggestion.clinicalFlags.join(' · ')}
                  </p>
                )}
              </div>
            )}

            {aiError && (
              <p role="alert" className="text-xs text-[#BE123C] bg-[#FFF1F2] border border-[#FECDD3] rounded-lg px-3 py-2">
                {aiError}
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="intake-bp" className="block text-xs font-semibold text-[#111214] mb-1">
                  BP (mmHg) *
                </label>
                <input
                  id="intake-bp"
                  type="text"
                  value={bp}
                  onChange={(e) => setBp(e.target.value)}
                  className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs tabular-nums focus:bg-white focus:border-[#1D4ED8]"
                />
                {errors.bp && <p className="text-[11px] text-[#BE123C] mt-1">{errors.bp}</p>}
              </div>
              <div>
                <label htmlFor="intake-hr" className="block text-xs font-semibold text-[#111214] mb-1">
                  HR (bpm) *
                </label>
                <input
                  id="intake-hr"
                  type="number"
                  value={hr}
                  onChange={(e) => setHr(e.target.value)}
                  className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs tabular-nums focus:bg-white focus:border-[#1D4ED8]"
                />
                {errors.hr && <p className="text-[11px] text-[#BE123C] mt-1">{errors.hr}</p>}
              </div>
              <div>
                <label htmlFor="intake-spo2" className="block text-xs font-semibold text-[#111214] mb-1">
                  SpO2 (%) *
                </label>
                <input
                  id="intake-spo2"
                  type="number"
                  value={spo2}
                  onChange={(e) => setSpo2(e.target.value)}
                  className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs tabular-nums focus:bg-white focus:border-[#1D4ED8]"
                />
                {errors.spo2 && <p className="text-[11px] text-[#BE123C] mt-1">{errors.spo2}</p>}
              </div>
              <div>
                <label htmlFor="intake-temp" className="block text-xs font-semibold text-[#111214] mb-1">
                  Temp (°C)
                </label>
                <input
                  id="intake-temp"
                  type="number"
                  step="0.1"
                  value={tempC}
                  onChange={(e) => setTempC(e.target.value)}
                  className="w-full h-9 px-3 bg-[#F8F7F4] border border-[#E4E2DC] rounded-lg font-mono text-xs tabular-nums focus:bg-white focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            {quotaStatus && !quotaStatus.allowed && (
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 text-xs space-y-2">
                <p className="font-semibold text-[#92400E]">
                  Capacity full ({quotaStatus.active}/{quotaStatus.quota}) — Patient will enter the Priority Waitlist
                </p>
                <p className="text-[#78350F] leading-relaxed">
                  Higher-priority patients (Critical &gt; High &gt; Moderate &gt; Low, then AI score) automatically
                  occupy the first vacant seat the moment an active patient is marked Done &amp; sent home.
                </p>
                <label className="inline-flex items-center gap-2 text-[#92400E] cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={emergencyOverride}
                    onChange={(e) => setEmergencyOverride(e.target.checked)}
                    className="h-4 w-4 accent-[#B45309]"
                  />
                  <span>Emergency seat override (seat immediately above quota)</span>
                </label>
              </div>
            )}

            {serverError && (
              <p role="alert" className="text-xs font-medium text-[#BE123C] bg-[#FFF1F2] border border-[#FECDD3] rounded-lg px-3 py-2">
                {serverError}
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-[#E4E2DC] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#52545A] bg-white border border-[#E4E2DC] rounded-lg hover:text-[#111214] hover:border-[#CECCC4] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-5 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-60 transition-colors whitespace-nowrap ${
                willWaitlist
                  ? 'bg-[#B45309] hover:bg-[#92400E]'
                  : isInpatient
                    ? 'bg-[#0F766E] hover:bg-[#115E59]'
                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
              }`}
            >
              {submitting
                ? 'Saving...'
                : willWaitlist
                  ? 'Add to Priority Waitlist'
                  : returningHit
                    ? 'Add Returning Patient to Queue'
                    : isInpatient
                      ? 'Add to Inpatient Queue'
                      : 'Add to Outpatient Queue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
