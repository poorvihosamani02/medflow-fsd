import type {
  AiQueueAnalysis,
  AiTriageSuggestion,
  AuthSession,
  Department,
  DoctorProfile,
  DoctorRoleType,
  HospitalResource,
  HospitalTenant,
  InpatientDetails,
  OutpatientDetails,
  PatientCreateInput,
  PatientRecord,
  PatientVitals,
  PromotionEvent,
  QueueType,
  UserRole,
} from '../types/medflow';

export type PublicHospitalState = Omit<HospitalTenant, 'staffPasscode' | 'adminPasscode'>;

export interface LoginHospitalSummary {
  id: string;
  name: string;
  city: string;
  departments: Array<{
    code: string;
    name: string;
    floor: string;
  }>;
  doctors: Array<{
    id: string;
    name: string;
    credentials: string;
    title: string;
    roleType: DoctorRoleType;
    departmentCode: string;
    yearsExperience: number;
    avatarUrl: string;
    avatarCrop?: 'default' | 'tight';
  }>;
}

export class ApiError extends Error {
  status: number;
  quotaFull?: boolean;
  fieldErrors?: Record<string, string>;

  constructor(
    message: string,
    status: number,
    options?: { quotaFull?: boolean; fieldErrors?: Record<string, string> },
  ) {
    super(message);
    this.status = status;
    this.quotaFull = options?.quotaFull;
    this.fieldErrors = options?.fieldErrors;
  }
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  session?: AuthSession | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (session) {
    headers['x-hospital-id'] = session.hospitalId;
    headers['x-actor-name'] = session.displayName;
    headers['x-actor-role'] = session.role;
    if (session.token) {
      headers['Authorization'] = `Bearer ${session.token}`;
    }
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || 'Request failed.', res.status, {
      quotaFull: Boolean(data.quotaFull),
      fieldErrors: data.errors,
    });
  }
  return data as T;
}

export async function fetchHospitals(): Promise<LoginHospitalSummary[]> {
  const res = await request<{ hospitals: LoginHospitalSummary[] }>('/api/hospitals');
  return res.hospitals;
}

export async function loginTerminal(payload: {
  hospitalId: string;
  email: string;
  password: string;
  role: UserRole;
  doctorId?: string;
  doctorName?: string;
  doctorRoleType?: DoctorRoleType;
  departmentCode?: string;
}): Promise<AuthSession> {
  const res = await request<{ session: AuthSession }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.session;
}

export async function registerTerminal(payload: {
  hospitalId: string;
  email: string;
  password: string;
  role: UserRole;
  fullName: string;
  doctorRoleType?: DoctorRoleType;
  departmentCode?: string;
}): Promise<AuthSession> {
  const res = await request<{ session: AuthSession }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.session;
}

export async function logoutTerminal(session: AuthSession): Promise<void> {
  await request<{ ok: boolean }>(
    '/api/auth/logout',
    { method: 'POST' },
    session,
  );
}

export async function fetchHospitalState(session: AuthSession): Promise<PublicHospitalState> {
  return request<PublicHospitalState>('/api/state', {}, session);
}

export interface CreatePatientResponse {
  patient: PatientRecord;
  waitlisted: boolean;
  returningPatient: boolean;
  returningMessage?: string;
  state: PublicHospitalState;
}

export async function createPatient(
  session: AuthSession,
  input: PatientCreateInput,
): Promise<CreatePatientResponse> {
  return request('/api/patients', { method: 'POST', body: JSON.stringify(input) }, session);
}

export interface PatientMutationWithPromotion {
  patient: PatientRecord;
  waitlisted?: boolean;
  promotedPatient?: PatientRecord | null;
  promotionEvent?: PromotionEvent | null;
  state: PublicHospitalState;
}

export async function completePatient(
  session: AuthSession,
  id: string,
  payload?: { diagnosis?: string; dischargePlan?: string },
): Promise<PatientMutationWithPromotion> {
  return request(
    `/api/patients/${encodeURIComponent(id)}/complete`,
    {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    },
    session,
  );
}

export async function updatePatient(
  session: AuthSession,
  id: string,
  patch: Partial<PatientRecord> & { auditAction?: string; auditDetails?: string },
): Promise<PatientMutationWithPromotion> {
  return request(
    `/api/patients/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
    session,
  );
}

export async function convertPatientQueue(
  session: AuthSession,
  id: string,
  payload: {
    targetType: QueueType;
    inpatientDetails?: InpatientDetails;
    outpatientDetails?: OutpatientDetails;
    assignedDoctorId?: string;
    note?: string;
    emergencyOverride?: boolean;
    allowWaitlist?: boolean;
  },
): Promise<PatientMutationWithPromotion> {
  return request(
    `/api/patients/${encodeURIComponent(id)}/convert-queue`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    session,
  );
}

export async function transferPatient(
  session: AuthSession,
  id: string,
  payload: {
    departmentCode: string;
    assignedDoctorId: string;
    emergencyOverride?: boolean;
    allowWaitlist?: boolean;
  },
): Promise<PatientMutationWithPromotion> {
  return request(
    `/api/patients/${encodeURIComponent(id)}/transfer`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    session,
  );
}

export async function requestAiTriage(
  session: AuthSession,
  payload: {
    age: number;
    gender: string;
    queueType: QueueType;
    departmentCode: string;
    chiefPresentation: string;
    vitals: PatientVitals;
    allergies?: string;
    plannedProcedure?: string;
  },
): Promise<{ suggestion: AiTriageSuggestion }> {
  return request('/api/ai/triage', { method: 'POST', body: JSON.stringify(payload) }, session);
}

export async function requestAiOptimizeQueue(
  session: AuthSession,
  payload?: {
    departmentCode?: string;
    queueType?: QueueType | 'ALL';
    applyAcuity?: boolean;
  },
): Promise<{ analysis: AiQueueAnalysis; rankingsCount: number; state: PublicHospitalState }> {
  return request(
    '/api/ai/optimize-queue',
    { method: 'POST', body: JSON.stringify(payload ?? {}) },
    session,
  );
}

export async function createDoctor(
  session: AuthSession,
  doctor: Partial<DoctorProfile>,
): Promise<{ doctor: DoctorProfile; state: PublicHospitalState }> {
  return request('/api/doctors', { method: 'POST', body: JSON.stringify(doctor) }, session);
}

export async function updateDoctor(
  session: AuthSession,
  id: string,
  doctor: Partial<DoctorProfile>,
): Promise<{ doctor: DoctorProfile; state: PublicHospitalState }> {
  return request(
    `/api/doctors/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(doctor),
    },
    session,
  );
}

export async function createDepartment(
  session: AuthSession,
  dept: Department,
): Promise<{ department: Department; state: PublicHospitalState }> {
  return request('/api/departments', { method: 'POST', body: JSON.stringify(dept) }, session);
}

export async function updateDepartment(
  session: AuthSession,
  code: string,
  patch: Partial<Department>,
): Promise<{ department: Department; state: PublicHospitalState }> {
  return request(
    `/api/departments/${encodeURIComponent(code)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
    session,
  );
}

export async function createResource(
  session: AuthSession,
  resource: Omit<HospitalResource, 'id'>,
): Promise<{ resource: HospitalResource; state: PublicHospitalState }> {
  return request('/api/resources', { method: 'POST', body: JSON.stringify(resource) }, session);
}

export async function updateResource(
  session: AuthSession,
  id: string,
  patch: Partial<HospitalResource>,
): Promise<{ resource: HospitalResource; state: PublicHospitalState }> {
  return request(
    `/api/resources/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
    session,
  );
}

export async function loadSampleBatch(
  session: AuthSession,
): Promise<{ added: number; waitlisted: number; state: PublicHospitalState }> {
  return request('/api/seed-batch', { method: 'POST' }, session);
}

export async function resetDemoData(session: AuthSession): Promise<{ state: PublicHospitalState }> {
  return request('/api/reset-demo', { method: 'POST' }, session);
}
