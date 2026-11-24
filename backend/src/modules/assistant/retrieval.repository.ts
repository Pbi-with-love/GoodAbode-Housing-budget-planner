import type postgres from 'postgres';
import type { KnowledgeHit, ListingHit, RetrievalFilters } from './retrieval.model.js';

type Row<T> = Omit<T, 'source' | 'score'>;

export class RetrievalRepository {
  constructor(private readonly sql: postgres.Sql) {}
  listingText(_q: string, _filters: RetrievalFilters, _n: number): Promise<Row<ListingHit>[]> {
    throw new Error('not implemented');
  }
  listingVector(_vec: number[], _model: string, _filters: RetrievalFilters, _n: number): Promise<Row<ListingHit>[]> {
    throw new Error('not implemented');
  }
  knowledgeText(_q: string, _n: number): Promise<Row<KnowledgeHit>[]> {
    throw new Error('not implemented');
  }
  knowledgeVector(_vec: number[], _model: string, _n: number): Promise<Row<KnowledgeHit>[]> {
    throw new Error('not implemented');
  }
}
