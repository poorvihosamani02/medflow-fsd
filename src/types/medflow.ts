export type QueueType = 'OUTPATIENT' | 'INPATIENT';

export type DoctorRoleType = 'CONSULTING' | 'WORKING';

export type AcuityLevel = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';

export type PatientStatus =
  | 'WAITLISTED'
  | 'WAITING'
  | 'IN_CONSULT'
  | 'PRE_OP'
  | 'IN_SURGERY'
  | 'POST_OP'
  | 'ADMITTED'
  | 'COMPLETED';

export type AdmissionCategory =
  | 'SURGERY'
  | 'OPERATION'
  | 'OBSERVATION'
  | 'ICU_ADMISSION'
  | 'DAY_PROCEDURE';

export type OutpatientVisitType =
  | 'INITIAL_CONSULT'
  | 'SPECIALIST_CONSULT'
  | 'FOLLOW_UP'
  | 'DIAGNOSTIC_REVIEW'
  | 'PRE_OP_EVAL'
  | 'SECOND_OPINION'
  | 'URGENT_WALK_IN';

export type UserRole = 'RECEPTIONIST' | 'PHYSICIAN' | 'ADMIN';

export interface DoctorQualification {
  id: string;
  degree: string;
  field: string;
  institution: string;
  year: number;
  honors?: string;
}

export interface DoctorExperienceItem {
  id: string;
  role: string;
  department: string;
  institution: string;
  location: string;
  startYear: number;
  endYear: number | null; // null = Present
  summary: string;
  notableOutcome?: string;
}

export interface DoctorProfile {
  id: string;
  name: string;
  credentials: string; // e.g. "MD, FACC"
  title: string; // e.g. "Chief of Interventional Cardiology"
  roleType: DoctorRoleType; // CONSULTING = outpatient consults, WORKING = admit/surgery
  departmentCode: string;
  licenseNumber: string;
  avatarUrl: string;
  avatarCrop?: 'default' | 'tight';
  yearsExperience: number;
  proceduresPerformed: number;
  publicationsCount: number;
  bio: string;
  consultationHours: string;
  surgicalDays: string;
  officeRoom: string;
  languages: string[];
  boardCertifications: string[];
  specialties: string[];
  acceptsOutpatient: boolean;
  acceptsInpatient: boolean;
  qualifications: DoctorQualification[];
  experienceHistory: DoctorExperienceItem[];
}

export interface Department {
  code: string;
  name: string;
  floor: string;
  opdQuota: number; // Max seated outpatient consultation tickets
  ipdQuota: number; // Max seated inpatient / surgical admission slots
  headDoctorId?: string;
}

export interface PatientVitals {
  bp: string;
  hr: number;
  spo2: number;
  tempC: number;
}

export interface InpatientDetails {
  category: AdmissionCategory;
  plannedProcedure: string;
  admissionReason: string;
  wardPreference: string;
  bedNumber?: string;
  orSuite?: string;
  anesthesiaType: string;
  estimatedStayDays: number;
  fastingConfirmed: boolean;
  preOpCleared: boolean;
  scheduledSlot?: string;
}

export interface OutpatientDetails {
  visitType: OutpatientVisitType;
  referralSource: string;
  examRoom?: string;
  estimatedDurationMin: number;
}

export interface PatientRecord {
  id: string;
  ticketNumber: string;
  previousTicket?: string;
  mrn: string;
  name: string;
  age: number;
  gender: 'Female' | 'Male' | 'Other';
  phone: string;
  returningPatient?: boolean;
  visitNumber?: number;
  queueType: QueueType;
  departmentCode: string;
  assignedDoctorId: string;
  acuity: AcuityLevel;
  status: PatientStatus;
  seatLabel?: string;
  promotedFromWaitlistAt?: string;
  aiPriorityScore?: number; // 1-100 calibrated score from Gemini
  aiPriorityReason?: string;
  aiEvaluatedAt?: string;
  chiefPresentation: string;
  vitals: PatientVitals;
  allergies: string;
  clinicalNotes: string;
  diagnosis?: string;
  dischargePlan?: string;
  outpatientDetails?: OutpatientDetails;
  inpatientDetails?: InpatientDetails;
  createdAt: string; // ISO timestamp
  updatedAt: string;
  completedAt?: string;
}

export interface PromotionEvent {
  id: string;
  promotedAt: string;
  patientId: string;
  ticketNumber: string;
  patientName: string;
  mrn: string;
  acuity: AcuityLevel;
  aiPriorityScore?: number;
  queueType: QueueType;
  departmentCode: string;
  departmentName: string;
  assignedDoctorName: string;
  seatLabel?: string;
  vacatedByName: string;
  vacatedByTicket: string;
  reason: string;
}

export interface AiQueueAnalysis {
  model: string;
  generatedAt: string;
  scopeLabel: string;
  bottleneckSummary: string;
  nextToSeat?: {
    patientId: string;
    ticketNumber: string;
    patientName: string;
    reason: string;
  } | null;
  recommendations: string[];
  rankedCount: number;
}

export interface AiTriageSuggestion {
  model: string;
  recommendedAcuity: AcuityLevel;
  aiPriorityScore: number;
  recommendedQueueType: QueueType;
  recommendedDepartmentCode: string;
  recommendedVisitType?: OutpatientVisitType;
  rationale: string;
  clinicalFlags: string[];
}

export interface HospitalResource {
  id: string;
  name: string;
  category: 'OR_SUITE' | 'INPATIENT_BED' | 'ICU_BED' | 'CONSULT_ROOM' | 'DIAGNOSTIC';
  total: number;
  inUse: number;
  location: string;
  notes?: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: UserRole;
  action: string;
  target: string;
  details: string;
  queueType?: QueueType;
}

export interface HospitalTenant {
  id: string;
  name: string;
  city: string;
  staffPasscode: string;
  adminPasscode: string;
  departments: Department[];
  doctors: DoctorProfile[];
  patients: PatientRecord[];
  resources: HospitalResource[];
  auditLog: AuditEntry[];
  recentPromotions: PromotionEvent[];
  lastAiAnalysis?: AiQueueAnalysis | null;
}

export interface AuthSession {
  hospitalId: string;
  hospitalName: string;
  role: UserRole;
  email?: string;
  displayName: string;
  subtitle: string;
  doctorId?: string;
  doctorRoleType?: DoctorRoleType;
  departmentCode?: string;
  token?: string;
}

export interface PatientCreateInput {
  name: string;
  age: number;
  gender: 'Female' | 'Male' | 'Other';
  phone: string;
  queueType: QueueType;
  departmentCode: string;
  assignedDoctorId: string;
  acuity: AcuityLevel;
  aiPriorityScore?: number;
  aiPriorityReason?: string;
  chiefPresentation: string;
  vitals: PatientVitals;
  allergies: string;
  outpatientDetails?: OutpatientDetails;
  inpatientDetails?: InpatientDetails;
  emergencyOverride?: boolean;
  allowWaitlist?: boolean;
}

export interface ValidationErrors {
  [field: string]: string;
}
