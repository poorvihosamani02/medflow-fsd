import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const RevokedTokenSchema = new Schema(
  {
    jti: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'revoked_tokens',
    versionKey: false,
  },
);

// Automatically purge expired revocations from MongoDB
RevokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RevokedTokenDocument = InferSchemaType<typeof RevokedTokenSchema>;

export const RevokedTokenModel: Model<RevokedTokenDocument> =
  (mongoose.models.RevokedToken as Model<RevokedTokenDocument> | undefined) ??
  mongoose.model<RevokedTokenDocument>('RevokedToken', RevokedTokenSchema);

