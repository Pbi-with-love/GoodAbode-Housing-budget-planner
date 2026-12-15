import type { EmbeddingTrigger } from './embedding-trigger.js';

export function createEmbeddingTrigger(_settings: { embedLambda?: { name: string; region: string } }): EmbeddingTrigger {
  throw new Error('not implemented');
}
