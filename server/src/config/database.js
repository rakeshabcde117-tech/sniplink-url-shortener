import mongoose from 'mongoose';
import { env } from './env.js';
import { User } from '../models/User.js';
import { Url } from '../models/Url.js';
import { Click } from '../models/Click.js';

export async function connectDatabase() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGO_URI, {
    autoIndex: false,
    serverSelectionTimeoutMS: 10_000
  });
  // Create declared indexes explicitly at startup, including in production mode.
  // For large production collections, move this step into a dedicated migration job.
  await Promise.all([User.createIndexes(), Url.createIndexes(), Click.createIndexes()]);
  console.info('[mongo] connected; indexes verified');
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
