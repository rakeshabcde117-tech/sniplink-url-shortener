import mongoose from 'mongoose';

const clickSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true },
  urlId: { type: mongoose.Schema.Types.ObjectId, ref: 'Url', required: true, index: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  clickedAt: { type: Date, required: true, index: true },
  referrerHost: { type: String, default: 'Direct' },
  device: { type: String, default: 'Unknown' },
  browser: { type: String, default: 'Other' },
  os: { type: String, default: 'Other' },
  ipHash: { type: String, required: true }
}, { versionKey: false });

clickSchema.index({ urlId: 1, clickedAt: -1 });
clickSchema.index({ ownerId: 1, clickedAt: -1 });

export const Click = mongoose.model('Click', clickSchema);
