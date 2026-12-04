import 'dotenv/config';
import { config } from './config.js';
import { app, authService } from './app.js';
import { sql } from './infrastructure/database.js';
import { connectRedis } from './infrastructure/redis.js';
import { startSessionCleanup } from './modules/auth/index.js';
import { createEmbeddingService, startEmbeddingJob } from './modules/assistant/index.js';
import { createServer } from 'node:http';
import { createSocialRealtime, socialStore } from './modules/social/realtime.js';

async function main(): Promise<void> {
  // Verify database connection
  await sql`SELECT 1`;
  console.log('PostgreSQL connected');
  startSessionCleanup(authService);
  startEmbeddingJob(
    config.geminiApiKey && config.geminiEmbedModel
      ? createEmbeddingService(sql, {
          apiKey: config.geminiApiKey,
          embedModel: config.geminiEmbedModel,
          batchSize: config.embedBatchSize,
        })
      : null,
  );

  // Redis only caches housing lists; the housing service falls back to
  // PostgreSQL when it is unavailable, so a cache outage must not stop startup.
  try {
    await connectRedis();
  } catch (error) {
    console.error('Redis unavailable, continuing without cache:', error);
  }

  const server = createServer(app);
  const realtime = await createSocialRealtime(server, {
    origins: (process.env.SOCIAL_SOCKET_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean),
    store: socialStore(sql), redisUrl: config.redisUrl,
    redisPrefix: process.env.SOCIAL_REDIS_PREFIX ?? 'social',
  });
  app.get('/api/social/realtime/status', (_req, res) => res.json({ fanout: realtime.degraded ? 'degraded' : 'ready' }));
  const shutdown = () => { void realtime.close().finally(() => server.close()); };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  server.listen(config.port, config.host, () => {
    console.log(`Server listening on http://${config.host}:${config.port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
