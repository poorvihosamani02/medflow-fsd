import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const AuditLogSchema = new Schema(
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
    timestamp: {
      type: String,
      required: true,
    },
    actor: {
      type: String,
      required: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ['RECEPTIONIST', 'PHYSICIAN', 'ADMIN'],
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    target: {
      type: String,
      required: true,
      trim: true,
    },
    details: {
      type: String,
      required: true,
      trim: true,
    },
    queueType: {
      type: String,
      enum: ['OUTPATIENT', 'INPATIENT'],
    },
  },
  {
    collection: 'audit_logs',
    versionKey: false,
  },
);

AuditLogSchema.index({ hospitalId: 1, id: 1 }, { unique: true });
AuditLogSchema.index({ hospitalId: 1, timestamp: -1 });

export type AuditLogDocument = InferSchemaType<typeof AuditLogSchema>;

export const AuditLogModel: Model<AuditLogDocument> =
  (mongoose.models.AuditLog as Model<AuditLogDocument> | undefined) ??
  mongoose.model<AuditLogDocument>('AuditLog', AuditLogSchema);
