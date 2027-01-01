import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { isCoachConfigured, runCoachRequest } from './server/coachHandler.ts';
import { authorizeCoachRequest } from './server/coachAuth.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/coach/status', async (req, res) => {
    const auth = await authorizeCoachRequest(req.get('authorization'));
    if (!auth.ok) {
      res.status(auth.status).json({ error: auth.error });
      return;
    }
    res.json({ configured: isCoachConfigured() });
  });

  app.post('/api/coach', async (req, res) => {
    try {
      const auth = await authorizeCoachRequest(req.get('authorization'));
      if (!auth.ok) {
        res.status(auth.status).json({ error: auth.error });
        return;
      }
      const result = await runCoachRequest(req.body ?? {});
      res.status(result.status).json(result.body);
    } catch {
      res.status(500).json({ error: 'Unexpected server error while running AI review.' });
    }
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Ledger server listening on http://localhost:${PORT}`);
  });
}

void startServer();
