import { join } from 'node:path';
import postgres from 'postgres';
import { config } from '../config.js';
import { buildEmbeddingService } from '../modules/assistant/embedding/embedding.factory.js';

// An SQS batch is only a "something changed" signal: one run covers every message, and a throw sends the whole batch back for retry.
export async function handler(_event?: { Records?: unknown[] }): Promise<{ embedded: number; unchanged: number; deleted: number }> {
  const { geminiApiKey: apiKey, geminiEmbedModel: embedModel } = config;
  if (!apiKey || !embedModel) throw new Error('GEMINI_API_KEY and GEMINI_EMBED_MODEL must be set');
  // Own client per invocation, not the `sql` singleton: a warm container would reuse one already ended.
  const sql = postgres(config.databaseUrl, { max: config.databaseMaxConnections, prepare: false });
  try {
    const service = buildEmbeddingService(
      sql,
      { apiKey, embedModel, batchSize: config.embedBatchSize },
      join(import.meta.dirname, 'knowledge'),
    );
    const counts = await service.run();
    console.log('Embedding run', counts);
    return counts;
  } finally {
    await sql.end();
  }
}
