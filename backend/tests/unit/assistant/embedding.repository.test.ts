import type postgres from 'postgres';
import { EmbeddingRepository } from '../../../src/modules/assistant/embedding/embedding.repository.js';

type SqlMock = ReturnType<typeof vi.fn>;
const fakeSql = (result: unknown = []) => vi.fn().mockResolvedValue(result) as unknown as postgres.Sql;
const text = (sql: postgres.Sql) =>
  ((sql as unknown as SqlMock).mock.calls[0]![0] as string[]).join('?').replace(/\s+/g, ' ');
const values = (sql: postgres.Sql) => (sql as unknown as SqlMock).mock.calls[0]!.slice(1);

describe('EmbeddingRepository', () => {
  it('upsertListingChunks casts the vector and upserts on listing_id', async () => {
    const sql = fakeSql();
    await new EmbeddingRepository(sql).upsertListingChunks([
      { listing_id: 'l1', content: 'c', content_hash: 'h', model: 'm', embedding: [0.6, 0.8] },
    ]);
    expect(text(sql)).toContain('::extensions.vector');
    expect(text(sql)).toContain('ON CONFLICT (listing_id)');
    expect(values(sql).flat(2)).toContain('[0.6,0.8]');
  });

  it('deleteKnowledgeExcept keeps only current keys', async () => {
    const sql = fakeSql();
    await new EmbeddingRepository(sql).deleteKnowledgeExcept([
      { source: 'faq/a.md', chunk_index: 0 },
      { source: 'faq/b.md', chunk_index: 3 },
    ]);
    expect(sql).toHaveBeenCalledTimes(1);
    expect(text(sql)).toContain('DELETE FROM assistant_knowledge_chunks');
    const bound = JSON.stringify(values(sql));
    expect(bound).toContain('faq/a.md');
    expect(bound).toContain('faq/b.md');
  });

  it('listListingSources does not filter by status', async () => {
    const sql = fakeSql();
    await new EmbeddingRepository(sql).listListingSources();
    expect(text(sql)).not.toContain('status =');
  });
});
