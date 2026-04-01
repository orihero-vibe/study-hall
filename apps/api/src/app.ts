import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';

import { defaultLimiter } from './middleware/rateLimiter.js';

import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import parentsRoutes from './routes/parents.js';
import tutorsRoutes from './routes/tutors.js';
import locationsRoutes from './routes/locations.js';
import sessionsRoutes from './routes/sessions.js';
import messagesRoutes from './routes/messages.js';
import paymentsRoutes from './routes/payments.js';
import adminRoutes from './routes/admin.js';
import webhooksRoutes from './routes/webhooks.js';

const app = express();

// Security headers
app.use(helmet());

// CORS — tighten allowed origins in production
app.use(cors());

// Response compression
app.use(compression());

// Request logging
app.use(morgan('combined'));

// Raw body MUST be parsed before express.json() for Stripe webhook signature verification
app.use('/webhooks/stripe', express.raw({ type: 'application/json' }));

// JSON body parser for all other routes
app.use(express.json({ limit: '10mb' }));

// Default rate limiter applied globally
app.use(defaultLimiter);

// Health check — no auth, no rate limit override needed
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API routes
app.use('/auth', authRoutes);
app.use('/users', usersRoutes);
app.use('/parents', parentsRoutes);
app.use('/tutors', tutorsRoutes);
app.use('/locations', locationsRoutes);
app.use('/sessions', sessionsRoutes);
app.use('/messages', messagesRoutes);
app.use('/payments', paymentsRoutes);
app.use('/admin', adminRoutes);
app.use('/webhooks', webhooksRoutes);

// 404 catch-all
app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Not found' });
});

export default app;
