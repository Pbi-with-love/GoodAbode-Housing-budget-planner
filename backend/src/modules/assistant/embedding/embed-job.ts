import type { EmbeddingService } from './embedding.service.js';

const DAY = 24 * 60 * 60 * 1000;

export function startEmbeddingJob(service: Pick<EmbeddingService, 'run'> | null): NodeJS.Timeout | undefined {
  if (!service) {
    console.log('Embedding job skipped: GEMINI_API_KEY or GEMINI_EMBED_MODEL not set');
    return undefined;
  }
  const run = () => {
    service.run().catch((err: unknown) => {
      console.error('Embedding run failed:', err);
    });
  };
  run();
  return setInterval(run, DAY).unref();
}
