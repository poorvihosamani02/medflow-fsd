import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AcuityLevel,
  AiQueueAnalysis,
  AiTriageSuggestion,
  Department,
  OutpatientVisitType,
  PatientRecord,
  PatientVitals,
  QueueType,
} from '../src/types/medflow.ts';

export const GEMINI_QUEUE_MODEL = 'gemini-4-hydrogen';

export class GeminiServiceError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiServiceError(
      'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets to enable AI queue management.',
      503,
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as Record<string, unknown>;
  if (typeof e.status === 'number') return e.status;
  if (typeof e.statusCode === 'number') return e.statusCode;
  const msg = typeof e.message === 'string' ? e.message : '';
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : undefined;
}

function extractHumanMessage(raw: string): string {
  const trimmed = raw.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { message?: unknown };
        message?: unknown;
      };
      const inner = parsed.error?.message ?? parsed.message;
      if (typeof inner === 'string' && inner.trim()) {
        return inner.trim();
      }
    } catch {
      // Fall through to raw message cleanup
    }
  }
  return trimmed.replace(/\s+/g, ' ');
}

function mapGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;
  const rawMsg = err instanceof Error ? err.message : String(err);
  const msg = extractHumanMessage(rawMsg);
  const code = extractStatusCode(err);

  if (
    code === 401 ||
    code === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED|invalid api key/i.test(rawMsg)
  ) {
    return new GeminiServiceError(
      'Gemini API key was rejected or lacks permission. Verify GEMINI_API_KEY in Settings > Secrets.',
      403,
    );
  }
  if (code === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMsg)) {
    return new GeminiServiceError(
      'Gemini API rate limit or quota reached. Wait a moment or check your GEMINI_API_KEY billing in Settings > Secrets.',
      429,
    );
  }
  if (code === 503 || /UNAVAILABLE|high demand|overloaded/i.test(rawMsg)) {
    return new GeminiServiceError(
      'Gemini AI is experiencing temporary high demand. Please retry in a few seconds.',
      503,
    );
  }
  if (code === 404 || /NOT_FOUND|not found/i.test(rawMsg)) {
    return new GeminiServiceError(
      `Gemini model "${GEMINI_QUEUE_MODEL}" was not accessible for this key. Verify GEMINI_API_KEY in Settings > Secrets.`,
      502,
    );
  }
  if (code === 400) {
    return new GeminiServiceError(
      `Gemini rejected the request payload (${msg.slice(0, 140)}). Check GEMINI_API_KEY in Settings > Secrets.`,
      400,
    );
  }
  return new GeminiServiceError(
    `Gemini AI queue request failed: ${msg.slice(0, 180)}`,
    code && code >= 500 ? code : 502,
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const code = extractStatusCode(err);
      const isTransient = code === 500 || code === 502 || code === 503 || code === 504;
      if (!isTransient || attempt >= maxRetries) {
        throw mapGeminiError(err);
      }
      const delayMs = 450 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
}

const VALID_ACUITY = new Set<AcuityLevel>(['CRITICAL', 'HIGH', 'MODERATE', 'LOW']);
const VALID_VISIT_TYPES = new Set<OutpatientVisitType>([
  'INITIAL_CONSULT',
  'SPECIALIST_CONSULT',
  'FOLLOW_UP',
  'DIAGNOSTIC_REVIEW',
  'PRE_OP_EVAL',
  'SECOND_OPINION',
  'URGENT_WALK_IN',
]);

export interface TriagePromptInput {
  age: number;
  gender: string;
  queueType: QueueType;
  departmentCode: string;
  chiefPresentation: string;
  vitals: PatientVitals;
  allergies?: string;
  plannedProcedure?: string;
}

export async function runGeminiTriage(
  input: TriagePromptInput,
  departments: Department[],
): Promise<AiTriageSuggestion> {
  const ai = getClient();
  const deptCodes = departments.map((d) => d.code);
  const deptSummary = departments
    .map((d) => `${d.code}: ${d.name} (OPD quota ${d.opdQuota}, IPD quota ${d.ipdQuota})`)
    .join('; ');

  const prompt = [
    'You are a clinical operations triage decision-support model assisting a hospital queue manager.',
    'Evaluate the patient intake below and assign an objective acuity tier, a 1-100 queue priority score (100 = most life-threatening / immediate seat needed), queue track (OUTPATIENT consultation vs INPATIENT surgery/admission), department code, consultation type (for outpatient), brief rationale (max 2 sentences), and up to 3 concise clinical flags.',
    `Available departments: ${deptSummary}`,
    `Patient intake JSON: ${JSON.stringify({
      age: input.age,
      gender: input.gender,
      requestedQueueType: input.queueType,
      requestedDepartment: input.departmentCode,
      chiefPresentation: input.chiefPresentation,
      vitals: input.vitals,
      allergies: input.allergies || 'None known',
      plannedProcedure: input.plannedProcedure || null,
    })}`,
  ].join('\n\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_QUEUE_MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recommendedAcuity: {
              type: Type.STRING,
              enum: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'],
            },
            aiPriorityScore: {
              type: Type.INTEGER,
              description: 'Integer priority score from 1 to 100, higher means higher clinical urgency.',
            },
            recommendedQueueType: {
              type: Type.STRING,
              enum: ['OUTPATIENT', 'INPATIENT'],
            },
            recommendedDepartmentCode: {
              type: Type.STRING,
              description: `One of: ${deptCodes.join(', ')}`,
            },
            recommendedVisitType: {
              type: Type.STRING,
              enum: [
                'INITIAL_CONSULT',
                'SPECIALIST_CONSULT',
                'FOLLOW_UP',
                'DIAGNOSTIC_REVIEW',
                'PRE_OP_EVAL',
                'SECOND_OPINION',
                'URGENT_WALK_IN',
              ],
            },
            rationale: {
              type: Type.STRING,
              description: 'Concise 1-2 sentence clinical triage reasoning.',
            },
            clinicalFlags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'recommendedAcuity',
            'aiPriorityScore',
            'recommendedQueueType',
            'recommendedDepartmentCode',
            'rationale',
            'clinicalFlags',
          ],
        },
      },
    }),
  );

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new GeminiServiceError('Gemini returned an empty triage response.', 502);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new GeminiServiceError('Gemini returned malformed JSON for triage.', 502);
  }

  const acuityRaw = String(parsed.recommendedAcuity ?? 'MODERATE').toUpperCase() as AcuityLevel;
  const recommendedAcuity: AcuityLevel = VALID_ACUITY.has(acuityRaw) ? acuityRaw : 'MODERATE';
  const rawScore = Number(parsed.aiPriorityScore);
  const aiPriorityScore = Number.isFinite(rawScore)
    ? Math.max(1, Math.min(100, Math.round(rawScore)))
    : 50;
  const recommendedQueueType: QueueType =
    parsed.recommendedQueueType === 'INPATIENT' ? 'INPATIENT' : 'OUTPATIENT';
  const candidateDept = String(parsed.recommendedDepartmentCode ?? input.departmentCode).toUpperCase();
  const recommendedDepartmentCode = deptCodes.includes(candidateDept)
    ? candidateDept
    : input.departmentCode;
  const rawVisit = String(parsed.recommendedVisitType ?? '').toUpperCase() as OutpatientVisitType;
  const recommendedVisitType = VALID_VISIT_TYPES.has(rawVisit) ? rawVisit : undefined;

  return {
    model: GEMINI_QUEUE_MODEL,
    recommendedAcuity,
    aiPriorityScore,
    recommendedQueueType,
    recommendedDepartmentCode,
    recommendedVisitType,
    rationale: String(parsed.rationale ?? 'Clinical priority score assigned from vitals and presentation.').slice(0, 320),
    clinicalFlags: Array.isArray(parsed.clinicalFlags)
      ? parsed.clinicalFlags.map((f) => String(f).slice(0, 80)).slice(0, 4)
      : [],
  };
}

export interface PatientRankingResult {
  patientId: string;
  aiPriorityScore: number;
  recommendedAcuity: AcuityLevel;
  rationale: string;
}

export async function runGeminiQueueOptimization(
  patients: PatientRecord[],
  departments: Department[],
  scopeLabel: string,
): Promise<{ analysis: AiQueueAnalysis; rankings: PatientRankingResult[] }> {
  const ai = getClient();
  const activePatients = patients.filter((p) => p.status !== 'COMPLETED');
  if (activePatients.length === 0) {
    throw new GeminiServiceError('No active or waitlisted patients to evaluate in this scope.', 400);
  }

  const compactPatients = activePatients.map((p) => ({
    id: p.id,
    ticket: p.ticketNumber,
    name: p.name,
    age: p.age,
    queueType: p.queueType,
    dept: p.departmentCode,
    status: p.status,
    currentAcuity: p.acuity,
    returning: Boolean(p.returningPatient),
    waitMinutes: Math.max(0, Math.round((Date.now() - new Date(p.createdAt).getTime()) / 60000)),
    vitals: p.vitals,
    presentation: p.chiefPresentation,
    detail:
      p.queueType === 'INPATIENT'
        ? p.inpatientDetails?.plannedProcedure ?? 'Admission'
        : p.outpatientDetails?.visitType ?? 'INITIAL_CONSULT',
  }));

  const compactDepts = departments.map((d) => {
    const opdSeated = activePatients.filter(
      (p) => p.departmentCode === d.code && p.queueType === 'OUTPATIENT' && p.status !== 'WAITLISTED',
    ).length;
    const opdWait = activePatients.filter(
      (p) => p.departmentCode === d.code && p.queueType === 'OUTPATIENT' && p.status === 'WAITLISTED',
    ).length;
    const ipdSeated = activePatients.filter(
      (p) => p.departmentCode === d.code && p.queueType === 'INPATIENT' && p.status !== 'WAITLISTED',
    ).length;
    const ipdWait = activePatients.filter(
      (p) => p.departmentCode === d.code && p.queueType === 'INPATIENT' && p.status === 'WAITLISTED',
    ).length;
    return {
      code: d.code,
      name: d.name,
      opd: `${opdSeated}/${d.opdQuota} (+${opdWait} waitlisted)`,
      ipd: `${ipdSeated}/${d.ipdQuota} (+${ipdWait} waitlisted)`,
    };
  });

  const prompt = [
    'You are a hospital AI queue optimization engine analyzing live Outpatient Consultation (OPD) and Inpatient / Surgical (IPD) queues, including full-capacity WAITLISTED patients.',
    'Score EVERY patient in the list with an integer aiPriorityScore from 1 to 100 (higher = higher clinical urgency and first claim to a vacant seat/bed). Weight abnormal vitals (SpO2 < 93%, high/low HR, hypertensive/hypotensive BP, fever), acute presentations, surgical urgency, and wait time.',
    'Identify the single highest-priority WAITLISTED patient (or highest-priority WAITING patient if none are waitlisted) as nextToSeat.',
    'Provide a concise bottleneckSummary (1-2 sentences) and 2-3 actionable recommendations for desk/physician staff.',
    `Scope: ${scopeLabel}`,
    `Department capacity snapshot: ${JSON.stringify(compactDepts)}`,
    `Active and waitlisted patients: ${JSON.stringify(compactPatients)}`,
  ].join('\n\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_QUEUE_MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bottleneckSummary: {
              type: Type.STRING,
              description: 'Concise 1-2 sentence summary of full queues and waitlisted pressure.',
            },
            nextToSeatPatientId: {
              type: Type.STRING,
              description: 'ID of the single highest-priority waitlisted (or waiting) patient to seat next.',
            },
            nextToSeatReason: {
              type: Type.STRING,
              description: 'Short explanation of why this patient should get the next vacant seat.',
            },
            recommendations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            rankings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  patientId: { type: Type.STRING },
                  aiPriorityScore: { type: Type.INTEGER },
                  recommendedAcuity: {
                    type: Type.STRING,
                    enum: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'],
                  },
                  rationale: { type: Type.STRING },
                },
                required: ['patientId', 'aiPriorityScore', 'recommendedAcuity', 'rationale'],
              },
            },
          },
          required: ['bottleneckSummary', 'recommendations', 'rankings'],
        },
      },
    }),
  );

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new GeminiServiceError('Gemini returned an empty queue optimization response.', 502);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new GeminiServiceError('Gemini returned malformed JSON for queue optimization.', 502);
  }

  const byId = new Map(activePatients.map((p) => [p.id, p]));
  const rawRankings = Array.isArray(parsed.rankings) ? parsed.rankings : [];
  const rankings: PatientRankingResult[] = [];
  for (const item of rawRankings) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const pid = String(row.patientId ?? '');
    if (!byId.has(pid)) continue;
    const score = Number(row.aiPriorityScore);
    const ac = String(row.recommendedAcuity ?? byId.get(pid)!.acuity).toUpperCase() as AcuityLevel;
    rankings.push({
      patientId: pid,
      aiPriorityScore: Number.isFinite(score) ? Math.max(1, Math.min(100, Math.round(score))) : 50,
      recommendedAcuity: VALID_ACUITY.has(ac) ? ac : byId.get(pid)!.acuity,
      rationale: String(row.rationale ?? '').slice(0, 200),
    });
  }

  const nextId = String(parsed.nextToSeatPatientId ?? '');
  const nextRec = byId.get(nextId) ?? null;

  const analysis: AiQueueAnalysis = {
    model: GEMINI_QUEUE_MODEL,
    generatedAt: new Date().toISOString(),
    scopeLabel,
    bottleneckSummary: String(
      parsed.bottleneckSummary ?? 'Queue priority scores updated from clinical acuity and vitals.',
    ).slice(0, 360),
    nextToSeat: nextRec
      ? {
          patientId: nextRec.id,
          ticketNumber: nextRec.ticketNumber,
          patientName: nextRec.name,
          reason: String(parsed.nextToSeatReason ?? 'Highest clinical urgency for next vacant seat.').slice(0, 220),
        }
      : null,
    recommendations: Array.isArray(parsed.recommendations)
      ? parsed.recommendations.map((r) => String(r).slice(0, 220)).slice(0, 4)
      : [],
    rankedCount: rankings.length,
  };

  return { analysis, rankings };
}
