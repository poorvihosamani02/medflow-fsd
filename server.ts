import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { connectDatabase, disconnectDatabase } from './server/config/db.ts';
import { getConfig } from './server/config/env.ts';
import { errorHandler } from './server/middleware/errorHandler.ts';
import { createApiRouter } from './server/routes/apiRoutes.ts';

async function startServer() {
  const config = getConfig();

  // Connect to MongoDB Atlas before accepting traffic (no silent JSON fallback)
  await connectDatabase();

  const app = express();

  const allowedOrigins =
    config.corsOrigin === '*'
      ? true
      : config.corsOrigin
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));

  // Mount MongoDB-backed REST API routes
  app.use('/api', createApiRouter());

  // Centralized API error handler
  app.use('/api', errorHandler);

  if (config.isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`MedFlow server running on http://localhost:${config.port} (${config.nodeEnv})`);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n[MedFlow] Received ${signal}. Closing HTTP server and MongoDB connection...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error(
    '[MedFlow Startup Error]',
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
});
