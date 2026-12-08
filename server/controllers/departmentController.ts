import type { Response } from 'express';
import { DepartmentModel } from '../models/index.ts';
import { getRequestActor, getStateScopeFromRequest, type AuthenticatedRequest } from '../middleware/auth.ts';
import { appendAuditEntry, getPublicHospitalState } from '../services/hospitalStateService.ts';
import type { Department } from '../../src/types/medflow.ts';

export async function listDepartments(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const departments = await DepartmentModel.find({ hospitalId })
    .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
    .lean();
  res.json({ departments });
}

export async function createDepartment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const code = String(req.body?.code ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const name = String(req.body?.name ?? '').trim();
  const floor = String(req.body?.floor ?? '').trim() || 'Main Wing';
  const opdQuota = Math.max(1, Number(req.body?.opdQuota ?? 6));
  const ipdQuota = Math.max(1, Number(req.body?.ipdQuota ?? 4));
  const headDoctorId = req.body?.headDoctorId ? String(req.body.headDoctorId).trim() : undefined;

  if (!code || code.length < 2 || !name) {
    res.status(400).json({ error: 'Department code (2–6 chars) and name are required.' });
    return;
  }

  const existing = await DepartmentModel.findOne({ hospitalId, code }).lean();
  if (existing) {
    res.status(409).json({ error: `Department code ${code} already exists.` });
    return;
  }

  const dept: Department = {
    code,
    name,
    floor,
    opdQuota,
    ipdQuota,
    ...(headDoctorId ? { headDoctorId } : {}),
  };

  await DepartmentModel.create({
    hospitalId,
    ...dept,
  });

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Created Department',
    `${dept.name} (${dept.code})`,
    `OPD quota: ${opdQuota} · IPD quota: ${ipdQuota}`,
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.status(201).json({ department: dept, state });
}

export async function updateDepartment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const code = req.params.code.toUpperCase();
  const existing = await DepartmentModel.findOne({ hospitalId, code }).lean();
  if (!existing) {
    res.status(404).json({ error: 'Department not found.' });
    return;
  }

  const patch: Partial<Department> = {};
  if (req.body?.opdQuota !== undefined) {
    patch.opdQuota = Math.max(1, Math.min(100, Number(req.body.opdQuota)));
  }
  if (req.body?.ipdQuota !== undefined) {
    patch.ipdQuota = Math.max(1, Math.min(100, Number(req.body.ipdQuota)));
  }
  if (req.body?.floor !== undefined) {
    patch.floor = String(req.body.floor).trim() || existing.floor;
  }
  if (req.body?.name !== undefined) {
    patch.name = String(req.body.name).trim() || existing.name;
  }
  if (req.body?.headDoctorId !== undefined) {
    patch.headDoctorId = String(req.body.headDoctorId).trim() || undefined;
  }

  const updatedDoc = await DepartmentModel.findOneAndUpdate(
    { hospitalId, code },
    { $set: patch },
    { new: true },
  )
    .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
    .lean();

  const dept = updatedDoc as unknown as Department;

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Adjusted Queue Quotas',
    `${dept.name} (${dept.code})`,
    `OPD consultation limit: ${dept.opdQuota} · IPD admission limit: ${dept.ipdQuota}`,
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({ department: dept, state });
}

export async function deleteDepartment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const code = req.params.code.toUpperCase();
  const deleted = await DepartmentModel.findOneAndDelete({ hospitalId, code })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  if (!deleted) {
    res.status(404).json({ error: 'Department not found.' });
    return;
  }

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Removed Department',
    `${deleted.name} (${deleted.code})`,
    'Removed department configuration.',
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({ deleted: true, code, state });
}

