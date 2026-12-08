import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const AiNextToSeatSchema = new Schema(
  {
    patientId: { type: String, required: true },
    ticketNumber: { type: String, required: true },
    patientName: { type: String, required: true },
    reason: { type: String, required: true },
  },
  { _id: false },
);

const AiQueueAnalysisSchema = new Schema(
  {
    model: { type: String, required: true },
    generatedAt: { type: String, required: true },
    scopeLabel: { type: String, required: true },
    bottleneckSummary: { type: String, required: true },
    nextToSeat: { type: AiNextToSeatSchema, default: null },
    recommendations: { type: [String], default: [] },
    rankedCount: { type: Number, required: true },
  },
  { _id: false, suppressReservedKeysWarning: true },
);

const HospitalSchema = new Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      required: true,
      trim: true,
    },
    staffPasscodeHash: {
      type: String,
      required: true,
      select: false,
    },
    adminPasscodeHash: {
      type: String,
      required: true,
      select: false,
    },
    lastAiAnalysis: {
      type: AiQueueAnalysisSchema,
      default: null,
    },
  },
  {
    collection: 'hospitals',
    timestamps: true,
    versionKey: false,
  },
);

export type HospitalDocument = InferSchemaType<typeof HospitalSchema>;

export const HospitalModel: Model<HospitalDocument> =
  (mongoose.models.Hospital as Model<HospitalDocument> | undefined) ??
  mongoose.model<HospitalDocument>('Hospital', HospitalSchema);
