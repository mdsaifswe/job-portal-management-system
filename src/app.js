import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { openApiSpec } from './docs/openapi.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import { requestLogger } from './middleware/requestLogger.js';
import {
  applicationRouter,
  employerApplicationRouter,
  jobApplicationRouter
} from './modules/applications/application.routes.js';
import authRouter from './modules/auth/auth.routes.js';
import healthRouter from './modules/health/health.routes.js';
import { employerJobRouter, jobRouter } from './modules/jobs/job.routes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(',').map((o) => o.trim()),
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization']
    })
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(requestLogger);
  app.use('/api', apiRateLimiter);

  // Swagger / OpenAPI Documentation
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.get('/api-docs.json', (_req, res) => res.json(openApiSpec));

  // System Health
  app.use('/api/health', healthRouter);

  // Authentication (2 endpoints)
  app.use('/api/auth', authRouter);

  // Job Management + Apply sub-route (7 endpoints + 1 apply endpoint)
  app.use('/api/jobs', jobRouter);
  app.use('/api/jobs', jobApplicationRouter);
  app.use('/api/employer/jobs', employerJobRouter);

  // Application Management (5 endpoints)
  app.use('/api/applications', applicationRouter);
  app.use('/api/employer/applications', employerApplicationRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
