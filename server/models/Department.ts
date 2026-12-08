import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const DepartmentSchema = new Schema(
  {
    hospitalId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    floor: {
      type: String,
      required: true,
      trim: true,
    },
    opdQuota: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
    },
    ipdQuota: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
    },
    headDoctorId: {
      type: String,
      trim: true,
    },
  },
  {
    collection: 'departments',
    timestamps: true,
    versionKey: false,
  },
);

DepartmentSchema.index({ hospitalId: 1, code: 1 }, { unique: true });

export type DepartmentDocument = InferSchemaType<typeof DepartmentSchema>;

export const DepartmentModel: Model<DepartmentDocument> =
  (mongoose.models.Department as Model<DepartmentDocument> | undefined) ??
  mongoose.model<DepartmentDocument>('Department', DepartmentSchema);
