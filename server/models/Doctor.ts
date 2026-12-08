import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const DoctorQualificationSchema = new Schema(
  {
    id: { type: String, required: true },
    degree: { type: String, required: true, trim: true },
    field: { type: String, required: true, trim: true },
    institution: { type: String, required: true, trim: true },
    year: { type: Number, required: true },
    honors: { type: String, trim: true },
  },
  { _id: false },
);

const DoctorExperienceSchema = new Schema(
  {
    id: { type: String, required: true },
    role: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true },
    institution: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    startYear: { type: Number, required: true },
    endYear: { type: Number, default: null },
    summary: { type: String, required: true, trim: true },
    notableOutcome: { type: String, trim: true },
  },
  { _id: false },
);

const DoctorSchema = new Schema(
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
    credentials: {
      type: String,
      required: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    roleType: {
      type: String,
      enum: ['CONSULTING', 'WORKING'],
      required: true,
    },
    departmentCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    licenseNumber: {
      type: String,
      required: true,
      trim: true,
    },
    avatarUrl: {
      type: String,
      default: '',
      trim: true,
    },
    avatarCrop: {
      type: String,
      enum: ['default', 'tight'],
    },
    yearsExperience: {
      type: Number,
      required: true,
      min: 0,
    },
    proceduresPerformed: {
      type: Number,
      default: 0,
      min: 0,
    },
    publicationsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    bio: {
      type: String,
      required: true,
      trim: true,
    },
    consultationHours: {
      type: String,
      default: '',
      trim: true,
    },
    surgicalDays: {
      type: String,
      default: '',
      trim: true,
    },
    officeRoom: {
      type: String,
      default: '',
      trim: true,
    },
    languages: {
      type: [String],
      default: ['English'],
    },
    boardCertifications: {
      type: [String],
      default: [],
    },
    specialties: {
      type: [String],
      default: [],
    },
    acceptsOutpatient: {
      type: Boolean,
      required: true,
    },
    acceptsInpatient: {
      type: Boolean,
      required: true,
    },
    qualifications: {
      type: [DoctorQualificationSchema],
      default: [],
    },
    experienceHistory: {
      type: [DoctorExperienceSchema],
      default: [],
    },
  },
  {
    collection: 'doctors',
    timestamps: true,
    versionKey: false,
  },
);

DoctorSchema.index({ hospitalId: 1, id: 1 }, { unique: true });
DoctorSchema.index({ hospitalId: 1, departmentCode: 1, roleType: 1 });

export type DoctorDocument = InferSchemaType<typeof DoctorSchema>;

export const DoctorModel: Model<DoctorDocument> =
  (mongoose.models.Doctor as Model<DoctorDocument> | undefined) ??
  mongoose.model<DoctorDocument>('Doctor', DoctorSchema);
