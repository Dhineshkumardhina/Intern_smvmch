import fs from 'node:fs';
import path from 'node:path';
import express, { Express, Request, Response } from 'express';
import { createAuthRouter } from './auth.js';
import { appRoot, checkDatabaseHealth } from './db.js';
import { createQueryRouter } from './queryRouter.js';
import { createStorageRouter } from './storageRouter.js';
import { startSessionScheduler } from './sessionScheduler.js';

/**
 * Creates the Express API app (/livez, /api/health, /api/auth, /api/db, /api/storage)
 * without static SPA fallback so dev servers can attach Vite middleware directly.
 */
export function createApiApp(): Express {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.use((req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/livez', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', service: 'internpulse-smvmch', database: 'neon-postgres' });
  });

  app.get('/api/health', async (_req: Request, res: Response) => {
    const db = await checkDatabaseHealth();
    const status = db.ok ? 200 : 503;
    res.status(status).json({
      status: db.ok ? 'UP' : 'DOWN',
      provider: 'neon',
      institution: 'SMVMCH',
      database: db,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRouter());
  app.use('/api/db', createQueryRouter());
  app.use('/api/storage', createStorageRouter());

  return app;
}

/**
 * Builds the production Express application serving Neon APIs and built static assets.
 */
export function createApp(): Express {
  const app = createApiApp();
  const distDir = path.join(appRoot, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/|\/livez$).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
  return app;
}

const currentFile = path.resolve(process.argv[1] || '');
const isDirectLaunch = currentFile.endsWith('server.js') || currentFile.endsWith(path.join('server', 'index.ts'));

if (isDirectLaunch) {
  const port = Number(process.env.PORT || 3001);
  const app = createApp();
  startSessionScheduler();
  app.listen(port, '0.0.0.0', () => {
    console.log(`[InternPulse Neon Server] Listening on http://0.0.0.0:${port}`);
  });
}
