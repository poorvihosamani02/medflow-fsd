import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const HospitalResourceSchema = new Schema(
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
    name: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['OR_SUITE', 'INPATIENT_BED', 'ICU_BED', 'CONSULT_ROOM', 'DIAGNOSTIC'],
      required: true,
    },
    total: {
      type: Number,
      required: true,
      min: 1,
    },
    inUse: {
      type: Number,
      required: true,
      min: 0,
    },
    location: {
      type: String,
      required: true,
      trim: true,
    },
    notes: {
      type: String,
      trim: true,
    },
  },
  {
    collection: 'resources',
    timestamps: true,
    versionKey: false,
  },
);

HospitalResourceSchema.index({ hospitalId: 1, id: 1 }, { unique: true });

export type HospitalResourceDocument = InferSchemaType<typeof HospitalResourceSchema>;

export const ResourceModel: Model<HospitalResourceDocument> =
  (mongoose.models.HospitalResource as Model<HospitalResourceDocument> | undefined) ??
  mongoose.model<HospitalResourceDocument>('HospitalResource', HospitalResourceSchema);
