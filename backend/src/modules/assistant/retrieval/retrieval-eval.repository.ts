import type postgres from 'postgres';

export type Coverage = {
  published_listings: number;
  published_without_chunk: number;
  listing_chunks_other_model: number;
  knowledge_chunks: number;
  knowledge_chunks_other_model: number;
  knowledge_titles: { title: string; chunks: number }[];
};

type CountRow = { n: number };

export class EvalRepository {
  constructor(private readonly sql: postgres.Sql | postgres.TransactionSql) {}

  async publishedListingNames(): Promise<string[]> {
    const rows = await this.sql<{ name: string }[]>`
      SELECT name FROM housing_options WHERE status = 'published'
    `;
    return rows.map((row) => row.name);
  }

  async knowledgeKeys(): Promise<{ title: string; heading: string | null }[]> {
    return this.sql<{ title: string; heading: string | null }[]>`
      SELECT DISTINCT title, heading FROM assistant_knowledge_chunks
    `;
  }

  async coverage(model: string): Promise<Coverage> {
    const [published, withoutChunk, listingOther, knowledge, knowledgeOther, titles] = await Promise.all([
      this.sql<CountRow[]>`SELECT count(*)::int AS n FROM housing_options WHERE status = 'published'`,
      this.sql<CountRow[]>`SELECT count(*)::int AS n FROM housing_options h WHERE h.status = 'published' AND NOT EXISTS (SELECT 1 FROM assistant_listing_chunks c WHERE c.listing_id = h.id)`,
      this.sql<CountRow[]>`SELECT count(*)::int AS n FROM assistant_listing_chunks WHERE model <> ${model}`,
      this.sql<CountRow[]>`SELECT count(*)::int AS n FROM assistant_knowledge_chunks`,
      this.sql<CountRow[]>`SELECT count(*)::int AS n FROM assistant_knowledge_chunks WHERE model <> ${model}`,
      this.sql<{ title: string; chunks: number }[]>`SELECT title, count(*)::int AS chunks FROM assistant_knowledge_chunks GROUP BY title ORDER BY title`,
    ]);
    return {
      published_listings: published[0]?.n ?? 0,
      published_without_chunk: withoutChunk[0]?.n ?? 0,
      listing_chunks_other_model: listingOther[0]?.n ?? 0,
      knowledge_chunks: knowledge[0]?.n ?? 0,
      knowledge_chunks_other_model: knowledgeOther[0]?.n ?? 0,
      knowledge_titles: titles.map((row) => ({ title: row.title, chunks: row.chunks })),
    };
  }
}
