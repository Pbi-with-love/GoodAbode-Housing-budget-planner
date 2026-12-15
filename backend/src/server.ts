import 'dotenv/config';
import { config } from './config.js';
import { app, authService } from './app.js';
import { sql } from './infrastructure/database.js';
import { connectRedis, redisClient } from './infrastructure/redis.js';
import { startSessionCleanup } from './modules/auth/index.js';
import { startEmbeddingJob } from './modules/assistant/index.js';
import { buildEmbeddingService } from './modules/assistant/embedding/embedding.factory.js';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createSocialRealtime, socialStore } from './modules/social/realtime.js';
import { startMediaSweep } from './modules/social/media.sweep.js';

async function main(): Promise<void> {
  // Verify database connection
  await sql`SELECT 1`;
  console.log('PostgreSQL connected');
  const sessionCleanup = startSessionCleanup(authService);
  // shortcut: the sweep only walks local disk, so it is off with S3; add StorageDriver.list for S3 when orphaned uploads matter.
  const mediaSweep = config.s3 ? undefined : startMediaSweep(sql, config.mediaRoot);
  if (config.embedLambda) console.log(`Embedding job runs in Lambda ${config.embedLambda.name}`);
  const embeddingJob = config.embedLambda
    ? undefined
    : startEmbeddingJob(
        config.geminiApiKey && config.geminiEmbedModel
          ? buildEmbeddingService(
              sql,
              { apiKey: config.geminiApiKey, embedModel: config.geminiEmbedModel, batchSize: config.embedBatchSize },
              join(import.meta.dirname, '..', 'knowledge'),
            )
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
    trustedProxies: (process.env.SOCIAL_TRUSTED_PROXY_IPS ?? '').split(',').map(ip => ip.trim()).filter(Boolean),
  });
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(sessionCleanup);
    if (mediaSweep) clearInterval(mediaSweep);
    if (embeddingJob) clearInterval(embeddingJob);
    const deadline = setTimeout(() => process.exit(1), 10000);
    void (async () => {
      await realtime.close();
      if (redisClient.isOpen) await redisClient.quit().catch(() => {});
      await sql.end({ timeout: 5 });
    })().then(() => { clearTimeout(deadline); process.exit(0); }, () => { clearTimeout(deadline); process.exit(1); });
  };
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
