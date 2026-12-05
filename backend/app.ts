import express from 'express';
import fs from 'fs';
import path from 'path';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env';
import authRoutes from './modules/auth/auth.routes';
import userRoutes from './modules/users/users.routes';
import applicationRoutes from './modules/applications/applications.routes';
import deadlineRoutes from './modules/deadlines/deadlines.routes';
import requirementsRoutes from './modules/requirements/requirements.routes';
import eligibilityRoutes from './modules/eligibility/eligibility.routes';
import jdIntelligenceRoutes, { applicationJdIntelligenceRouter } from './modules/jd-intelligence/jd-intelligence.routes';
import skillsRoutes from './modules/skills/skills.routes';
import dashboardRoutes from './modules/dashboard/dashboard.routes';
import { errorHandler } from './middleware/error.middleware';
import { apiRateLimiter } from './middleware/rateLimiter.middleware';

export function createApp(): express.Application {
  const app = express();

  // Security HTTP Headers
  app.use(helmet());

  // CORS Configuration
  app.use(
    cors({
      origin: env.ALLOWED_ORIGINS.split(','),
      credentials: true,
    })
  );

  // Payload Parsers
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // General Rate Limiter
  app.use('/api', apiRateLimiter);

  // API Routes
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/applications', applicationRoutes);
  app.use('/api/v1/deadlines', deadlineRoutes);
  app.use('/api/v1/applications/:id/requirements', requirementsRoutes);
  app.use('/api/v1/applications/:id/eligibility', eligibilityRoutes);
  app.use('/api/v1/jd-intelligence', jdIntelligenceRoutes);
  app.use('/api/v1/applications/:id/jd-intelligence', applicationJdIntelligenceRouter);
  app.use('/api/v1/applications/:id/skill-gap', skillsRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);

  const frontendDirectory = path.resolve(process.cwd(), 'dist/frontend');
  const frontendIndex = path.join(frontendDirectory, 'index.html');
  if (env.NODE_ENV === 'production' && fs.existsSync(frontendIndex)) {
    app.use(express.static(frontendDirectory, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(frontendIndex, (error) => { if (error) next(error); });
    });
  }


  // 404 Fallback Handler
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Route ${req.method} ${req.url} does not exist.`,
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Global Error Handler
  app.use(errorHandler);

  return app;
}
