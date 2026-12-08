import crypto from 'node:crypto';
import type { Response } from 'express';
import { DoctorModel } from '../models/index.ts';
import { getRequestActor, getStateScopeFromRequest, type AuthenticatedRequest } from '../middleware/auth.ts';
import { appendAuditEntry, getPublicHospitalState } from '../services/hospitalStateService.ts';
import {
  computeDoctorTotalYears,
  getDoctorRoleLabel,
  validateDoctorInput,
} from '../../src/utils/queueLogic.ts';
import type { DoctorProfile, DoctorRoleType } from '../../src/types/medflow.ts';

function normalizeDoctorRole(raw: unknown): DoctorRoleType {
  return String(raw ?? '').toUpperCase() === 'WORKING' ? 'WORKING' : 'CONSULTING';
}

export async function listDoctors(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const filter: Record<string, unknown> = { hospitalId };

  if (req.query.departmentCode && req.query.departmentCode !== 'ALL') {
    filter.departmentCode = String(req.query.departmentCode).toUpperCase();
  }
  if (req.query.roleType && req.query.roleType !== 'ALL') {
    filter.roleType = normalizeDoctorRole(req.query.roleType);
  }

  const doctors = await DoctorModel.find(filter)
    .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
    .lean();

  const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';
  const result = search
    ? doctors.filter((d) =>
        `${d.name} ${d.credentials} ${d.title} ${d.departmentCode} ${d.licenseNumber}`
          .toLowerCase()
          .includes(search),
      )
    : doctors;

  res.json({ doctors: result });
}

export async function getDoctorById(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const doctor = await DoctorModel.findOne({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
    .lean();

  if (!doctor) {
    res.status(404).json({ error: 'Physician profile not found.' });
    return;
  }
  res.json({ doctor });
}

export async function createDoctor(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const body = req.body as Partial<DoctorProfile>;
  const errors = validateDoctorInput(body);
  if (Object.keys(errors).length > 0) {
    res.status(400).json({ error: 'Please complete the required physician credential fields.', errors });
    return;
  }

  const roleType = normalizeDoctorRole(body.roleType);
  const history = Array.isArray(body.experienceHistory) ? body.experienceHistory : [];
  const computedYears = computeDoctorTotalYears(history, 2026, Number(body.yearsExperience ?? 1));

  const doctor: DoctorProfile = {
    id: `doc-${crypto.randomBytes(4).toString('hex')}`,
    name: body.name!.trim(),
    credentials: body.credentials!.trim(),
    title: body.title!.trim(),
    roleType,
    departmentCode: body.departmentCode!.toUpperCase(),
    licenseNumber: body.licenseNumber!.trim(),
    avatarUrl: body.avatarUrl?.trim() || '',
    ...(body.avatarCrop ? { avatarCrop: body.avatarCrop } : {}),
    yearsExperience:
      body.yearsExperience && Number(body.yearsExperience) > 0
        ? Number(body.yearsExperience)
        : computedYears,
    proceduresPerformed: Number(body.proceduresPerformed ?? 0),
    publicationsCount: Number(body.publicationsCount ?? 0),
    bio: body.bio!.trim(),
    consultationHours: body.consultationHours?.trim() || 'Mon–Fri · 09:00–13:00',
    surgicalDays:
      body.surgicalDays?.trim() ||
      (roleType === 'WORKING' ? 'Mon–Fri · OR & Ward' : 'Outpatient clinic'),
    officeRoom: body.officeRoom?.trim() || 'Main Medical Wing',
    languages:
      Array.isArray(body.languages) && body.languages.length ? body.languages : ['English'],
    boardCertifications: Array.isArray(body.boardCertifications) ? body.boardCertifications : [],
    specialties: Array.isArray(body.specialties) ? body.specialties : [],
    acceptsOutpatient: body.acceptsOutpatient ?? roleType === 'CONSULTING',
    acceptsInpatient: body.acceptsInpatient ?? roleType === 'WORKING',
    qualifications: body.qualifications ?? [],
    experienceHistory: history,
  };

  await DoctorModel.create({
    hospitalId,
    ...doctor,
  });

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Added Physician Profile',
    `${doctor.name}, ${doctor.credentials}`,
    `${getDoctorRoleLabel(doctor.roleType)} · ${doctor.departmentCode} · ${doctor.qualifications.length} qualifications`,
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.status(201).json({ doctor, state });
}

export async function updateDoctor(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const existingDoc = await DoctorModel.findOne({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
    .lean();

  if (!existingDoc) {
    res.status(404).json({ error: 'Physician profile not found.' });
    return;
  }

  const existing = existingDoc as unknown as DoctorProfile;
  const body = req.body as Partial<DoctorProfile>;
  const errors = validateDoctorInput(body);
  if (Object.keys(errors).length > 0) {
    res.status(400).json({ error: 'Please complete the required physician credential fields.', errors });
    return;
  }

  const roleType = body.roleType ? normalizeDoctorRole(body.roleType) : existing.roleType;
  const history = Array.isArray(body.experienceHistory)
    ? body.experienceHistory
    : existing.experienceHistory;
  const computedYears = computeDoctorTotalYears(history, 2026, existing.yearsExperience);

  const updated: DoctorProfile = {
    ...existing,
    ...body,
    id: existing.id,
    roleType,
    name: body.name!.trim(),
    credentials: body.credentials!.trim(),
    title: body.title!.trim(),
    departmentCode: body.departmentCode!.toUpperCase(),
    licenseNumber: body.licenseNumber!.trim(),
    bio: body.bio!.trim(),
    acceptsOutpatient: body.acceptsOutpatient ?? existing.acceptsOutpatient,
    acceptsInpatient: body.acceptsInpatient ?? existing.acceptsInpatient,
    yearsExperience:
      body.yearsExperience !== undefined && Number(body.yearsExperience) > 0
        ? Number(body.yearsExperience)
        : computedYears,
    proceduresPerformed: Number(body.proceduresPerformed ?? existing.proceduresPerformed),
    publicationsCount: Number(body.publicationsCount ?? existing.publicationsCount),
    qualifications: body.qualifications ?? existing.qualifications,
    experienceHistory: history,
  };

  await DoctorModel.findOneAndUpdate(
    { hospitalId, id: existing.id },
    { $set: updated },
    { new: true },
  );

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Updated Physician History',
    `${updated.name}, ${updated.credentials}`,
    `${getDoctorRoleLabel(updated.roleType)} · ${updated.qualifications.length} credentials, ${updated.experienceHistory.length} roles.`,
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({ doctor: updated, state });
}

export async function deleteDoctor(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const existing = await DoctorModel.findOneAndDelete({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  if (!existing) {
    res.status(404).json({ error: 'Physician profile not found.' });
    return;
  }

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Removed Physician Profile',
    `${existing.name}, ${existing.credentials}`,
    `Removed from ${existing.departmentCode} roster.`,
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({ deleted: true, id: existing.id, state });
}

