import crypto from 'node:crypto';
import type { Response } from 'express';
import { DepartmentModel, DoctorModel, PatientModel } from '../models/index.ts';
import {
  canPhysicianAccessPatient,
  getRequestActor,
  getStateScopeFromRequest,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  appendAuditEntry,
  extractSeatLabel,
  getPublicHospitalState,
  tryPromoteIntoVacatedSeatInDb,
} from '../services/hospitalStateService.ts';
import {
  canAddToQueue,
  convertPatientQueueType,
  filterDoctorsByQueueType,
  filterQueuePatients,
  findExistingPatientByName,
  generateNextMrn,
  generateNextTicket,
  isSeatedStatus,
  validatePatientInput,
} from '../../src/utils/queueLogic.ts';
import type {
  AcuityLevel,
  Department,
  DoctorProfile,
  PatientCreateInput,
  PatientRecord,
  PatientStatus,
  QueueType,
} from '../../src/types/medflow.ts';

const RETURNING_PATIENT_MESSAGE = 'Already registered, only adding to the queue';

export async function listPatients(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const requestedDept = req.query.departmentCode
    ? String(req.query.departmentCode).toUpperCase()
    : 'ALL';

  if (
    req.auth?.role === 'PHYSICIAN' &&
    requestedDept !== 'ALL' &&
    req.auth.departmentCode &&
    requestedDept !== req.auth.departmentCode
  ) {
    res.status(403).json({
      error: `Access denied: you are only authorized for department ${req.auth.departmentCode}.`,
    });
    return;
  }

  const dbFilter: Record<string, unknown> = { hospitalId };
  if (req.auth?.role === 'PHYSICIAN') {
    const orClauses: Array<Record<string, unknown>> = [];
    if (req.auth.departmentCode) {
      orClauses.push({ departmentCode: req.auth.departmentCode });
    }
    if (req.auth.doctorId) {
      orClauses.push({ assignedDoctorId: req.auth.doctorId });
    }
    if (orClauses.length > 0) {
      dbFilter.$or = orClauses;
    }
  }

  const rawPatients = await PatientModel.find(dbFilter)
    .sort({ createdAt: -1 })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  const patients = rawPatients as unknown as PatientRecord[];
  const filtered = filterQueuePatients(patients, {
    queueType: (req.query.queueType as QueueType | 'ALL' | undefined) ?? 'ALL',
    departmentCode: requestedDept,
    doctorId: req.query.doctorId ? String(req.query.doctorId) : 'ALL',
    acuity: (req.query.acuity as AcuityLevel | 'ALL' | undefined) ?? 'ALL',
    search: req.query.search ? String(req.query.search) : '',
    includeCompleted: req.query.includeCompleted === 'true',
    onlyCompleted: req.query.onlyCompleted === 'true',
    includeWaitlisted: req.query.includeWaitlisted === 'true',
    onlyWaitlisted: req.query.onlyWaitlisted === 'true',
  });

  const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : null;
  const result = statusFilter ? filtered.filter((p) => p.status === statusFilter) : filtered;

  res.json({ patients: result, total: result.length });
}

export async function getPatientById(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const patient = await PatientModel.findOne({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  if (!patient) {
    res.status(404).json({ error: 'Patient record not found.' });
    return;
  }

  if (req.auth && !canPhysicianAccessPatient(req.auth, patient)) {
    res.status(403).json({
      error: `Access denied: you are not authorized to access ${patient.departmentCode} patient records.`,
    });
    return;
  }

  res.json({ patient });
}

export async function createPatient(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const input = req.body as PatientCreateInput;
  const errors = validatePatientInput(input);
  if (Object.keys(errors).length > 0) {
    res.status(400).json({ error: 'Please fix the highlighted intake fields.', errors });
    return;
  }

  const [deptDoc, existingPatientsRaw] = await Promise.all([
    DepartmentModel.findOne({ hospitalId, code: input.departmentCode.toUpperCase() })
      .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
      .lean(),
    PatientModel.find({ hospitalId }).select({ _id: 0, hospitalId: 0 }).lean(),
  ]);

  if (!deptDoc) {
    res.status(400).json({ error: 'Selected clinical department does not exist.' });
    return;
  }

  const dept = deptDoc as unknown as Department;
  const allPatients = existingPatientsRaw as unknown as PatientRecord[];

  // Returning patient check: reuse MRN, never create duplicate registration
  const existingHit = findExistingPatientByName(allPatients, input.name);
  const isReturning = Boolean(existingHit);
  const mrn = existingHit ? existingHit.existing.mrn : generateNextMrn(allPatients);
  const visitNumber = existingHit ? existingHit.priorVisits + 1 : 1;

  // Capacity check: when full and no emergency override, route to priority WAITLISTED instead of blocking
  const quota = canAddToQueue(dept, allPatients, input.queueType);
  const shouldWaitlist = !quota.allowed && !input.emergencyOverride;
  if (shouldWaitlist && input.allowWaitlist === false) {
    const queueLabel =
      input.queueType === 'INPATIENT' ? 'Inpatient / Surgical' : 'Outpatient Consultation';
    res.status(409).json({
      error: `${dept.name} ${queueLabel} queue is at full capacity (${quota.active}/${quota.quota}).`,
      quotaFull: true,
    });
    return;
  }

  const now = new Date().toISOString();
  const ticketNumber = generateNextTicket(allPatients, dept.code, input.queueType);
  const seatLabel = shouldWaitlist
    ? undefined
    : input.queueType === 'INPATIENT'
      ? input.inpatientDetails?.bedNumber?.trim() || `${dept.code}-BED-${quota.active + 1}`
      : input.outpatientDetails?.examRoom?.trim() || `Seat ${dept.code}-${quota.active + 1}`;

  const record: PatientRecord = {
    id: `pat-${crypto.randomBytes(4).toString('hex')}`,
    ticketNumber,
    mrn,
    name: input.name.trim(),
    age: Number(input.age),
    gender: input.gender,
    phone: input.phone.trim(),
    returningPatient: isReturning,
    visitNumber,
    queueType: input.queueType,
    departmentCode: dept.code,
    assignedDoctorId: input.assignedDoctorId,
    acuity: input.acuity,
    status: shouldWaitlist ? 'WAITLISTED' : 'WAITING',
    ...(seatLabel ? { seatLabel } : {}),
    ...(typeof input.aiPriorityScore === 'number' && Number.isFinite(input.aiPriorityScore)
      ? {
          aiPriorityScore: Math.max(1, Math.min(100, Math.round(input.aiPriorityScore))),
          aiEvaluatedAt: now,
        }
      : {}),
    ...(input.aiPriorityReason?.trim() ? { aiPriorityReason: input.aiPriorityReason.trim() } : {}),
    chiefPresentation: input.chiefPresentation.trim(),
    vitals: {
      bp: input.vitals.bp.trim(),
      hr: Number(input.vitals.hr),
      spo2: Number(input.vitals.spo2),
      tempC: Number(input.vitals.tempC || 36.8),
    },
    allergies: input.allergies?.trim() || 'None known',
    clinicalNotes: isReturning
      ? `[Returning patient · Visit #${visitNumber}] ${RETURNING_PATIENT_MESSAGE} (MRN ${mrn}).`
      : '',
    ...(input.queueType === 'OUTPATIENT' && input.outpatientDetails
      ? {
          outpatientDetails: {
            ...input.outpatientDetails,
            examRoom: seatLabel ?? input.outpatientDetails.examRoom,
          },
        }
      : {}),
    ...(input.queueType === 'INPATIENT' && input.inpatientDetails
      ? {
          inpatientDetails: {
            ...input.inpatientDetails,
            bedNumber: seatLabel ?? input.inpatientDetails.bedNumber,
          },
        }
      : {}),
    createdAt: now,
    updatedAt: now,
  };

  await PatientModel.create({
    hospitalId,
    ...record,
  });

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    shouldWaitlist
      ? 'Added to Priority Waitlist'
      : isReturning
        ? 'Returning Patient Queued'
        : input.queueType === 'INPATIENT'
          ? 'Admitted to Inpatient Queue'
          : 'Registered Outpatient Consult',
    `${record.ticketNumber} · ${record.name}`,
    `${isReturning ? `${RETURNING_PATIENT_MESSAGE} (MRN ${mrn}). ` : ''}${
      shouldWaitlist
        ? `Capacity full (${quota.active}/${quota.quota}) — queued on ${dept.name} priority waitlist · Acuity: ${record.acuity}`
        : input.queueType === 'INPATIENT'
          ? `Procedure: ${record.inpatientDetails?.plannedProcedure ?? 'Admission'} (${seatLabel})`
          : `Department: ${dept.name} · ${seatLabel} · Acuity: ${record.acuity}`
    }`,
    record.queueType,
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.status(201).json({
    patient: record,
    waitlisted: shouldWaitlist,
    returningPatient: isReturning,
    returningMessage: isReturning ? RETURNING_PATIENT_MESSAGE : undefined,
    state,
  });
}

export async function completePatient(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const existingDoc = await PatientModel.findOne({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  if (!existingDoc) {
    res.status(404).json({ error: 'Patient record not found.' });
    return;
  }

  const existing = existingDoc as unknown as PatientRecord;
  if (req.auth && !canPhysicianAccessPatient(req.auth, existing)) {
    res.status(403).json({
      error: `Access denied: you are not authorized to modify ${existing.departmentCode} patient records.`,
    });
    return;
  }
  const wasSeated = isSeatedStatus(existing.status);
  const now = new Date().toISOString();
  const body = req.body ?? {};

  const diagnosis =
    body.diagnosis !== undefined ? String(body.diagnosis) : existing.diagnosis;
  const dischargePlan =
    body.dischargePlan !== undefined
      ? String(body.dischargePlan)
      : existing.dischargePlan || 'Cleared and sent home from queue.';

  const updatedDoc = await PatientModel.findOneAndUpdate(
    { hospitalId, id: existing.id },
    {
      $set: {
        status: 'COMPLETED',
        ...(diagnosis !== undefined ? { diagnosis } : {}),
        dischargePlan,
        updatedAt: now,
        completedAt: now,
      },
    },
    { new: true },
  )
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  const updated = updatedDoc as unknown as PatientRecord;

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Completed & Sent Home',
    `${updated.ticketNumber} · ${updated.name}`,
    `Vacated ${extractSeatLabel(existing) ?? 'queue slot'} in ${existing.departmentCode}.`,
    updated.queueType,
  );

  const promo = wasSeated
    ? await tryPromoteIntoVacatedSeatInDb(
        hospitalId,
        existing.departmentCode,
        existing.queueType,
        existing,
        now,
        actor,
        role,
      )
    : { promotedPatient: null, promotionEvent: null };

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({
    patient: updated,
    promotedPatient: promo.promotedPatient,
    promotionEvent: promo.promotionEvent,
    state,
  });
}

export async function updatePatient(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const existingDoc = await PatientModel.findOne({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  if (!existingDoc) {
    res.status(404).json({ error: 'Patient record not found.' });
    return;
  }

  const existing = existingDoc as unknown as PatientRecord;
  if (req.auth && !canPhysicianAccessPatient(req.auth, existing)) {
    res.status(403).json({
      error: `Access denied: you are not authorized to modify ${existing.departmentCode} patient records.`,
    });
    return;
  }
  const wasSeated = isSeatedStatus(existing.status);
  const body = req.body ?? {};
  const now = new Date().toISOString();
  const nextStatus = (body.status as PatientStatus | undefined) ?? existing.status;

  const nextCompletedAt =
    nextStatus === 'COMPLETED'
      ? existing.completedAt ?? now
      : body.status
        ? undefined
        : existing.completedAt;

  const setFields: Record<string, unknown> = {
    acuity: body.acuity ?? existing.acuity,
    status: nextStatus,
    seatLabel: body.seatLabel !== undefined ? String(body.seatLabel) : existing.seatLabel,
    chiefPresentation:
      body.chiefPresentation !== undefined
        ? String(body.chiefPresentation)
        : existing.chiefPresentation,
    vitals: body.vitals ? { ...existing.vitals, ...body.vitals } : existing.vitals,
    allergies: body.allergies !== undefined ? String(body.allergies) : existing.allergies,
    clinicalNotes:
      body.clinicalNotes !== undefined ? String(body.clinicalNotes) : existing.clinicalNotes,
    diagnosis: body.diagnosis !== undefined ? String(body.diagnosis) : existing.diagnosis,
    dischargePlan:
      body.dischargePlan !== undefined ? String(body.dischargePlan) : existing.dischargePlan,
    assignedDoctorId: body.assignedDoctorId ?? existing.assignedDoctorId,
    updatedAt: now,
  };

  if (body.outpatientDetails) {
    setFields.outpatientDetails = {
      ...(existing.outpatientDetails ?? {
        visitType: 'INITIAL_CONSULT',
        referralSource: 'Direct',
        estimatedDurationMin: 20,
      }),
      ...body.outpatientDetails,
    };
  }

  if (body.inpatientDetails) {
    setFields.inpatientDetails = {
      ...(existing.inpatientDetails ?? {
        category: 'OPERATION',
        plannedProcedure: '',
        admissionReason: '',
        wardPreference: '',
        anesthesiaType: 'General',
        estimatedStayDays: 1,
        fastingConfirmed: false,
        preOpCleared: false,
      }),
      ...body.inpatientDetails,
    };
  }

  const updateQuery: Record<string, unknown> = { $set: setFields };
  if (nextCompletedAt !== undefined) {
    setFields.completedAt = nextCompletedAt;
  } else if (body.status && existing.completedAt) {
    updateQuery.$unset = { completedAt: '' };
  }

  const updatedDoc = await PatientModel.findOneAndUpdate(
    { hospitalId, id: existing.id },
    updateQuery,
    { new: true },
  )
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  const updated = updatedDoc as unknown as PatientRecord;

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    body.auditAction ??
      (body.status && body.status !== existing.status
        ? `Status → ${body.status}`
        : 'Updated Patient Chart'),
    `${updated.ticketNumber} · ${updated.name}`,
    body.auditDetails ?? `Acuity: ${updated.acuity} · Status: ${updated.status}`,
    updated.queueType,
  );

  const promo =
    wasSeated && nextStatus === 'COMPLETED'
      ? await tryPromoteIntoVacatedSeatInDb(
          hospitalId,
          existing.departmentCode,
          existing.queueType,
          existing,
          now,
          actor,
          role,
        )
      : { promotedPatient: null, promotionEvent: null };

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({
    patient: updated,
    promotedPatient: promo.promotedPatient,
    promotionEvent: promo.promotionEvent,
    state,
  });
}

export async function convertPatientQueue(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const existingDoc = await PatientModel.findOne({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  if (!existingDoc) {
    res.status(404).json({ error: 'Patient record not found.' });
    return;
  }

  const existing = existingDoc as unknown as PatientRecord;
  if (req.auth && !canPhysicianAccessPatient(req.auth, existing)) {
    res.status(403).json({
      error: `Access denied: you are not authorized to modify ${existing.departmentCode} patient records.`,
    });
    return;
  }
  const wasSeated = isSeatedStatus(existing.status);
  const oldQueueType = existing.queueType;
  const targetType = req.body?.targetType as QueueType;
  if (targetType !== 'INPATIENT' && targetType !== 'OUTPATIENT') {
    res.status(400).json({ error: 'Invalid target queue type.' });
    return;
  }

  const [deptDoc, allPatientsRaw, doctorsRaw] = await Promise.all([
    DepartmentModel.findOne({ hospitalId, code: existing.departmentCode })
      .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
      .lean(),
    PatientModel.find({ hospitalId }).select({ _id: 0, hospitalId: 0 }).lean(),
    DoctorModel.find({ hospitalId }).select({ _id: 0, hospitalId: 0 }).lean(),
  ]);

  const dept = deptDoc as unknown as Department | null;
  const allPatients = allPatientsRaw as unknown as PatientRecord[];
  const doctors = doctorsRaw as unknown as DoctorProfile[];

  let waitlistTarget = false;
  if (dept && !req.body?.emergencyOverride) {
    const check = canAddToQueue(dept, allPatients, targetType, existing.id);
    if (!check.allowed) {
      if (req.body?.allowWaitlist === false) {
        const label =
          targetType === 'INPATIENT' ? 'Inpatient / Surgical' : 'Outpatient Consultation';
        res.status(409).json({
          error: `${dept.name} ${label} queue is full (${check.active}/${check.quota}).`,
          quotaFull: true,
        });
        return;
      }
      waitlistTarget = true;
    }
  }

  let targetDoctorId: string | undefined = req.body?.assignedDoctorId;
  if (!targetDoctorId) {
    const { primary, fallback } = filterDoctorsByQueueType(
      doctors,
      existing.departmentCode,
      targetType,
    );
    targetDoctorId = primary[0]?.id ?? fallback[0]?.id ?? existing.assignedDoctorId;
  }

  const now = new Date().toISOString();
  const converted = convertPatientQueueType(existing, allPatients, targetType, now, {
    inpatientDetails: req.body?.inpatientDetails,
    outpatientDetails: req.body?.outpatientDetails,
    assignedDoctorId: targetDoctorId,
    note: req.body?.note,
    waitlistIfFull: waitlistTarget,
  });

  await PatientModel.findOneAndUpdate(
    { hospitalId, id: existing.id },
    {
      $set: {
        previousTicket: converted.previousTicket,
        ticketNumber: converted.ticketNumber,
        queueType: converted.queueType,
        status: converted.status,
        assignedDoctorId: converted.assignedDoctorId,
        clinicalNotes: converted.clinicalNotes,
        updatedAt: converted.updatedAt,
        ...(converted.inpatientDetails ? { inpatientDetails: converted.inpatientDetails } : {}),
        ...(converted.outpatientDetails ? { outpatientDetails: converted.outpatientDetails } : {}),
      },
    },
    { new: true },
  );

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    targetType === 'INPATIENT' ? 'Escalated OPD → Inpatient Queue' : 'Moved IPD → Outpatient Queue',
    `${existing.ticketNumber} → ${converted.ticketNumber} · ${converted.name}`,
    `${
      waitlistTarget ? 'Placed on destination priority waitlist (capacity full). ' : ''
    }${
      targetType === 'INPATIENT'
        ? `Admitted for: ${converted.inpatientDetails?.plannedProcedure ?? 'Inpatient care'}`
        : 'Reclassified to outpatient consultation queue.'
    }`,
    targetType,
  );

  const promo =
    wasSeated && oldQueueType !== targetType
      ? await tryPromoteIntoVacatedSeatInDb(
          hospitalId,
          existing.departmentCode,
          oldQueueType,
          existing,
          now,
          actor,
          role,
          `Auto-seated after ${existing.ticketNumber} (${existing.name}) transferred to ${targetType === 'INPATIENT' ? 'Inpatient' : 'Outpatient'} queue.`,
        )
      : { promotedPatient: null, promotionEvent: null };

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({
    patient: converted,
    waitlisted: waitlistTarget,
    promotedPatient: promo.promotedPatient,
    promotionEvent: promo.promotionEvent,
    state,
  });
}

export async function transferPatient(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const existingDoc = await PatientModel.findOne({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  if (!existingDoc) {
    res.status(404).json({ error: 'Patient record not found.' });
    return;
  }

  const existing = existingDoc as unknown as PatientRecord;
  if (req.auth && !canPhysicianAccessPatient(req.auth, existing)) {
    res.status(403).json({
      error: `Access denied: you are not authorized to modify ${existing.departmentCode} patient records.`,
    });
    return;
  }
  const wasSeated = isSeatedStatus(existing.status);
  const oldDeptCode = existing.departmentCode;
  const targetDeptCode = String(
    req.body?.departmentCode ?? existing.departmentCode,
  ).toUpperCase();
  const targetDoctorId = String(req.body?.assignedDoctorId ?? existing.assignedDoctorId);

  const [deptDoc, allPatientsRaw, targetDoctorDoc] = await Promise.all([
    DepartmentModel.findOne({ hospitalId, code: targetDeptCode })
      .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
      .lean(),
    PatientModel.find({ hospitalId }).select({ _id: 0, hospitalId: 0 }).lean(),
    DoctorModel.findOne({ hospitalId, id: targetDoctorId }).select({ name: 1 }).lean(),
  ]);

  if (!deptDoc) {
    res.status(400).json({ error: 'Target department not found.' });
    return;
  }

  const dept = deptDoc as unknown as Department;
  const allPatients = allPatientsRaw as unknown as PatientRecord[];

  let waitlistTarget = false;
  if (targetDeptCode !== existing.departmentCode && !req.body?.emergencyOverride) {
    const check = canAddToQueue(dept, allPatients, existing.queueType, existing.id);
    if (!check.allowed) {
      if (req.body?.allowWaitlist === false) {
        res.status(409).json({
          error: `${dept.name} queue is full (${check.active}/${check.quota}).`,
          quotaFull: true,
        });
        return;
      }
      waitlistTarget = true;
    }
  }

  const now = new Date().toISOString();
  const newTicket =
    targetDeptCode !== existing.departmentCode
      ? generateNextTicket(allPatients, targetDeptCode, existing.queueType)
      : existing.ticketNumber;

  const previousTicket =
    targetDeptCode !== existing.departmentCode ? existing.ticketNumber : existing.previousTicket;
  const nextStatus = waitlistTarget ? 'WAITLISTED' : existing.status;

  const updatedDoc = await PatientModel.findOneAndUpdate(
    { hospitalId, id: existing.id },
    {
      $set: {
        ...(previousTicket !== undefined ? { previousTicket } : {}),
        ticketNumber: newTicket,
        departmentCode: targetDeptCode,
        assignedDoctorId: targetDoctorId,
        status: nextStatus,
        updatedAt: now,
      },
    },
    { new: true },
  )
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  const updated = updatedDoc as unknown as PatientRecord;

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Transferred Patient',
    `${updated.ticketNumber} · ${updated.name}`,
    `Assigned to ${dept.name} · ${targetDoctorDoc?.name ?? targetDoctorId}${waitlistTarget ? ' (waitlisted)' : ''}`,
    updated.queueType,
  );

  const promo =
    wasSeated && oldDeptCode !== targetDeptCode
      ? await tryPromoteIntoVacatedSeatInDb(
          hospitalId,
          oldDeptCode,
          existing.queueType,
          existing,
          now,
          actor,
          role,
          `Auto-seated after ${existing.ticketNumber} (${existing.name}) transferred to ${dept.name}.`,
        )
      : { promotedPatient: null, promotionEvent: null };

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({
    patient: updated,
    waitlisted: waitlistTarget,
    promotedPatient: promo.promotedPatient,
    promotionEvent: promo.promotionEvent,
    state,
  });
}

export async function deletePatient(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const existingDoc = await PatientModel.findOneAndDelete({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  if (!existingDoc) {
    res.status(404).json({ error: 'Patient record not found.' });
    return;
  }

  const existing = existingDoc as unknown as PatientRecord;
  const now = new Date().toISOString();

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Removed Patient Record',
    `${existing.ticketNumber} · ${existing.name}`,
    `Removed from ${existing.departmentCode} (${existing.queueType}).`,
    existing.queueType,
  );

  const promo = isSeatedStatus(existing.status)
    ? await tryPromoteIntoVacatedSeatInDb(
        hospitalId,
        existing.departmentCode,
        existing.queueType,
        existing,
        now,
        actor,
        role,
      )
    : { promotedPatient: null, promotionEvent: null };

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({
    deleted: true,
    id: existing.id,
    promotedPatient: promo.promotedPatient,
    promotionEvent: promo.promotionEvent,
    state,
  });
}

