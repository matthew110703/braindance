import mongoose, { Schema, Document } from "mongoose";

export interface IApiCache extends Document {
  key: string;
  payload: unknown;
  expiresAt: Date;
  updatedAt: Date;
}

const ApiCacheSchema = new Schema<IApiCache>(
  {
    key: { type: String, required: true, unique: true, index: true },
    payload: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const ApiCacheModel =
  mongoose.models.ApiCache || mongoose.model<IApiCache>("ApiCache", ApiCacheSchema);
