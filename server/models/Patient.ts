import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const PatientVitalsSchema = new Schema(
  {
    bp: { type: String, required: true, trim: true },
    hr: { type: Number, required: true, min: 20, max: 300 },
    spo2: { type: Number, required: true, min: 40, max: 100 },
    tempC: { type: Number, required: true, min: 30, max: 45 },
  },
  { _id: false },
);

const OutpatientDetailsSchema = new Schema(
  {
    visitType: {
      type: String,
      enum: [
        'INITIAL_CONSULT',
        'SPECIALIST_CONSULT',
        'FOLLOW_UP',
        'DIAGNOSTIC_REVIEW',
        'PRE_OP_EVAL',
        'SECOND_OPINION',
        'URGENT_WALK_IN',
      ],
      required: true,
    },
    referralSource: { type: String, default: 'Direct', trim: true },
    examRoom: { type: String, trim: true },
    estimatedDurationMin: { type: Number, default: 20 },
  },
  { _id: false },
);

const InpatientDetailsSchema = new Schema(
  {
    category: {
      type: String,
      enum: ['SURGERY', 'OPERATION', 'OBSERVATION', 'ICU_ADMISSION', 'DAY_PROCEDURE'],
      required: true,
    },
    plannedProcedure: { type: String, default: '', trim: true },
    admissionReason: { type: String, default: '', trim: true },
    wardPreference: { type: String, default: '', trim: true },
    bedNumber: { type: String, trim: true },
    orSuite: { type: String, trim: true },
    anesthesiaType: { type: String, default: 'General', trim: true },
    estimatedStayDays: { type: Number, default: 1, min: 1 },
    fastingConfirmed: { type: Boolean, default: false },
    preOpCleared: { type: Boolean, default: false },
    scheduledSlot: { type: String, trim: true },
  },
  { _id: false },
);

const PatientSchema = new Schema(
  {
    hospitalId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    id: {
      type: String,
      required: true,
      trim: true,
    },
    ticketNumber: {
      type: String,
      required: true,
      trim: true,
    },
    previousTicket: {
      type: String,
      trim: true,
    },
    mrn: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    age: {
      type: Number,
      required: true,
      min: 0,
      max: 125,
    },
    gender: {
      type: String,
      enum: ['Female', 'Male', 'Other'],
      required: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    returningPatient: {
      type: Boolean,
    },
    visitNumber: {
      type: Number,
    },
    queueType: {
      type: String,
      enum: ['OUTPATIENT', 'INPATIENT'],
      required: true,
    },
    departmentCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    assignedDoctorId: {
      type: String,
      required: true,
      trim: true,
    },
    acuity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'],
      required: true,
    },
    status: {
      type: String,
      enum: [
        'WAITLISTED',
        'WAITING',
        'IN_CONSULT',
        'PRE_OP',
        'IN_SURGERY',
        'POST_OP',
        'ADMITTED',
        'COMPLETED',
      ],
      required: true,
    },
    seatLabel: {
      type: String,
      trim: true,
    },
    promotedFromWaitlistAt: {
      type: String,
    },
    aiPriorityScore: {
      type: Number,
      min: 1,
      max: 100,
    },
    aiPriorityReason: {
      type: String,
    },
    aiEvaluatedAt: {
      type: String,
    },
    chiefPresentation: {
      type: String,
      required: true,
      trim: true,
    },
    vitals: {
      type: PatientVitalsSchema,
      required: true,
    },
    allergies: {
      type: String,
      default: 'None known',
      trim: true,
    },
    clinicalNotes: {
      type: String,
      default: '',
    },
    diagnosis: {
      type: String,
    },
    dischargePlan: {
      type: String,
    },
    outpatientDetails: {
      type: OutpatientDetailsSchema,
    },
    inpatientDetails: {
      type: InpatientDetailsSchema,
    },
    createdAt: {
      type: String,
      required: true,
    },
    updatedAt: {
      type: String,
      required: true,
    },
    completedAt: {
      type: String,
    },
  },
  {
    collection: 'patients',
    versionKey: false,
  },
);

PatientSchema.index({ hospitalId: 1, id: 1 }, { unique: true });
PatientSchema.index({ hospitalId: 1, departmentCode: 1, queueType: 1, status: 1 });
PatientSchema.index({ hospitalId: 1, assignedDoctorId: 1 });
PatientSchema.index({ hospitalId: 1, mrn: 1 });
PatientSchema.index({ hospitalId: 1, createdAt: -1 });

export type PatientDocument = InferSchemaType<typeof PatientSchema>;

export const PatientModel: Model<PatientDocument> =
  (mongoose.models.Patient as Model<PatientDocument> | undefined) ??
  mongoose.model<PatientDocument>('Patient', PatientSchema);
