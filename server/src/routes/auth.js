import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from '../models/User.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { authIpLimiter } from '../middleware/rateLimit.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const router = Router();
const registerSchema = z.object({
  name: z.string().trim().min(2).max(60),
  email: z.email().max(254),
  password: z.string().min(8).max(72)
});
const loginSchema = z.object({ email: z.email().max(254), password: z.string().min(1).max(72) });

function issueToken(user) {
  return jwt.sign({ email: user.email }, env.JWT_SECRET, {
    subject: String(user._id), expiresIn: env.JWT_EXPIRES_IN
  });
}

router.post('/register', authIpLimiter, asyncHandler(async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Check your name, email and password.', details: parsed.error.flatten().fieldErrors });

  const email = parsed.data.email.toLowerCase().trim();
  const existing = await User.exists({ email });
  if (existing) return res.status(409).json({ error: 'An account with this email already exists.' });

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  try {
    const user = await User.create({ name: parsed.data.name, email, passwordHash });
    return res.status(201).json({
      token: issueToken(user),
      user: { id: String(user._id), name: user.name, email: user.email }
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'An account with this email already exists.' });
    throw error;
  }
}));

router.post('/login', authIpLimiter, asyncHandler(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email and password.' });

  const user = await User.findOne({ email: parsed.data.email.toLowerCase().trim() }).select('+passwordHash');
  const matches = user ? await bcrypt.compare(parsed.data.password, user.passwordHash) : false;
  if (!matches) return res.status(401).json({ error: 'Incorrect email or password.' });

  return res.json({ token: issueToken(user), user: { id: String(user._id), name: user.name, email: user.email } });
}));

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id).select('name email').lean();
  if (!user) return res.status(401).json({ error: 'Account not found.' });
  return res.json({ user: { id: String(user._id), name: user.name, email: user.email } });
}));

export default router;
