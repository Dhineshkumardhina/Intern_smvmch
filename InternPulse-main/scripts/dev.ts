import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from '../server/index.js';
import { startSessionScheduler } from '../server/sessionScheduler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');

async function startDevServer() {
  const app = createApiApp();
  const port = Number(process.env.DEV_PORT || 3000);

  const vite = await createViteServer({
    root: appRoot,
    server: {
      middlewareMode: true,
      hmr: process.env.DISABLE_HMR !== 'true',
    },
    appType: 'spa',
  });

  app.use(vite.middlewares);

  app.listen(port, '0.0.0.0', () => {
    startSessionScheduler();
    console.log(`[InternPulse Dev + Neon API] Ready at http://localhost:${port}`);
  });
}

startDevServer().catch((err) => {
  console.error('[InternPulse Dev] Failed to start:', err);
  process.exit(1);
});
