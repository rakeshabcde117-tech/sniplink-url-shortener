import mongoose from 'mongoose';

const urlSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  originalUrl: { type: String, required: true, maxlength: 2048 },
  shortCode: { type: String, required: true, unique: true, index: true, minlength: 3, maxlength: 32 },
  isCustomAlias: { type: Boolean, default: false },
  expiresAt: { type: Date, default: null },
  isActive: { type: Boolean, default: true },
  clickCount: { type: Number, default: 0, min: 0 }
}, { timestamps: true });

urlSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
urlSchema.index({ owner: 1, createdAt: -1 });

export const Url = mongoose.model('Url', urlSchema);
