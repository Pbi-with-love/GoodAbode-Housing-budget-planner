import type postgres from 'postgres';
export interface ListingSource {
  id: string; name: string; housing_type: string; address: string; postal_code: string; city: string;
  description: string | null; amenities: string[]; latitude: number; longitude: number;
}
export interface EmbedState { content_hash: string; model: string }
export interface ListingChunkRow { listing_id: string; content: string; content_hash: string; model: string; embedding: number[] }
export interface KnowledgeChunkRow {
  source: string; chunk_index: number; title: string; heading: string | null; url: string | null;
  content: string; content_hash: string; model: string; embedding: number[];
}
const vec = (v: number[]) => `[${v.join(',')}]`;
const toState = (rows: { key: string; content_hash: string; model: string }[]) =>
  new Map(rows.map((r) => [r.key, { content_hash: r.content_hash, model: r.model }]));

export class EmbeddingRepository {
  constructor(private readonly sql: postgres.Sql) {}

  /** Every status is embedded; unpublished listings are filtered at query time. */
  listListingSources(): Promise<ListingSource[]> {
    return this.sql<ListingSource[]>`
      SELECT h.id, h.name, h.housing_type, l.address, l.postal_code, l.city, h.description,
             COALESCE(array_agg(a.name ORDER BY a.name) FILTER (WHERE a.name IS NOT NULL), '{}') AS amenities,
             l.latitude::float8 AS latitude, l.longitude::float8 AS longitude
      FROM housing_options h
      JOIN locations l ON l.id = h.location_id
      LEFT JOIN housing_amenities ha ON ha.housing_id = h.id
      LEFT JOIN amenities a ON a.id = ha.amenity_id
      GROUP BY h.id, l.id
      ORDER BY h.id
    `;
  }

  async listingState(): Promise<Map<string, EmbedState>> {
    return toState(await this.sql`SELECT listing_id::text AS key, content_hash, model FROM assistant_listing_chunks`);
  }

  async upsertListingChunks(rows: ListingChunkRow[]): Promise<void> {
    for (const r of rows) {
      await this.sql`
        INSERT INTO assistant_listing_chunks (listing_id, content, content_hash, model, embedding)
        VALUES (${r.listing_id}, ${r.content}, ${r.content_hash}, ${r.model}, ${vec(r.embedding)}::extensions.vector)
        ON CONFLICT (listing_id) DO UPDATE
        SET content = EXCLUDED.content, content_hash = EXCLUDED.content_hash, model = EXCLUDED.model,
            embedding = EXCLUDED.embedding, updated_at = now()
      `;
    }
  }

  async knowledgeState(): Promise<Map<string, EmbedState>> {
    return toState(
      await this.sql`SELECT source || '#' || chunk_index AS key, content_hash, model FROM assistant_knowledge_chunks`,
    );
  }

  async upsertKnowledgeChunks(rows: KnowledgeChunkRow[]): Promise<void> {
    for (const r of rows) {
      await this.sql`
        INSERT INTO assistant_knowledge_chunks
          (source, chunk_index, title, heading, url, content, content_hash, model, embedding)
        VALUES (${r.source}, ${r.chunk_index}, ${r.title}, ${r.heading}, ${r.url}, ${r.content},
                ${r.content_hash}, ${r.model}, ${vec(r.embedding)}::extensions.vector)
        ON CONFLICT (source, chunk_index) DO UPDATE
        SET title = EXCLUDED.title, heading = EXCLUDED.heading, url = EXCLUDED.url, content = EXCLUDED.content,
            content_hash = EXCLUDED.content_hash, model = EXCLUDED.model, embedding = EXCLUDED.embedding,
            updated_at = now()
      `;
    }
  }

  /** Returns how many rows were deleted. */
  async deleteKnowledgeExcept(keys: { source: string; chunk_index: number }[]): Promise<number> {
    const res = await this.sql`
      DELETE FROM assistant_knowledge_chunks c
      WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(${JSON.stringify(keys)}::text::jsonb) AS k(source text, chunk_index int)
        WHERE k.source = c.source AND k.chunk_index = c.chunk_index
      )
    `;
    return res.count ?? 0;
  }
}
