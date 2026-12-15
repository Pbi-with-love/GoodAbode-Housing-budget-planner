import type postgres from 'postgres';
import { EmbeddingService } from './embedding.service.js';

export function buildEmbeddingService(
  _sql: postgres.Sql,
  _gemini: { apiKey: string; embedModel: string; batchSize: number },
  _knowledgeDir: string,
): EmbeddingService {
  throw new Error('not implemented');
}
