import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { swaggerSpec } from './config/swagger';
import { apiLimiter } from './middleware/rateLimit';
import { connectDB } from './config/db';
import { waitForRealtimeReady } from './sockets/realtime';
import { notFound, errorHandler } from './middleware/error';
import authRoutes from './routes/auth.routes';
import userRoutes from './routes/user.routes';
import projectRoutes from './routes/project.routes';
import taskRoutes from './routes/task.routes';
import dashboardRoutes from './routes/dashboard.routes';
import analyticsRoutes from './routes/analytics.routes';
import notificationRoutes from './routes/notification.routes';
import workspaceRoutes from './routes/workspace.routes';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: env.corsOrigins.includes('*') ? true : env.corsOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ success: true, message: 'FlowForge API is running', time: new Date().toISOString() });
  });

  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    customSiteTitle: 'FlowForge API Docs',
  }));

  // Serverless Functions may start cold or handle multiple requests per instance.
  // Reuse the MongoDB connection and initialize the optional shared Socket.IO
  // adapter before controllers emit room events.
  app.use('/api', (_req, _res, next) => {
    Promise.all([connectDB(), waitForRealtimeReady()])
      .then(() => next())
      .catch(next);
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/workspace', workspaceRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
