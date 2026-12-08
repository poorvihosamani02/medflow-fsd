import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const PromotionEventSchema = new Schema(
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
    promotedAt: {
      type: String,
      required: true,
    },
    patientId: {
      type: String,
      required: true,
    },
    ticketNumber: {
      type: String,
      required: true,
    },
    patientName: {
      type: String,
      required: true,
    },
    mrn: {
      type: String,
      required: true,
    },
    acuity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'],
      required: true,
    },
    aiPriorityScore: {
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
    },
    departmentName: {
      type: String,
      required: true,
    },
    assignedDoctorName: {
      type: String,
      required: true,
    },
    seatLabel: {
      type: String,
    },
    vacatedByName: {
      type: String,
      required: true,
    },
    vacatedByTicket: {
      type: String,
      required: true,
    },
    reason: {
      type: String,
      required: true,
    },
  },
  {
    collection: 'promotion_events',
    versionKey: false,
  },
);

PromotionEventSchema.index({ hospitalId: 1, id: 1 }, { unique: true });
PromotionEventSchema.index({ hospitalId: 1, promotedAt: -1 });

export type PromotionEventDocument = InferSchemaType<typeof PromotionEventSchema>;

export const PromotionEventModel: Model<PromotionEventDocument> =
  (mongoose.models.PromotionEvent as Model<PromotionEventDocument> | undefined) ??
  mongoose.model<PromotionEventDocument>('PromotionEvent', PromotionEventSchema);
