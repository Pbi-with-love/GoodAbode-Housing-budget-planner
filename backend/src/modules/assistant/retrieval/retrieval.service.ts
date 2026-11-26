import { createHash } from 'node:crypto';
import { redisClient } from '../../../infrastructure/redis.js';
import { AppError } from '../../../shared/errors.js';
import { EMBEDDING_DIM, type GeminiClient } from '../llm/gemini.client.js';
import { fuseRrf, type KnowledgeHit, type ListingHit, type RetrievalHit, type RetrievalInput } from './retrieval.model.js';
import type { RetrievalRepository } from './retrieval.repository.js';

const CANDIDATES = 50;
const TTL = 604800; // 7 days
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 20;

type Query = { q: string; limit: number; vec: number[] | null };

export class RetrievalService {
  constructor(
    private readonly repo: RetrievalRepository,
    private readonly gemini: GeminiClient,
    private readonly embeddingModel: string,
  ) {}

  async searchListings(input: RetrievalInput): Promise<ListingHit[]> {
    const q = await this.prepare(input);
    return (await this.listings(q, input)).slice(0, q.limit);
  }

  async searchKnowledge(input: RetrievalInput): Promise<KnowledgeHit[]> {
    const q = await this.prepare(input);
    return (await this.knowledge(q)).slice(0, q.limit);
  }

  async search(input: RetrievalInput & { sources?: ('listing' | 'knowledge')[] }): Promise<RetrievalHit[]> {
    const sources = input.sources ?? ['listing', 'knowledge'];
    const q = await this.prepare(input);
    const [l, k] = await Promise.all([
      sources.includes('listing') ? this.listings(q, input) : [],
      sources.includes('knowledge') ? this.knowledge(q) : [],
    ]);
    const id = (h: RetrievalHit) => (h.source === 'listing' ? h.listing_id : h.chunk_id);
    // Disjoint key sets, so sorting the two fused lists equals RRF over all four legs.
    return [...l, ...k]
      .sort((a, b) =>
        b.score - a.score || (a.source === b.source ? 0 : a.source === 'listing' ? -1 : 1) || (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0))
      .slice(0, q.limit);
  }

  private async listings(q: Query, input: RetrievalInput): Promise<ListingHit[]> {
    const f = input.filters ?? {};
    const legs = await Promise.all([
      this.repo.listingText(q.q, f, CANDIDATES),
      ...(q.vec ? [this.repo.listingVector(q.vec, this.embeddingModel, f, CANDIDATES)] : []),
    ]);
    return fuseRrf(legs, (h) => h.listing_id).map((h) => ({ source: 'listing' as const, ...h }));
  }

  private async knowledge(q: Query): Promise<KnowledgeHit[]> {
    const legs = await Promise.all([
      this.repo.knowledgeText(q.q, CANDIDATES),
      ...(q.vec ? [this.repo.knowledgeVector(q.vec, this.embeddingModel, CANDIDATES)] : []),
    ]);
    return fuseRrf(legs, (h) => h.chunk_id).map((h) => ({ source: 'knowledge' as const, ...h }));
  }

  /** Validates input, then embeds the question (cached); vec is null when embedding fails. */
  private async prepare(input: RetrievalInput): Promise<Query> {
    const q = input.question.trim();
    if (q === '' || q.length > 500) throw AppError.badRequest('Question must be 1 to 500 characters.', 'invalid_question');
    const limit = input.limit ?? DEFAULT_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw AppError.badRequest(`Limit must be a whole number from 1 to ${MAX_LIMIT}.`, 'invalid_limit');
    }
    return { q, limit, vec: await this.embedQuery(q.replace(/\s+/g, ' ').toLowerCase()) };
  }

  private async embedQuery(norm: string): Promise<number[] | null> {
    const key = 'assistant:qemb:' + createHash('sha256').update(`${this.embeddingModel}\n${norm}`).digest('hex');
    try {
      const cached = await redisClient.get(key);
      if (cached) {
        const v: unknown = JSON.parse(cached);
        if (Array.isArray(v) && v.length === EMBEDDING_DIM && v.every((x) => typeof x === 'number')) return v;
      }
    } catch {
      // Redis error or bad JSON: treat as a miss
    }
    let vec: number[];
    try {
      vec = (await this.gemini.embed([norm], 'RETRIEVAL_QUERY'))[0]!;
    } catch (err) {
      console.error('Query embedding failed, using full-text only:', err);
      return null;
    }
    try {
      await redisClient.set(key, JSON.stringify(vec), { EX: TTL });
    } catch {
      // Ignore Redis write error
    }
    return vec;
  }
}
