import type postgres from 'postgres';
import { listingFilterSql, type ListingFilters } from '../../housing/housing.repository.js';
import type { KnowledgeHit, ListingHit, RetrievalFilters } from './retrieval.model.js';

type Row<T> = Omit<T, 'source' | 'score'>;
type ListingRow = { listing_id: string; name: string; content: string };
type KnowledgeRow = { id: string; title: string; heading: string | null; url: string | null; content: string };

const toListing = (r: ListingRow): Row<ListingHit> => ({ listing_id: r.listing_id, title: r.name, content: r.content });
const toKnowledge = (r: KnowledgeRow): Row<KnowledgeHit> => ({
  chunk_id: r.id, title: r.title, heading: r.heading, url: r.url, content: r.content,
});

export class RetrievalRepository {
  constructor(private readonly sql: postgres.Sql) {}

  /** OR over the question's terms (plainto_tsquery alone ANDs them). Build one per use, never share. */
  private tsq(q: string) {
    return this.sql`replace(plainto_tsquery('english', ${q}::text)::text, '&', '|')::tsquery`;
  }

  private filters(f: RetrievalFilters) {
    return listingFilterSql(this.sql, f as ListingFilters);
  }

  async listingText(q: string, filters: RetrievalFilters, n: number): Promise<Row<ListingHit>[]> {
    const rows = await this.sql<ListingRow[]>`
      SELECT c.listing_id, h.name, c.content
      FROM assistant_listing_chunks c
      JOIN housing_options h ON h.id = c.listing_id
      JOIN locations l ON l.id = h.location_id
      WHERE h.status = 'published' ${this.filters(filters)} AND c.tsv @@ ${this.tsq(q)}
      ORDER BY ts_rank_cd(c.tsv, ${this.tsq(q)}) DESC, c.listing_id
      LIMIT ${n}
    `;
    return rows.map(toListing);
  }

  // shortcut: exact scan, add HNSW + hnsw.iterative_scan past ~10k rows.
  async listingVector(vec: number[], model: string, filters: RetrievalFilters, n: number): Promise<Row<ListingHit>[]> {
    const v = JSON.stringify(vec);
    const rows = await this.sql<ListingRow[]>`
      SELECT c.listing_id, h.name, c.content
      FROM assistant_listing_chunks c
      JOIN housing_options h ON h.id = c.listing_id
      JOIN locations l ON l.id = h.location_id
      WHERE h.status = 'published' ${this.filters(filters)} AND c.model = ${model}
      ORDER BY c.embedding <=> ${v}::extensions.vector, c.listing_id
      LIMIT ${n}
    `;
    return rows.map(toListing);
  }

  async knowledgeText(q: string, n: number): Promise<Row<KnowledgeHit>[]> {
    const rows = await this.sql<KnowledgeRow[]>`
      SELECT c.id, c.title, c.heading, c.url, c.content
      FROM assistant_knowledge_chunks c
      WHERE c.tsv @@ ${this.tsq(q)}
      ORDER BY ts_rank_cd(c.tsv, ${this.tsq(q)}) DESC, c.id
      LIMIT ${n}
    `;
    return rows.map(toKnowledge);
  }

  async knowledgeVector(vec: number[], model: string, n: number): Promise<Row<KnowledgeHit>[]> {
    const v = JSON.stringify(vec);
    const rows = await this.sql<KnowledgeRow[]>`
      SELECT c.id, c.title, c.heading, c.url, c.content
      FROM assistant_knowledge_chunks c
      WHERE c.model = ${model}
      ORDER BY c.embedding <=> ${v}::extensions.vector, c.id
      LIMIT ${n}
    `;
    return rows.map(toKnowledge);
  }
}
