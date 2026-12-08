import type {
  AcuityLevel,
  Department,
  DoctorExperienceItem,
  DoctorProfile,
  DoctorRoleType,
  InpatientDetails,
  OutpatientDetails,
  PatientCreateInput,
  PatientRecord,
  PatientStatus,
  QueueType,
  ValidationErrors,
} from '../types/medflow';

const ACUITY_RANK: Record<AcuityLevel, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MODERATE: 2,
  LOW: 3,
};

const STATUS_PRIORITY: Record<PatientStatus, number> = {
  IN_SURGERY: 0,
  IN_CONSULT: 1,
  PRE_OP: 2,
  POST_OP: 3,
  ADMITTED: 4,
  WAITING: 5,
  WAITLISTED: 6,
  COMPLETED: 7,
};

export function getAcuityRank(acuity: AcuityLevel): number {
  return ACUITY_RANK[acuity];
}

/**
 * Active seated statuses that occupy a department's OPD/IPD capacity slot.
 * Excludes COMPLETED and WAITLISTED (overflow waiting for a vacant seat).
 */
export function isSeatedStatus(status: PatientStatus): boolean {
  return status !== 'COMPLETED' && status !== 'WAITLISTED';
}

/** Any non-completed patient (seated or waitlisted). */
export function isActiveStatus(status: PatientStatus): boolean {
  return status !== 'COMPLETED';
}

export function getDoctorRoleLabel(roleType: DoctorRoleType): string {
  return roleType === 'WORKING' ? 'Working Doctor (Admit / Surgery)' : 'Consulting Doctor (OPD)';
}

export function getDoctorRoleShortLabel(roleType: DoctorRoleType): string {
  return roleType === 'WORKING' ? 'Working · Surgery' : 'Consulting · OPD';
}

export function getStatusLabel(status: PatientStatus): string {
  switch (status) {
    case 'WAITLISTED':
      return 'Waitlisted';
    case 'WAITING':
      return 'Seated · Waiting';
    case 'IN_CONSULT':
      return 'In consult';
    case 'PRE_OP':
      return 'Pre-op prep';
    case 'IN_SURGERY':
      return 'In surgery';
    case 'POST_OP':
      return 'Post-op recovery';
    case 'ADMITTED':
      return 'Admitted';
    case 'COMPLETED':
      return 'Completed';
  }
}

export function getAcuityLabel(acuity: AcuityLevel): string {
  switch (acuity) {
    case 'CRITICAL':
      return 'Critical';
    case 'HIGH':
      return 'High';
    case 'MODERATE':
      return 'Moderate';
    case 'LOW':
      return 'Low';
  }
}

export function getAdmissionCategoryLabel(category: InpatientDetails['category']): string {
  switch (category) {
    case 'SURGERY':
      return 'Surgery';
    case 'OPERATION':
      return 'Operation';
    case 'OBSERVATION':
      return 'Inpatient observation';
    case 'ICU_ADMISSION':
      return 'ICU admission';
    case 'DAY_PROCEDURE':
      return 'Day procedure';
  }
}

export function getVisitTypeLabel(visitType: OutpatientDetails['visitType']): string {
  switch (visitType) {
    case 'INITIAL_CONSULT':
      return 'Initial consultation';
    case 'SPECIALIST_CONSULT':
      return 'Specialist consultation';
    case 'FOLLOW_UP':
      return 'Follow-up consultation';
    case 'DIAGNOSTIC_REVIEW':
      return 'Diagnostic & lab review';
    case 'PRE_OP_EVAL':
      return 'Pre-op clearance consult';
    case 'SECOND_OPINION':
      return 'Second opinion consult';
    case 'URGENT_WALK_IN':
      return 'Urgent walk-in consult';
  }
}

export const CONSULTATION_TYPE_OPTIONS: Array<{
  value: OutpatientDetails['visitType'];
  label: string;
  defaultDurationMin: number;
}> = [
  { value: 'INITIAL_CONSULT', label: 'Initial Consultation', defaultDurationMin: 25 },
  { value: 'SPECIALIST_CONSULT', label: 'Specialist Consultation', defaultDurationMin: 30 },
  { value: 'FOLLOW_UP', label: 'Follow-Up Consultation', defaultDurationMin: 15 },
  { value: 'DIAGNOSTIC_REVIEW', label: 'Diagnostic & Lab Review', defaultDurationMin: 20 },
  { value: 'PRE_OP_EVAL', label: 'Pre-Op Clearance Consult', defaultDurationMin: 30 },
  { value: 'SECOND_OPINION', label: 'Second Opinion Consult', defaultDurationMin: 35 },
  { value: 'URGENT_WALK_IN', label: 'Urgent Walk-In Consult', defaultDurationMin: 25 },
];

/**
 * Generates strictly separated ticket prefixes:
 * - Outpatient consultations: OPD-CARD-01
 * - Inpatient / surgical admissions: IPD-CARD-01
 */
export function generateNextTicket(
  patients: PatientRecord[],
  departmentCode: string,
  queueType: QueueType,
): string {
  const prefix = queueType === 'INPATIENT' ? 'IPD' : 'OPD';
  const dept = departmentCode.toUpperCase().trim();
  const pattern = new RegExp(`^${prefix}-${dept}-(\\d+)$`, 'i');

  let maxNum = 0;
  for (const p of patients) {
    const candidates = [p.ticketNumber, p.previousTicket].filter(Boolean) as string[];
    for (const code of candidates) {
      const match = code.match(pattern);
      if (match) {
        const parsed = Number.parseInt(match[1], 10);
        if (parsed > maxNum) maxNum = parsed;
      }
    }
  }

  return `${prefix}-${dept}-${String(maxNum + 1).padStart(2, '0')}`;
}

export function generateNextMrn(patients: PatientRecord[]): string {
  let maxNum = 9000;
  for (const p of patients) {
    const match = p.mrn.match(/^MED-(\d+)$/i);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (parsed > maxNum) maxNum = parsed;
    }
  }
  return `MED-${maxNum + 1}`;
}

export function normalizePatientName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Checks whether a patient name is already registered in this hospital's history
 * (active, waitlisted, or previously completed). Returns existing record + visit count.
 */
export function findExistingPatientByName(
  patients: PatientRecord[],
  rawName: string,
): { existing: PatientRecord; priorVisits: number } | null {
  const normalized = normalizePatientName(rawName);
  if (normalized.length < 2) return null;

  const matches = patients.filter((p) => normalizePatientName(p.name) === normalized);
  if (matches.length === 0) return null;

  // Return the most recently updated record to prefill accurate demographics & reuse MRN
  const sorted = [...matches].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  return {
    existing: sorted[0],
    priorVisits: matches.length,
  };
}

/**
 * Compares two patients purely by clinical priority:
 * 1. Acuity tier (CRITICAL > HIGH > MODERATE > LOW)
 * 2. Gemini AI priority score (higher 1-100 score first, when present)
 * 3. Arrival timestamp (earliest / FIFO first)
 */
export function compareClinicalPriority(a: PatientRecord, b: PatientRecord): number {
  const acuityDiff = ACUITY_RANK[a.acuity] - ACUITY_RANK[b.acuity];
  if (acuityDiff !== 0) return acuityDiff;

  const aScore = typeof a.aiPriorityScore === 'number' ? a.aiPriorityScore : -1;
  const bScore = typeof b.aiPriorityScore === 'number' ? b.aiPriorityScore : -1;
  if (aScore !== bScore) return bScore - aScore;

  return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
}

export function sortQueuePatients(patients: PatientRecord[]): PatientRecord[] {
  return [...patients].sort((a, b) => {
    const aInProgress = isSeatedStatus(a.status) && a.status !== 'WAITING';
    const bInProgress = isSeatedStatus(b.status) && b.status !== 'WAITING';
    if (aInProgress !== bInProgress) return aInProgress ? -1 : 1;
    if (aInProgress && bInProgress) {
      const sDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (sDiff !== 0) return sDiff;
      return compareClinicalPriority(a, b);
    }

    if (a.status !== b.status) {
      return STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    }

    // Recently auto-promoted waiting patients remain visible near top among equal priority
    return compareClinicalPriority(a, b);
  });
}

export function sortWaitlistedPatients(patients: PatientRecord[]): PatientRecord[] {
  return patients
    .filter((p) => p.status === 'WAITLISTED')
    .sort(compareClinicalPriority);
}

/**
 * Selects the highest-priority WAITLISTED patient in a department + queueType
 * to occupy a newly vacated seat/bed.
 */
export function selectNextWaitlistedForSeat(
  patients: PatientRecord[],
  departmentCode: string,
  queueType: QueueType,
): PatientRecord | null {
  const candidates = patients
    .filter(
      (p) =>
        p.status === 'WAITLISTED' &&
        p.departmentCode === departmentCode &&
        p.queueType === queueType,
    )
    .sort(compareClinicalPriority);
  return candidates[0] ?? null;
}

/**
 * Promotes the highest-priority waitlisted patient when a seat/bed becomes vacant
 * in (departmentCode, queueType), optionally inheriting the freed room/bed label.
 */
export function promoteHighestPriorityWaitlisted(
  patients: PatientRecord[],
  department: Department,
  queueType: QueueType,
  nowIso: string,
  vacatedSeatLabel?: string,
): { updatedPatients: PatientRecord[]; promoted: PatientRecord | null } {
  const quotaCheck = canAddToQueue(department, patients, queueType);
  if (!quotaCheck.allowed) {
    return { updatedPatients: patients, promoted: null };
  }

  const candidate = selectNextWaitlistedForSeat(patients, department.code, queueType);
  if (!candidate) {
    return { updatedPatients: patients, promoted: null };
  }

  const assignedSeat =
    vacatedSeatLabel ||
    (queueType === 'INPATIENT'
      ? candidate.inpatientDetails?.bedNumber || `${department.code}-BED-${quotaCheck.active + 1}`
      : candidate.outpatientDetails?.examRoom || `Seat ${department.code}-${quotaCheck.active + 1}`);

  const promotedRecord: PatientRecord = {
    ...candidate,
    status: 'WAITING',
    seatLabel: assignedSeat,
    promotedFromWaitlistAt: nowIso,
    updatedAt: nowIso,
    outpatientDetails:
      queueType === 'OUTPATIENT' && candidate.outpatientDetails
        ? { ...candidate.outpatientDetails, examRoom: assignedSeat }
        : candidate.outpatientDetails,
    inpatientDetails:
      queueType === 'INPATIENT' && candidate.inpatientDetails
        ? { ...candidate.inpatientDetails, bedNumber: assignedSeat }
        : candidate.inpatientDetails,
    clinicalNotes: `${candidate.clinicalNotes ? `${candidate.clinicalNotes}\n` : ''}[Auto-promoted] Moved from priority waitlist to first vacant seat (${assignedSeat}).`,
  };

  const updatedPatients = patients.map((p) => (p.id === candidate.id ? promotedRecord : p));
  return { updatedPatients, promoted: promotedRecord };
}

/**
 * Returns doctors matching a queue type inside a department:
 * - OUTPATIENT -> prefers CONSULTING doctors
 * - INPATIENT -> prefers WORKING (admit/surgery) doctors
 */
export function filterDoctorsByQueueType(
  doctors: DoctorProfile[],
  departmentCode: string,
  queueType: QueueType,
): { primary: DoctorProfile[]; fallback: DoctorProfile[] } {
  const requiredRole: DoctorRoleType = queueType === 'INPATIENT' ? 'WORKING' : 'CONSULTING';
  const inDept = doctors.filter((d) => d.departmentCode === departmentCode);
  const pool = inDept.length > 0 ? inDept : doctors;
  const primary = pool.filter((d) => d.roleType === requiredRole);
  const fallback = pool.filter((d) => d.roleType !== requiredRole);
  return { primary, fallback };
}

export interface QueueFilterOptions {
  queueType?: QueueType | 'ALL';
  departmentCode?: string;
  doctorId?: string;
  acuity?: AcuityLevel | 'ALL';
  search?: string;
  includeCompleted?: boolean;
  onlyCompleted?: boolean;
  includeWaitlisted?: boolean;
  onlyWaitlisted?: boolean;
}

export function filterQueuePatients(
  patients: PatientRecord[],
  options: QueueFilterOptions,
): PatientRecord[] {
  const {
    queueType = 'ALL',
    departmentCode = 'ALL',
    doctorId = 'ALL',
    acuity = 'ALL',
    search = '',
    includeCompleted = false,
    onlyCompleted = false,
    includeWaitlisted = false,
    onlyWaitlisted = false,
  } = options;

  const q = search.trim().toLowerCase();

  const filtered = patients.filter((p) => {
    if (onlyCompleted && p.status !== 'COMPLETED') return false;
    if (onlyWaitlisted && p.status !== 'WAITLISTED') return false;
    if (!onlyCompleted && !includeCompleted && p.status === 'COMPLETED') return false;
    if (!onlyWaitlisted && !includeWaitlisted && !onlyCompleted && p.status === 'WAITLISTED') return false;
    if (queueType !== 'ALL' && p.queueType !== queueType) return false;
    if (departmentCode !== 'ALL' && p.departmentCode !== departmentCode) return false;
    if (doctorId !== 'ALL' && p.assignedDoctorId !== doctorId) return false;
    if (acuity !== 'ALL' && p.acuity !== acuity) return false;

    if (q) {
      const procedure = p.inpatientDetails?.plannedProcedure ?? '';
      const ward = p.inpatientDetails?.wardPreference ?? '';
      const bed = p.inpatientDetails?.bedNumber ?? '';
      const visit = p.outpatientDetails ? getVisitTypeLabel(p.outpatientDetails.visitType) : '';
      const haystack = `${p.ticketNumber} ${p.mrn} ${p.name} ${p.chiefPresentation} ${procedure} ${ward} ${bed} ${visit}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  if (onlyCompleted) {
    return [...filtered].sort((a, b) => {
      const aTime = new Date(a.completedAt ?? a.updatedAt).getTime();
      const bTime = new Date(b.completedAt ?? b.updatedAt).getTime();
      return bTime - aTime;
    });
  }

  if (onlyWaitlisted) {
    return [...filtered].sort(compareClinicalPriority);
  }

  return sortQueuePatients(filtered);
}

export interface DepartmentQueueStats {
  code: string;
  name: string;
  floor: string;
  opdActive: number; // seated
  opdWaiting: number;
  opdInConsult: number;
  opdWaitlisted: number;
  opdQuota: number;
  opdPct: number;
  opdFull: boolean;
  ipdActive: number; // seated
  ipdWaiting: number;
  ipdInProgress: number; // PRE_OP, IN_SURGERY, POST_OP, ADMITTED
  ipdWaitlisted: number;
  ipdQuota: number;
  ipdPct: number;
  ipdFull: boolean;
  totalActive: number;
  totalWaitlisted: number;
  totalQuota: number;
}

export function computeDepartmentStats(
  departments: Department[],
  patients: PatientRecord[],
): DepartmentQueueStats[] {
  return departments.map((dept) => {
    const deptPatients = patients.filter((p) => p.departmentCode === dept.code && p.status !== 'COMPLETED');
    const opdSeated = deptPatients.filter((p) => p.queueType === 'OUTPATIENT' && isSeatedStatus(p.status));
    const opdWaitlisted = deptPatients.filter((p) => p.queueType === 'OUTPATIENT' && p.status === 'WAITLISTED').length;
    const ipdSeated = deptPatients.filter((p) => p.queueType === 'INPATIENT' && isSeatedStatus(p.status));
    const ipdWaitlisted = deptPatients.filter((p) => p.queueType === 'INPATIENT' && p.status === 'WAITLISTED').length;

    const opdWaiting = opdSeated.filter((p) => p.status === 'WAITING').length;
    const opdInConsult = opdSeated.filter((p) => p.status === 'IN_CONSULT').length;
    const ipdWaiting = ipdSeated.filter((p) => p.status === 'WAITING').length;
    const ipdInProgress = ipdSeated.length - ipdWaiting;

    const opdPct = dept.opdQuota > 0 ? Math.round((opdSeated.length / dept.opdQuota) * 100) : 0;
    const ipdPct = dept.ipdQuota > 0 ? Math.round((ipdSeated.length / dept.ipdQuota) * 100) : 0;

    return {
      code: dept.code,
      name: dept.name,
      floor: dept.floor,
      opdActive: opdSeated.length,
      opdWaiting,
      opdInConsult,
      opdWaitlisted,
      opdQuota: dept.opdQuota,
      opdPct,
      opdFull: opdSeated.length >= dept.opdQuota,
      ipdActive: ipdSeated.length,
      ipdWaiting,
      ipdInProgress,
      ipdWaitlisted,
      ipdQuota: dept.ipdQuota,
      ipdPct,
      ipdFull: ipdSeated.length >= dept.ipdQuota,
      totalActive: opdSeated.length + ipdSeated.length,
      totalWaitlisted: opdWaitlisted + ipdWaitlisted,
      totalQuota: dept.opdQuota + dept.ipdQuota,
    };
  });
}

export interface QueueSummary {
  totalActive: number; // seated
  totalWaitlisted: number;
  opdActive: number;
  opdWaiting: number;
  opdInConsult: number;
  opdWaitlisted: number;
  ipdActive: number;
  ipdWaiting: number;
  ipdPreOp: number;
  ipdInSurgery: number;
  ipdAdmittedOrPostOp: number;
  ipdWaitlisted: number;
  criticalCount: number;
  completedToday: number;
  totalPatients: number;
}

export function computeQueueSummary(patients: PatientRecord[]): QueueSummary {
  const nonCompleted = patients.filter((p) => p.status !== 'COMPLETED');
  const seated = nonCompleted.filter((p) => isSeatedStatus(p.status));
  const waitlisted = nonCompleted.filter((p) => p.status === 'WAITLISTED');
  const opd = seated.filter((p) => p.queueType === 'OUTPATIENT');
  const ipd = seated.filter((p) => p.queueType === 'INPATIENT');

  return {
    totalActive: seated.length,
    totalWaitlisted: waitlisted.length,
    opdActive: opd.length,
    opdWaiting: opd.filter((p) => p.status === 'WAITING').length,
    opdInConsult: opd.filter((p) => p.status === 'IN_CONSULT').length,
    opdWaitlisted: waitlisted.filter((p) => p.queueType === 'OUTPATIENT').length,
    ipdActive: ipd.length,
    ipdWaiting: ipd.filter((p) => p.status === 'WAITING').length,
    ipdPreOp: ipd.filter((p) => p.status === 'PRE_OP').length,
    ipdInSurgery: ipd.filter((p) => p.status === 'IN_SURGERY').length,
    ipdAdmittedOrPostOp: ipd.filter((p) => p.status === 'ADMITTED' || p.status === 'POST_OP').length,
    ipdWaitlisted: waitlisted.filter((p) => p.queueType === 'INPATIENT').length,
    criticalCount: nonCompleted.filter((p) => p.acuity === 'CRITICAL' || p.acuity === 'HIGH').length,
    completedToday: patients.filter((p) => p.status === 'COMPLETED').length,
    totalPatients: patients.length,
  };
}

export function canAddToQueue(
  department: Department,
  patients: PatientRecord[],
  queueType: QueueType,
  excludePatientId?: string,
): { allowed: boolean; active: number; quota: number; waitlisted: number } {
  const active = patients.filter(
    (p) =>
      p.departmentCode === department.code &&
      p.queueType === queueType &&
      isSeatedStatus(p.status) &&
      p.id !== excludePatientId,
  ).length;
  const waitlisted = patients.filter(
    (p) =>
      p.departmentCode === department.code &&
      p.queueType === queueType &&
      p.status === 'WAITLISTED' &&
      p.id !== excludePatientId,
  ).length;
  const quota = queueType === 'INPATIENT' ? department.ipdQuota : department.opdQuota;
  return {
    allowed: active < quota,
    active,
    quota,
    waitlisted,
  };
}

export function convertPatientQueueType(
  patient: PatientRecord,
  allPatients: PatientRecord[],
  targetType: QueueType,
  nowIso: string,
  payload: {
    inpatientDetails?: InpatientDetails;
    outpatientDetails?: OutpatientDetails;
    assignedDoctorId?: string;
    note?: string;
    waitlistIfFull?: boolean;
  },
): PatientRecord {
  if (patient.queueType === targetType) {
    return patient;
  }

  const newTicket = generateNextTicket(allPatients, patient.departmentCode, targetType);
  const nextStatus: PatientStatus = payload.waitlistIfFull ? 'WAITLISTED' : 'WAITING';
  const appendedNote = payload.note?.trim()
    ? `${patient.clinicalNotes ? `${patient.clinicalNotes}\n` : ''}[Queue transfer ${patient.ticketNumber} → ${newTicket}] ${payload.note.trim()}`
    : patient.clinicalNotes;

  if (targetType === 'INPATIENT') {
    const details: InpatientDetails = payload.inpatientDetails ?? {
      category: 'OPERATION',
      plannedProcedure: 'Surgical evaluation & inpatient workup',
      admissionReason: patient.chiefPresentation,
      wardPreference: 'General Surgical Ward',
      anesthesiaType: 'To be assessed',
      estimatedStayDays: 2,
      fastingConfirmed: false,
      preOpCleared: false,
    };

    return {
      ...patient,
      previousTicket: patient.ticketNumber,
      ticketNumber: newTicket,
      queueType: 'INPATIENT',
      status: nextStatus,
      assignedDoctorId: payload.assignedDoctorId ?? patient.assignedDoctorId,
      inpatientDetails: details,
      clinicalNotes: appendedNote,
      updatedAt: nowIso,
    };
  }

  const opdDetails: OutpatientDetails = payload.outpatientDetails ?? {
    visitType: 'FOLLOW_UP',
    referralSource: 'Reclassified from Inpatient Queue',
    estimatedDurationMin: 20,
  };

  return {
    ...patient,
    previousTicket: patient.ticketNumber,
    ticketNumber: newTicket,
    queueType: 'OUTPATIENT',
    status: nextStatus,
    assignedDoctorId: payload.assignedDoctorId ?? patient.assignedDoctorId,
    outpatientDetails: opdDetails,
    clinicalNotes: appendedNote,
    updatedAt: nowIso,
  };
}

/**
 * Sorts a doctor's experience timeline most recent first.
 * Active roles (endYear === null) always appear at the top.
 */
export function sortDoctorExperience(history: DoctorExperienceItem[]): DoctorExperienceItem[] {
  return [...history].sort((a, b) => {
    const aCurrent = a.endYear === null;
    const bCurrent = b.endYear === null;
    if (aCurrent !== bCurrent) return aCurrent ? -1 : 1;
    const endDiff = (b.endYear ?? 9999) - (a.endYear ?? 9999);
    if (endDiff !== 0) return endDiff;
    return b.startYear - a.startYear;
  });
}

/**
 * Computes total merged years of experience from a doctor's career history
 * without double-counting overlapping intervals.
 */
export function computeDoctorTotalYears(
  history: DoctorExperienceItem[],
  currentYear = 2026,
  fallbackYears = 0,
): number {
  if (!history.length) return fallbackYears;
  const intervals = history
    .map((item) => {
      const start = Math.min(item.startYear, currentYear);
      const end = item.endYear === null ? currentYear : Math.min(Math.max(item.endYear, start), currentYear);
      return [start, end] as [number, number];
    })
    .sort((a, b) => a[0] - b[0]);

  const merged: [number, number][] = [];
  for (const [start, end] of intervals) {
    if (!merged.length || start > merged[merged.length - 1][1]) {
      merged.push([start, end]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], end);
    }
  }

  const total = merged.reduce((sum, [start, end]) => sum + Math.max(0, end - start), 0);
  return total > 0 ? total : fallbackYears;
}

export function validatePatientInput(input: PatientCreateInput): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!input.name.trim() || input.name.trim().length < 2) {
    errors.name = 'Enter the patient full name (at least 2 characters).';
  }
  if (!Number.isFinite(input.age) || input.age < 0 || input.age > 125) {
    errors.age = 'Age must be between 0 and 125.';
  }
  if (!input.phone.trim()) {
    errors.phone = 'Contact phone number is required.';
  }
  if (!input.departmentCode.trim()) {
    errors.departmentCode = 'Select a clinical department.';
  }
  if (!input.assignedDoctorId.trim()) {
    errors.assignedDoctorId = 'Assign an attending physician.';
  }
  if (!input.chiefPresentation.trim() || input.chiefPresentation.trim().length < 5) {
    errors.chiefPresentation = 'Provide chief complaint or presenting symptoms.';
  }
  if (!input.vitals.bp.trim()) {
    errors.bp = 'Blood pressure is required (e.g. 120/80).';
  }
  if (!Number.isFinite(input.vitals.hr) || input.vitals.hr < 25 || input.vitals.hr > 260) {
    errors.hr = 'Heart rate must be 25–260 bpm.';
  }
  if (!Number.isFinite(input.vitals.spo2) || input.vitals.spo2 < 50 || input.vitals.spo2 > 100) {
    errors.spo2 = 'SpO2 must be 50–100%.';
  }

  if (input.queueType === 'INPATIENT') {
    const ipd = input.inpatientDetails;
    if (!ipd?.plannedProcedure.trim()) {
      errors.plannedProcedure = 'Specify the planned operation, surgery, or procedure.';
    }
    if (!ipd?.admissionReason.trim()) {
      errors.admissionReason = 'Provide the reason for inpatient admission.';
    }
    if (!ipd?.wardPreference.trim()) {
      errors.wardPreference = 'Select a target ward or unit.';
    }
    if (!ipd || !Number.isFinite(ipd.estimatedStayDays) || ipd.estimatedStayDays < 1 || ipd.estimatedStayDays > 180) {
      errors.estimatedStayDays = 'Estimated stay must be at least 1 day.';
    }
  }

  return errors;
}

export function validateDoctorInput(doctor: Partial<DoctorProfile>): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!doctor.name?.trim() || doctor.name.trim().length < 3) {
    errors.name = 'Physician full name is required.';
  }
  if (!doctor.credentials?.trim()) {
    errors.credentials = 'Enter credentials or degrees (e.g. MD, FACS).';
  }
  if (!doctor.title?.trim()) {
    errors.title = 'Enter clinical role or title.';
  }
  if (!doctor.departmentCode?.trim()) {
    errors.departmentCode = 'Select a department.';
  }
  if (!doctor.licenseNumber?.trim()) {
    errors.licenseNumber = 'Medical license number is required.';
  }
  if (!doctor.bio?.trim() || doctor.bio.trim().length < 15) {
    errors.bio = 'Provide a short clinical biography (at least 15 characters).';
  }
  if (!doctor.qualifications || doctor.qualifications.length === 0) {
    errors.qualifications = 'Add at least one academic degree or qualification.';
  }
  return errors;
}

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportPatientsToCsv(
  patients: PatientRecord[],
  doctors: DoctorProfile[],
): string {
  const docMap = new Map(doctors.map((d) => [d.id, d]));
  const headers = [
    'Ticket',
    'Queue Type',
    'MRN',
    'Patient Name',
    'Returning',
    'Age',
    'Gender',
    'Department',
    'Attending Physician',
    'Physician Track',
    'Acuity',
    'AI Score',
    'Status',
    'Chief Presentation',
    'Planned Operation / Consultation Type',
    'Ward / Room',
    'BP',
    'HR',
    'SpO2',
    'Created At',
  ];

  const rows = patients.map((p) => {
    const doc = docMap.get(p.assignedDoctorId);
    const detail =
      p.queueType === 'INPATIENT'
        ? p.inpatientDetails?.plannedProcedure ?? ''
        : p.outpatientDetails
          ? getVisitTypeLabel(p.outpatientDetails.visitType)
          : '';
    const location =
      p.queueType === 'INPATIENT'
        ? [p.inpatientDetails?.wardPreference, p.inpatientDetails?.bedNumber, p.inpatientDetails?.orSuite]
            .filter(Boolean)
            .join(' / ')
        : p.outpatientDetails?.examRoom ?? p.seatLabel ?? '';

    return [
      p.ticketNumber,
      p.queueType === 'INPATIENT' ? 'Inpatient / Surgical' : 'Outpatient Consultation',
      p.mrn,
      p.name,
      p.returningPatient ? 'Yes' : 'No',
      p.age,
      p.gender,
      p.departmentCode,
      doc?.name ?? p.assignedDoctorId,
      doc ? getDoctorRoleShortLabel(doc.roleType) : '',
      getAcuityLabel(p.acuity),
      p.aiPriorityScore ?? '',
      getStatusLabel(p.status),
      p.chiefPresentation,
      detail,
      location,
      p.vitals.bp,
      `${p.vitals.hr} bpm`,
      `${p.vitals.spo2}%`,
      p.createdAt,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function formatWaitDuration(createdAtIso: string, nowMs = Date.now()): string {
  const diffMin = Math.max(0, Math.round((nowMs - new Date(createdAtIso).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}
