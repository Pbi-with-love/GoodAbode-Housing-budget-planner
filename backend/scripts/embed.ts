/**
 * Runs the embedding job once. --rebuild re-embeds everything.
 *
 *   cd backend && npm run embed:run   (or embed:rebuild)
 */
import 'dotenv/config';

const { config } = await import('../src/config.js');
if (!config.geminiApiKey || !config.geminiEmbedModel) {
  console.error('Set GEMINI_API_KEY and GEMINI_EMBED_MODEL in backend/.env first.');
  process.exit(1);
}
const { sql } = await import('../src/infrastructure/database.js');
const { buildEmbeddingService } = await import('../src/modules/assistant/embedding/embedding.factory.js');
const { join } = await import('node:path');

try {
  const service = buildEmbeddingService(
    sql,
    { apiKey: config.geminiApiKey, embedModel: config.geminiEmbedModel, batchSize: config.embedBatchSize },
    join(import.meta.dirname, '..', 'knowledge'),
  );
  console.log(await service.run({ force: process.argv.includes('--rebuild') }));
} finally {
  await sql.end();
}
