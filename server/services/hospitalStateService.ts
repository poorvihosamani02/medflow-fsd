import crypto from 'node:crypto';
import {
  AuditLogModel,
  DepartmentModel,
  DoctorModel,
  HospitalModel,
  PatientModel,
  PromotionEventModel,
  ResourceModel,
  UserModel,
} from '../models/index.ts';
import {
  promoteHighestPriorityWaitlisted,
} from '../../src/utils/queueLogic.ts';
import { createSeedTenants } from '../../src/data/seedData.ts';
import { hashPasswordSafe, seedUsersForTenantInDb } from './userSeedService.ts';

export function extractSeatLabel(patient: PatientRecord): string | undefined {
  if (patient.seatLabel) return patient.seatLabel;
  if (patient.queueType === 'INPATIENT') {
    return patient.inpatientDetails?.bedNumber || patient.inpatientDetails?.orSuite;
  }
  return patient.outpatientDetails?.examRoom;
}
import type {
  AiQueueAnalysis,
  AuditEntry,
  Department,
  DoctorProfile,
  HospitalResource,
  HospitalTenant,
  PatientRecord,
  PromotionEvent,
  QueueType,
  UserRole,
} from '../../src/types/medflow.ts';

export type PublicHospitalState = Omit<HospitalTenant, 'staffPasscode' | 'adminPasscode'>;

export interface TenantHydrationResult {
  id: string;
  name: string;
  city: string;
  departments: Department[];
  doctors: DoctorProfile[];
  patients: PatientRecord[];
  resources: HospitalResource[];
  auditLog: AuditEntry[];
  recentPromotions: PromotionEvent[];
  lastAiAnalysis: AiQueueAnalysis | null;
}

function stripMongoInternalFields<T extends Record<string, unknown>>(
  doc: T,
  omitKeys: string[] = [],
): Omit<T, '_id' | '__v' | 'createdAt' | 'updatedAt' | 'hospitalId'> {
  const clone: Record<string, unknown> = { ...doc };
  delete clone._id;
  delete clone.__v;
  for (const key of omitKeys) {
    delete clone[key];
  }
  return clone as Omit<T, '_id' | '__v' | 'createdAt' | 'updatedAt' | 'hospitalId'>;
}

export function normalizeHospitalId(raw: string | undefined | null): string {
  return (raw ?? 'HOSP-701').trim().toUpperCase();
}

export interface StateAccessScope {
  role: UserRole;
  departmentCode?: string;
  doctorId?: string;
}

export async function getPublicHospitalState(
  hospitalIdRaw: string | undefined | null,
  scope?: StateAccessScope,
): Promise<PublicHospitalState | null> {
  const hospitalId = normalizeHospitalId(hospitalIdRaw);
  const hospital = await HospitalModel.findOne({ id: hospitalId }).lean();
  if (!hospital) return null;

  const patientFilter: Record<string, unknown> = { hospitalId };
  if (scope?.role === 'PHYSICIAN') {
    const orClauses: Array<Record<string, unknown>> = [];
    if (scope.departmentCode) {
      orClauses.push({ departmentCode: scope.departmentCode.toUpperCase() });
    }
    if (scope.doctorId) {
      orClauses.push({ assignedDoctorId: scope.doctorId });
    }
    if (orClauses.length > 0) {
      patientFilter.$or = orClauses;
    }
  }

  const includeAudit = !scope || scope.role === 'ADMIN';

  const [departments, doctors, patients, resources, auditLog, recentPromotions] =
    await Promise.all([
      DepartmentModel.find({ hospitalId }).lean(),
      DoctorModel.find({ hospitalId }).lean(),
      PatientModel.find(patientFilter).sort({ createdAt: -1 }).lean(),
      ResourceModel.find({ hospitalId }).lean(),
      includeAudit
        ? AuditLogModel.find({ hospitalId }).sort({ timestamp: -1 }).limit(120).lean()
        : Promise.resolve([]),
      PromotionEventModel.find({ hospitalId }).sort({ promotedAt: -1 }).limit(10).lean(),
    ]);

  return {
    id: hospital.id,
    name: hospital.name,
    city: hospital.city,
    departments: departments.map((d) =>
      stripMongoInternalFields(d as Record<string, unknown>, ['hospitalId', 'createdAt', 'updatedAt']) as unknown as Department,
    ),
    doctors: doctors.map((d) =>
      stripMongoInternalFields(d as Record<string, unknown>, ['hospitalId', 'createdAt', 'updatedAt']) as unknown as DoctorProfile,
    ),
    patients: patients.map((p) =>
      stripMongoInternalFields(p as Record<string, unknown>, ['hospitalId']) as unknown as PatientRecord,
    ),
    resources: resources.map((r) =>
      stripMongoInternalFields(r as Record<string, unknown>, ['hospitalId', 'createdAt', 'updatedAt']) as unknown as HospitalResource,
    ),
    auditLog: auditLog.map((a) =>
      stripMongoInternalFields(a as Record<string, unknown>, ['hospitalId']) as unknown as AuditEntry,
    ),
    recentPromotions: recentPromotions.map((p) =>
      stripMongoInternalFields(p as Record<string, unknown>, ['hospitalId']) as unknown as PromotionEvent,
    ),
    lastAiAnalysis: (hospital.lastAiAnalysis as AiQueueAnalysis | null) ?? null,
  };
}

export async function appendAuditEntry(
  hospitalId: string,
  actor: string,
  role: UserRole,
  action: string,
  target: string,
  details: string,
  queueType?: QueueType,
): Promise<AuditEntry> {
  const entry: AuditEntry = {
    id: `aud-${crypto.randomBytes(4).toString('hex')}`,
    timestamp: new Date().toISOString(),
    actor: actor || 'Clinical Staff',
    role,
    action,
    target,
    details,
    ...(queueType ? { queueType } : {}),
  };

  await AuditLogModel.create({
    hospitalId,
    ...entry,
  });

  // Cap audit history per hospital at 200 most recent entries to match existing behavior
  const overflow = await AuditLogModel.find({ hospitalId })
    .sort({ timestamp: -1 })
    .skip(200)
    .select({ id: 1 })
    .lean();
  if (overflow.length > 0) {
    await AuditLogModel.deleteMany({
      hospitalId,
      id: { $in: overflow.map((o) => o.id) },
    });
  }

  return entry;
}

export async function tryPromoteIntoVacatedSeatInDb(
  hospitalId: string,
  departmentCode: string,
  queueType: QueueType,
  vacatedBy: PatientRecord,
  nowIso: string,
  actor: string,
  role: UserRole,
  reasonLabel?: string,
): Promise<{ promotedPatient: PatientRecord | null; promotionEvent: PromotionEvent | null }> {
  const deptDoc = await DepartmentModel.findOne({ hospitalId, code: departmentCode }).lean();
  if (!deptDoc) return { promotedPatient: null, promotionEvent: null };

  const dept = stripMongoInternalFields(deptDoc as Record<string, unknown>, [
    'hospitalId',
    'createdAt',
    'updatedAt',
  ]) as unknown as Department;

  const patientDocs = await PatientModel.find({
    hospitalId,
    departmentCode,
    queueType,
    status: { $ne: 'COMPLETED' },
  }).lean();

  const patients = patientDocs.map((p) =>
    stripMongoInternalFields(p as Record<string, unknown>, ['hospitalId']) as unknown as PatientRecord,
  );

  const vacatedSeat = extractSeatLabel(vacatedBy);
  const { promoted } = promoteHighestPriorityWaitlisted(
    patients,
    dept,
    queueType,
    nowIso,
    vacatedSeat,
  );

  if (!promoted) return { promotedPatient: null, promotionEvent: null };

  await PatientModel.findOneAndUpdate(
    { hospitalId, id: promoted.id },
    {
      $set: {
        status: promoted.status,
        seatLabel: promoted.seatLabel,
        promotedFromWaitlistAt: promoted.promotedFromWaitlistAt,
        updatedAt: promoted.updatedAt,
        clinicalNotes: promoted.clinicalNotes,
        ...(promoted.outpatientDetails ? { outpatientDetails: promoted.outpatientDetails } : {}),
        ...(promoted.inpatientDetails ? { inpatientDetails: promoted.inpatientDetails } : {}),
      },
    },
    { new: true },
  );

  const assignedDoc = await DoctorModel.findOne({
    hospitalId,
    id: promoted.assignedDoctorId,
  })
    .select({ name: 1 })
    .lean();

  const event: PromotionEvent = {
    id: `promo-${crypto.randomBytes(4).toString('hex')}`,
    promotedAt: nowIso,
    patientId: promoted.id,
    ticketNumber: promoted.ticketNumber,
    patientName: promoted.name,
    mrn: promoted.mrn,
    acuity: promoted.acuity,
    ...(promoted.aiPriorityScore !== undefined ? { aiPriorityScore: promoted.aiPriorityScore } : {}),
    queueType: promoted.queueType,
    departmentCode: dept.code,
    departmentName: dept.name,
    assignedDoctorName: assignedDoc ? assignedDoc.name : promoted.assignedDoctorId,
    seatLabel: promoted.seatLabel,
    vacatedByName: vacatedBy.name,
    vacatedByTicket: vacatedBy.ticketNumber,
    reason:
      reasonLabel ||
      `Highest-priority ${promoted.acuity} patient auto-seated after ${vacatedBy.ticketNumber} (${vacatedBy.name}) cleared ${promoted.seatLabel ?? 'seat'}.`,
  };

  await PromotionEventModel.create({
    hospitalId,
    ...event,
  });

  // Cap promotion events to 10 most recent per hospital
  const promoOverflow = await PromotionEventModel.find({ hospitalId })
    .sort({ promotedAt: -1 })
    .skip(10)
    .select({ id: 1 })
    .lean();
  if (promoOverflow.length > 0) {
    await PromotionEventModel.deleteMany({
      hospitalId,
      id: { $in: promoOverflow.map((o) => o.id) },
    });
  }

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Auto-Promoted from Priority Waitlist',
    `${promoted.ticketNumber} · ${promoted.name}`,
    `Moved into ${promoted.seatLabel ?? 'first vacant seat'} (${dept.name} ${queueType === 'INPATIENT' ? 'IPD' : 'OPD'}) · Acuity: ${promoted.acuity}${promoted.aiPriorityScore ? ` · AI Score ${promoted.aiPriorityScore}` : ''}`,
    queueType,
  );

  return { promotedPatient: promoted, promotionEvent: event };
}

export async function resetTenantToSeedInDb(hospitalIdRaw: string): Promise<PublicHospitalState | null> {
  const hospitalId = normalizeHospitalId(hospitalIdRaw);
  const freshMap = createSeedTenants();
  const seed = freshMap[hospitalId];
  if (!seed) return null;

  const [staffPasscodeHash, adminPasscodeHash] = await Promise.all([
    hashPasswordSafe(seed.staffPasscode),
    hashPasswordSafe(seed.adminPasscode),
  ]);

  await HospitalModel.findOneAndUpdate(
    { id: hospitalId },
    {
      $set: {
        id: seed.id,
        name: seed.name,
        city: seed.city,
        staffPasscodeHash,
        adminPasscodeHash,
        lastAiAnalysis: seed.lastAiAnalysis ?? null,
      },
    },
    { upsert: true, new: true },
  );

  await Promise.all([
    DepartmentModel.deleteMany({ hospitalId }),
    DoctorModel.deleteMany({ hospitalId }),
    PatientModel.deleteMany({ hospitalId }),
    ResourceModel.deleteMany({ hospitalId }),
    AuditLogModel.deleteMany({ hospitalId }),
    PromotionEventModel.deleteMany({ hospitalId }),
  ]);

  await Promise.all([
    seed.departments.length
      ? DepartmentModel.insertMany(seed.departments.map((d) => ({ hospitalId, ...d })))
      : Promise.resolve(),
    seed.doctors.length
      ? DoctorModel.insertMany(seed.doctors.map((d) => ({ hospitalId, ...d })))
      : Promise.resolve(),
    seed.patients.length
      ? PatientModel.insertMany(seed.patients.map((p) => ({ hospitalId, ...p })))
      : Promise.resolve(),
    seed.resources.length
      ? ResourceModel.insertMany(seed.resources.map((r) => ({ hospitalId, ...r })))
      : Promise.resolve(),
    seed.auditLog.length
      ? AuditLogModel.insertMany(seed.auditLog.map((a) => ({ hospitalId, ...a })))
      : Promise.resolve(),
    seed.recentPromotions.length
      ? PromotionEventModel.insertMany(seed.recentPromotions.map((p) => ({ hospitalId, ...p })))
      : Promise.resolve(),
  ]);

  await UserModel.deleteMany({ hospitalId });
  await seedUsersForTenantInDb(seed, true);

  return getPublicHospitalState(hospitalId);
}
