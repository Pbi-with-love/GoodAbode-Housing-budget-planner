import type { GeminiClient } from './gemini.client.js';
import type { KnowledgeChunk } from './knowledge.js';
import type { EmbeddingRepository } from './embedding.repository.js';
import type { PlacesService } from '../places/places.service.js';
import type { DestinationService } from '../destination/destination.service.js';
export class EmbeddingService {
  constructor(
    private readonly repo: EmbeddingRepository,
    private readonly gemini: GeminiClient,
    private readonly loadKnowledge: () => Promise<KnowledgeChunk[]>,
    private readonly geo: { places: Pick<PlacesService, 'nearest'>; destinations: Pick<DestinationService, 'estimates'> },
  ) {}
  run(_opts: { force?: boolean } = {}): Promise<{ embedded: number; unchanged: number; deleted: number }> {
    throw new Error('not implemented');
  }
}
