import crypto from 'node:crypto';
import type { Response } from 'express';
import { ResourceModel } from '../models/index.ts';
import { getRequestActor, getStateScopeFromRequest, type AuthenticatedRequest } from '../middleware/auth.ts';
import { appendAuditEntry, getPublicHospitalState } from '../services/hospitalStateService.ts';
import type { HospitalResource } from '../../src/types/medflow.ts';

export async function listResources(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const resources = await ResourceModel.find({ hospitalId })
    .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
    .lean();
  res.json({ resources });
}

export async function createResource(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const name = String(req.body?.name ?? '').trim();
  const total = Math.max(1, Number(req.body?.total ?? 1));
  const inUse = Math.max(0, Math.min(total, Number(req.body?.inUse ?? 0)));
  if (!name) {
    res.status(400).json({ error: 'Resource name is required.' });
    return;
  }

  const resource: HospitalResource = {
    id: `res-${crypto.randomBytes(4).toString('hex')}`,
    name,
    category: req.body?.category ?? 'INPATIENT_BED',
    total,
    inUse,
    location: String(req.body?.location ?? 'Main Facility').trim(),
    ...(req.body?.notes ? { notes: String(req.body.notes).trim() } : {}),
  };

  await ResourceModel.create({
    hospitalId,
    ...resource,
  });

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Added Resource',
    resource.name,
    `${resource.inUse}/${resource.total} in use · ${resource.location}`,
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.status(201).json({ resource, state });
}

export async function updateResource(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const existing = await ResourceModel.findOne({ hospitalId, id: req.params.id }).lean();
  if (!existing) {
    res.status(404).json({ error: 'Resource not found.' });
    return;
  }

  const nextTotal =
    req.body?.total !== undefined ? Math.max(1, Number(req.body.total)) : existing.total;
  const nextInUse =
    req.body?.inUse !== undefined
      ? Math.max(0, Math.min(nextTotal, Number(req.body.inUse)))
      : Math.min(nextTotal, existing.inUse);

  const updatedDoc = await ResourceModel.findOneAndUpdate(
    { hospitalId, id: req.params.id },
    {
      $set: {
        total: nextTotal,
        inUse: nextInUse,
        ...(req.body?.name !== undefined ? { name: String(req.body.name).trim() } : {}),
        ...(req.body?.location !== undefined
          ? { location: String(req.body.location).trim() }
          : {}),
        ...(req.body?.notes !== undefined ? { notes: String(req.body.notes).trim() } : {}),
      },
    },
    { new: true },
  )
    .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
    .lean();

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({ resource: updatedDoc, state });
}

export async function deleteResource(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const deleted = await ResourceModel.findOneAndDelete({ hospitalId, id: req.params.id })
    .select({ _id: 0, hospitalId: 0 })
    .lean();

  if (!deleted) {
    res.status(404).json({ error: 'Resource not found.' });
    return;
  }

  await appendAuditEntry(
    hospitalId,
    actor,
    role,
    'Removed Resource',
    deleted.name,
    `Deleted resource from ${deleted.location}`,
  );

  const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
  res.json({ deleted: true, id: req.params.id, state });
}

