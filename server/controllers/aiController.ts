import type { Response } from 'express';
import { DepartmentModel, HospitalModel, PatientModel } from '../models/index.ts';
import { getRequestActor, getStateScopeFromRequest, type AuthenticatedRequest } from '../middleware/auth.ts';
import { appendAuditEntry, getPublicHospitalState } from '../services/hospitalStateService.ts';
import {
  GeminiServiceError,
  runGeminiQueueOptimization,
  runGeminiTriage,
} from '../geminiQueue.ts';
import type { Department, PatientRecord, QueueType } from '../../src/types/medflow.ts';

export async function aiTriage(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { hospitalId } = getRequestActor(req);
  const departmentsRaw = await DepartmentModel.find({ hospitalId })
    .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
    .lean();

  if (departmentsRaw.length === 0) {
    res.status(404).json({ error: 'Hospital tenant not found.' });
    return;
  }

  const departments = departmentsRaw as unknown as Department[];
  const body = req.body ?? {};
  const chiefPresentation = String(body.chiefPresentation ?? '').trim();
  if (chiefPresentation.length < 4) {
    res.status(400).json({ error: 'Enter the chief complaint before requesting AI triage.' });
    return;
  }

  try {
    const suggestion = await runGeminiTriage(
      {
        age: Number(body.age ?? 40),
        gender: String(body.gender ?? 'Other'),
        queueType: body.queueType === 'INPATIENT' ? 'INPATIENT' : 'OUTPATIENT',
        departmentCode: String(body.departmentCode ?? departments[0]?.code ?? 'CARD'),
        chiefPresentation,
        vitals: {
          bp: String(body.vitals?.bp ?? '120/80'),
          hr: Number(body.vitals?.hr ?? 76),
          spo2: Number(body.vitals?.spo2 ?? 98),
          tempC: Number(body.vitals?.tempC ?? 36.8),
        },
        allergies: body.allergies ? String(body.allergies) : undefined,
        plannedProcedure: body.plannedProcedure ? String(body.plannedProcedure) : undefined,
      },
      departments,
    );
    res.json({ suggestion });
  } catch (err) {
    const status = err instanceof GeminiServiceError ? err.status : 502;
    const message = err instanceof Error ? err.message : 'Gemini AI triage request failed.';
    res.status(status).json({ error: message });
  }
}

export async function aiOptimizeQueue(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { actor, role, hospitalId } = getRequestActor(req);
  const [departmentsRaw, patientsRaw] = await Promise.all([
    DepartmentModel.find({ hospitalId })
      .select({ _id: 0, hospitalId: 0, createdAt: 0, updatedAt: 0 })
      .lean(),
    PatientModel.find({ hospitalId, status: { $ne: 'COMPLETED' } })
      .select({ _id: 0, hospitalId: 0 })
      .lean(),
  ]);

  if (departmentsRaw.length === 0) {
    res.status(404).json({ error: 'Hospital tenant not found.' });
    return;
  }

  const departments = departmentsRaw as unknown as Department[];
  const activePatients = patientsRaw as unknown as PatientRecord[];

  const requestedDept = req.body?.departmentCode
    ? String(req.body.departmentCode).toUpperCase()
    : 'ALL';

  if (
    req.auth?.role === 'PHYSICIAN' &&
    requestedDept !== 'ALL' &&
    req.auth.departmentCode &&
    requestedDept !== req.auth.departmentCode
  ) {
    res.status(403).json({
      error: `Access denied: you are only authorized to optimize ${req.auth.departmentCode}.`,
    });
    return;
  }

  const departmentCode =
    req.auth?.role === 'PHYSICIAN' && req.auth.departmentCode
      ? req.auth.departmentCode
      : requestedDept;
  const queueType =
    req.body?.queueType === 'OUTPATIENT' || req.body?.queueType === 'INPATIENT'
      ? (req.body.queueType as QueueType)
      : 'ALL';
  const applyAcuity = Boolean(req.body?.applyAcuity);

  const scopedPatients = activePatients.filter((p) => {
    if (departmentCode !== 'ALL' && p.departmentCode !== departmentCode) return false;
    if (queueType !== 'ALL' && p.queueType !== queueType) return false;
    return true;
  });

  const scopeParts = [
    departmentCode === 'ALL' ? 'All Departments' : departmentCode,
    queueType === 'ALL'
      ? 'OPD + IPD'
      : queueType === 'INPATIENT'
        ? 'Inpatient & Surgery'
        : 'Outpatient Consults',
  ];
  const scopeLabel = scopeParts.join(' · ');

  try {
    const { analysis, rankings } = await runGeminiQueueOptimization(
      scopedPatients,
      departments,
      scopeLabel,
    );

    const now = analysis.generatedAt;

    if (rankings.length > 0) {
      await PatientModel.bulkWrite(
        rankings.map((hit) => ({
          updateOne: {
            filter: { hospitalId, id: hit.patientId },
            update: {
              $set: {
                aiPriorityScore: hit.aiPriorityScore,
                aiPriorityReason: hit.rationale,
                aiEvaluatedAt: now,
                ...(applyAcuity ? { acuity: hit.recommendedAcuity } : {}),
              },
            },
          },
        })),
      );
    }

    await HospitalModel.findOneAndUpdate(
      { id: hospitalId },
      { $set: { lastAiAnalysis: analysis } },
    );

    await appendAuditEntry(
      hospitalId,
      actor,
      role,
      'Gemini AI Queue Optimization',
      scopeLabel,
      `Ranked ${rankings.length} active/waitlisted patients via ${analysis.model}.${
        analysis.nextToSeat
          ? ` Next to seat: ${analysis.nextToSeat.ticketNumber} (${analysis.nextToSeat.patientName}).`
          : ''
      }`,
    );

    const state = await getPublicHospitalState(hospitalId, getStateScopeFromRequest(req));
    res.json({ analysis, rankingsCount: rankings.length, state });
  } catch (err) {
    const status = err instanceof GeminiServiceError ? err.status : 502;
    const message =
      err instanceof Error ? err.message : 'Gemini AI queue optimization failed.';
    res.status(status).json({ error: message });
  }
}

