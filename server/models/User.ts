import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const UserSchema = new Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['RECEPTIONIST', 'PHYSICIAN', 'ADMIN'],
      required: true,
    },
    hospitalId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
    },
    subtitle: {
      type: String,
      required: true,
      trim: true,
    },
    departmentCode: {
      type: String,
      trim: true,
      uppercase: true,
    },
    doctorId: {
      type: String,
      trim: true,
    },
    doctorRoleType: {
      type: String,
      enum: ['CONSULTING', 'WORKING'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    collection: 'users',
    timestamps: true,
    versionKey: false,
  },
);

UserSchema.index({ hospitalId: 1, role: 1 });

export type UserDocument = InferSchemaType<typeof UserSchema>;

export const UserModel: Model<UserDocument> =
  (mongoose.models.User as Model<UserDocument> | undefined) ??
  mongoose.model<UserDocument>('User', UserSchema);

