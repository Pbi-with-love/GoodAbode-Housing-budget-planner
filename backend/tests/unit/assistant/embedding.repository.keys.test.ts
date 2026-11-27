import type postgres from 'postgres';
import { EmbeddingRepository } from '../../../src/modules/assistant/embedding/embedding.repository.js';

it('deleteKnowledgeExcept sends keys as text then casts to jsonb', async () => {
  const fn = vi.fn().mockResolvedValue([]);
  await new EmbeddingRepository(fn as unknown as postgres.Sql).deleteKnowledgeExcept([{ source: 'a', chunk_index: 0 }]);
  expect((fn.mock.calls[0]![0] as string[]).join('?')).toContain('::text::jsonb');
});
