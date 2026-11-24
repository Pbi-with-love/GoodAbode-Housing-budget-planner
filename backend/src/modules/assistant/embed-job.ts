import type { EmbeddingService } from './embedding.service.js';
export function startEmbeddingJob(_service: Pick<EmbeddingService, 'run'> | null): NodeJS.Timeout | undefined {
  throw new Error('not implemented');
}
