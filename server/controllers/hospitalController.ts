import crypto from 'node:crypto';
import type { Response } from 'express';
import {
  AuditLogModel,
  DepartmentModel,
  DoctorModel,
  PatientModel,
  PromotionEventModel,
} from '../models/index.ts';
import { getDatabaseStatus } from '../config/db.ts';
import { getRequestActor, getStateScopeFromRequest, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  appendAuditEntry,
  getPublicHospitalState,
  resetTenantToSeedInDb,
} from '../services/hospitalStateService.ts';
import {
  canAddToQueue,
  filterDoctorsByQueueType,
  generateNextMrn,
  generateNextTicket,
} from '../../src/utils/queueLogic.ts';
import { SAMPLE_BATCH_PATIENTS } from '../../src/data/seedData.ts';
import type { Department, DoctorProfile, PatientRecord } from '../../src/types/medflow.ts';

export async function getHealth(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const database = getDatabaseStatus();
  res.status(database.connected ? 200 : 503).json({
    ok: database.connected,
    database,
    timestamp: new Date().toISOString(),
  });
}

export async function getHospitalState(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  if (!state) {
    res.status(404).json({ error: 'Hospital tenant not found.' });
    return;
  }
  res.json(state);
}

export async function loadSampleBatch(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const [departmentsRaw, doctorsRaw, patientsRaw] = await Promise.all([
    DepartmentModel.find({ hospitalId }).lean(),
    DoctorModel.find({ hospitalId }).lean(),
    PatientModel.find({ hospitalId }).lean(),
  ]);

  if (departmentsRaw.length === 0) {
    res.status(404).json({ error: 'Hospital tenant or departments not found.' });
    return;
  }

  const departments = departmentsRaw as unknown as Department[];
  const doctors = doctorsRaw as unknown as DoctorProfile[];
  const workingPatients = (patientsRaw as unknown as PatientRecord[]).map((p) => ({ ...p }));

  const now = new Date().toISOString();
  const toInsert: Array<PatientRecord & { hospitalId: string }> = [];
  let added = 0;
  let waitlistedCount = 0;

  for (const template of SAMPLE_BATCH_PATIENTS) {
    const dept = departments.find((d) => d.code === template.departmentCode);
    if (!dept) continue;

    const { primary, fallback } = filterDoctorsByQueueType(
      doctors,
      template.departmentCode,
      template.queueType,
    );
    const doc =
      doctors.find((d) => d.id === template.assignedDoctorId) ??
      primary[0] ??
      fallback[0] ??
      doctors[0];
    if (!doc) continue;

    const quota = canAddToQueue(dept, workingPatients, template.queueType);
    const shouldWaitlist = !quota.allowed;
    if (shouldWaitlist) waitlistedCount++;

    const rec: PatientRecord = {
      ...template,
      id: `pat-${crypto.randomBytes(4).toString('hex')}`,
      ticketNumber: generateNextTicket(workingPatients, template.departmentCode, template.queueType),
      mrn: generateNextMrn(workingPatients),
      assignedDoctorId: doc.id,
      status: shouldWaitlist ? 'WAITLISTED' : 'WAITING',
      seatLabel: shouldWaitlist
        ? undefined
        : template.queueType === 'INPATIENT'
          ? `${dept.code}-BED-${quota.active + 1}`
          : `Seat ${dept.code}-${quota.active + 1}`,
      createdAt: now,
      updatedAt: now,
    };

    workingPatients.unshift(rec);
    toInsert.push({ hospitalId, ...rec });
    added++;
  }

  if (toInsert.length > 0) {
    await PatientModel.insertMany(toInsert);
  }

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Loaded Sample Patient Batch',
    `${added} records`,
    `Added mixed outpatient & inpatient cases (${waitlistedCount} routed to priority waitlist).`,
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({ added, waitlisted: waitlistedCount, state });
}

export async function resetDemo(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const state = await resetTenantToSeedInDb(hospitalId);
  if (!state) {
    res.status(404).json({ error: 'Hospital tenant seed template not found.' });
    return;
  }
  res.json({ state });
}

export async function listAuditLogs(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const filter: Record<string, unknown> = { hospitalId };
  if (req.query.role) {
    filter.role = String(req.query.role).toUpperCase();
  }
  if (req.query.queueType) {
    filter.queueType = String(req.query.queueType).toUpperCase();
  }
  const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 120)));

  const logs = await AuditLogModel.find(filter)
    .sort({ timestamp: -1 })
    .limit(limit)
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  res.json({ auditLog: logs });
}

export async function listPromotions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 10)));

  const recentPromotions = await PromotionEventModel.find({ hospitalId })
    .sort({ promotedAt: -1 })
    .limit(limit)
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  res.json({ recentPromotions });
}

