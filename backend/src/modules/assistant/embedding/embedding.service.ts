import { createHash } from 'node:crypto';
import { config } from '../../../config.js';
import { DEFAULT_NEARBY_M } from '../../places/places.model.js';
import { ASSISTANT_PLACE_CATEGORIES, type AssistantPlaces } from '../places/assistant-places.js';
import { buildListingText } from './listing-chunks.js';
import type { GeminiClient } from '../llm/gemini.client.js';
import type { KnowledgeChunk } from './knowledge.js';
import type { EmbeddingRepository } from './embedding.repository.js';
import type { DestinationService } from '../../destination/destination.service.js';
export class EmbeddingService {
  constructor(
    private readonly repo: EmbeddingRepository,
    private readonly gemini: GeminiClient,
    private readonly loadKnowledge: () => Promise<KnowledgeChunk[]>,
    private readonly geo: { places: Pick<AssistantPlaces, 'nearest'>; destinations: Pick<DestinationService, 'estimates'> },
  ) {}
  async run({ force = false }: { force?: boolean } = {}): Promise<{ embedded: number; unchanged: number; deleted: number }> {
    const model = this.gemini.embedModel;
    const sha = (t: string) => createHash('sha256').update(t).digest('hex');
    const stale = (state: Map<string, { content_hash: string; model: string }>, key: string, hash: string) => {
      const s = state.get(key);
      return force || !s || s.content_hash !== hash || s.model !== model;
    };
    /** Embeds in batches and saves each batch before the next, so a quota cut-off keeps finished work. */
    const embedAll = async <T extends { text: string }>(items: T[], save: (batch: (T & { embedding: number[] })[]) => Promise<void>) => {
      for (let i = 0; i < items.length; i += config.embedBatchSize) {
        const batch = items.slice(i, i + config.embedBatchSize);
        const vectors = await this.gemini.embed(batch.map((b) => b.text), 'RETRIEVAL_DOCUMENT');
        await save(batch.map((b, j) => ({ ...b, embedding: vectors[j]! })));
      }
    };

    const listingState = await this.repo.listingState();
    const listings = (await this.repo.listListingSources()).map((l) => {
      const point = { latitude: l.latitude, longitude: l.longitude };
      const nearby = this.geo.places.nearest(point, ASSISTANT_PLACE_CATEGORIES).filter((n) => n.distance_m <= DEFAULT_NEARBY_M);
      const campus = this.geo.destinations.estimates(point)[0]?.destination.display_name ?? null;
      const text = buildListingText({ ...l, nearby, campus });
      return { id: l.id, text, hash: sha(text) };
    });
    const staleListings = listings.filter((l) => stale(listingState, l.id, l.hash));
    await embedAll(staleListings, (batch) =>
      this.repo.upsertListingChunks(
        batch.map((b) => ({ listing_id: b.id, content: b.text, content_hash: b.hash, model, embedding: b.embedding })),
      ),
    );

    const knowledgeState = await this.repo.knowledgeState();
    const knowledge = (await this.loadKnowledge()).map((k) => ({ ...k, hash: sha(k.text) }));
    const staleKnowledge = knowledge.filter((k) => stale(knowledgeState, `${k.source}#${k.chunk_index}`, k.hash));
    await embedAll(staleKnowledge, (batch) =>
      this.repo.upsertKnowledgeChunks(
        batch.map((b) => ({
          source: b.source, chunk_index: b.chunk_index, title: b.title, heading: b.heading, url: b.url,
          content: b.text.slice(b.text.indexOf('\n\n') + 2), content_hash: b.hash, model, embedding: b.embedding,
        })),
      ),
    );
    const deleted = await this.repo.deleteKnowledgeExcept(
      knowledge.map((k) => ({ source: k.source, chunk_index: k.chunk_index })),
    );

    const embedded = staleListings.length + staleKnowledge.length;
    return { embedded, unchanged: listings.length + knowledge.length - embedded, deleted };
  }
}
