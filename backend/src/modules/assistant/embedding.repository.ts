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
export class EmbeddingRepository {
  constructor(private readonly sql: postgres.Sql) {}
  listListingSources(): Promise<ListingSource[]> { throw new Error('not implemented'); }
  listingState(): Promise<Map<string, EmbedState>> { throw new Error('not implemented'); }
  upsertListingChunks(_rows: ListingChunkRow[]): Promise<void> { throw new Error('not implemented'); }
  knowledgeState(): Promise<Map<string, EmbedState>> { throw new Error('not implemented'); }
  upsertKnowledgeChunks(_rows: KnowledgeChunkRow[]): Promise<void> { throw new Error('not implemented'); }
  deleteKnowledgeExcept(_keys: { source: string; chunk_index: number }[]): Promise<number> { throw new Error('not implemented'); }
}
