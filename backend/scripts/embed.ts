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
const { createEmbeddingService } = await import('../src/modules/assistant/index.js');

try {
  const service = createEmbeddingService(sql, {
    apiKey: config.geminiApiKey,
    embedModel: config.geminiEmbedModel,
    batchSize: config.embedBatchSize,
  });
  console.log(await service.run({ force: process.argv.includes('--rebuild') }));
} finally {
  await sql.end();
}
