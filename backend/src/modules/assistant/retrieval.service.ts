import type { GeminiClient } from './gemini.client.js';
import type { KnowledgeHit, ListingHit, RetrievalHit, RetrievalInput } from './retrieval.model.js';
import type { RetrievalRepository } from './retrieval.repository.js';

export class RetrievalService {
  constructor(
    private readonly repo: RetrievalRepository,
    private readonly gemini: GeminiClient,
    private readonly embeddingModel: string,
  ) {}
  searchListings(_input: RetrievalInput): Promise<ListingHit[]> {
    throw new Error('not implemented');
  }
  searchKnowledge(_input: RetrievalInput): Promise<KnowledgeHit[]> {
    throw new Error('not implemented');
  }
  search(_input: RetrievalInput & { sources?: ('listing' | 'knowledge')[] }): Promise<RetrievalHit[]> {
    throw new Error('not implemented');
  }
}
