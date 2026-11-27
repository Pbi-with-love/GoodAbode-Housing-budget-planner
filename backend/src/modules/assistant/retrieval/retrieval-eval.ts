import type postgres from 'postgres';
import { z } from 'zod';
import type { EmbedTask, Embedder } from '../llm/embedder.js';
import type { RetrievalService } from './retrieval.service.js';
import type { RetrievalRepository } from './retrieval.repository.js';
import { fuseRrf, type RetrievalHit } from './retrieval.model.js';
import { mapListingFilters } from './listing-filters.js';
import type { Coverage } from './retrieval-eval.repository.js';

export type ExpectedKnowledge = { title: string; heading?: string };
export type EvalQuestion = {
  id: string; question: string; sources: ('listing' | 'knowledge')[];
  filters?: Record<string, unknown>; expect: { listings?: string[]; knowledge?: ExpectedKnowledge[] };
};
export type Mode = 'fused' | 'text' | 'vector';
export type Score = { hit: number; recall: number; rr: number };
export type QuestionResult = {
  id: string; stale: string[]; skipped: boolean; vectorOff: boolean; rateLimited: boolean;
  scores: Record<Mode, Record<number, Score> | null>; firstRank: Record<Mode, number | null>;
};
export type EvalReport = {
  questions: QuestionResult[]; ks: number[];
  mean: Record<Mode, Record<number, Score & { n: number }>>;
  coverage: Coverage;
};

const expectedKnowledge = z.object({ title: z.string().min(1), heading: z.string().min(1).optional() });
const questionSchema = z.object({
  id: z.string().min(1), question: z.string().trim().min(1).max(500),
  sources: z.array(z.enum(['listing', 'knowledge'])).min(1), filters: z.record(z.unknown()).optional(),
  expect: z.object({ listings: z.array(z.string().min(1)).optional(), knowledge: z.array(expectedKnowledge).optional() }),
});

export function parseEvalFixture(raw: unknown): EvalQuestion[] {
  const root = z.object({ version: z.literal(1), reviewed_by: z.string(), questions: z.array(questionSchema) }).parse(raw);
  const ids = new Set<string>();
  return root.questions.map((q) => {
    if (ids.has(q.id)) throw new Error(`Duplicate question id: ${q.id}`);
    ids.add(q.id);
    const fail = (message: string): never => { throw new Error(`Question ${q.id}: ${message}`); };
    if (new Set(q.sources).size !== q.sources.length) fail('sources must not contain duplicates');
    if (!(q.expect.listings?.length || q.expect.knowledge?.length)) fail('expect must contain at least one item');
    if (q.expect.listings?.length && !q.sources.includes('listing')) fail('listing expect requires listing source');
    if (q.expect.knowledge?.length && !q.sources.includes('knowledge')) fail('knowledge expect requires knowledge source');
    return q;
  });
}

export function recordingEmbedder(inner: Embedder): Embedder & { last: { vec: number[] | null; error: unknown }; reset(): void } {
  const rec: Embedder & { last: { vec: number[] | null; error: unknown }; reset(): void } = {
    embedModel: inner.embedModel,
    last: { vec: null, error: null },
    reset() { rec.last = { vec: null, error: null }; },
    async embed(texts: string[], task: EmbedTask) {
      try {
        const result = await inner.embed(texts, task);
        rec.last = { vec: result[0] ?? null, error: null };
        return result;
      } catch (error) {
        rec.last = { vec: null, error };
        throw error;
      }
    },
  };
  return rec;
}

function matches(hit: RetrievalHit, expected: EvalQuestion['expect']): boolean {
  if (hit.source === 'listing') return expected.listings?.includes(hit.title) ?? false;
  return expected.knowledge?.some((item) => item.title === hit.title && (item.heading === undefined || item.heading === hit.heading)) ?? false;
}

export function scoreRanking(hits: RetrievalHit[], expect: EvalQuestion['expect'], k: number): Score {
  const top = hits.slice(0, k);
  const expectedCount = (expect.listings?.length ?? 0) + (expect.knowledge?.length ?? 0);
  const found = new Set<string>();
  let first = 0;
  top.forEach((hit, index) => {
    if (!matches(hit, expect)) return;
    if (!first) first = index + 1;
    const key = hit.source === 'listing' ? `l:${hit.title}` : `k:${hit.title}:${expect.knowledge?.find((item) => item.title === hit.title && (item.heading === undefined || item.heading === hit.heading))?.heading ?? '*'}`;
    found.add(key);
  });
  return { hit: first ? 1 : 0, recall: expectedCount ? Math.min(found.size, expectedCount) / expectedCount : 0, rr: first ? 1 / first : 0 };
}

export function readOnly<T>(sql: postgres.Sql, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return sql.begin('read only', fn) as Promise<T>;
}

export async function runRetrievalEval(deps: {
  service: Pick<RetrievalService, 'search'>;
  repo: Pick<RetrievalRepository, 'listingText' | 'listingVector' | 'knowledgeText' | 'knowledgeVector'>;
  embedder: ReturnType<typeof recordingEmbedder>;
  known: { listingNames: Set<string>; knowledge: ExpectedKnowledge[] };
  coverage: Coverage; amenityKeys: readonly string[];
  delayMs: number; sleep?: (ms: number) => Promise<void>;
}, questions: EvalQuestion[], ks = [8, 20]): Promise<EvalReport> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const results: QuestionResult[] = [];
  for (const [index, question] of questions.entries()) {
    const mapped = mapListingFilters(question.filters ?? {}, deps.amenityKeys);
    if (mapped.dropped.length) throw new Error(`Question ${question.id}: unsupported filters: ${mapped.dropped.map((x) => x.field).join(', ')}`);
    const stale: string[] = [];
    const listings = (question.expect.listings ?? []).filter((name) => {
      if (deps.known.listingNames.has(name)) return true;
      stale.push(name); return false;
    });
    const knowledge = (question.expect.knowledge ?? []).filter((item) => {
      if (deps.known.knowledge.some((known) => known.title === item.title && (item.heading === undefined || known.heading === item.heading))) return true;
      stale.push(`knowledge ${item.title}${item.heading ? ` / ${item.heading}` : ''}`); return false;
    });
    const expect = { ...(listings.length ? { listings } : {}), ...(knowledge.length ? { knowledge } : {}) };
    if (!listings.length && !knowledge.length) {
      results.push({ id: question.id, stale, skipped: true, vectorOff: false, rateLimited: false, scores: { fused: null, text: null, vector: null }, firstRank: { fused: null, text: null, vector: null } });
      if (index < questions.length - 1) await sleep(deps.delayMs);
      continue;
    }
    deps.embedder.reset();
    const q = question.question.trim();
    const sources = question.sources;
    const fused = await deps.service.search({ question: q, filters: mapped.filters, sources, limit: 20 });
    const textLegs: RetrievalHit[][] = [];
    if (sources.includes('listing')) textLegs.push((await deps.repo.listingText(q, mapped.filters, 50)).map((h) => ({ ...h, source: 'listing' } as RetrievalHit)));
    if (sources.includes('knowledge')) textLegs.push((await deps.repo.knowledgeText(q, 50)).map((h) => ({ ...h, source: 'knowledge' } as RetrievalHit)));
    const key = (h: RetrievalHit) => h.source === 'listing' ? `listing:${h.listing_id}` : `knowledge:${h.chunk_id}`;
    const text = fuseRrf(textLegs, key);
    const vectorOff = deps.embedder.last.vec === null;
    let vector: RetrievalHit[] = [];
    if (!vectorOff) {
      const vec = deps.embedder.last.vec!;
      const legs: RetrievalHit[][] = [];
      if (sources.includes('listing')) legs.push((await deps.repo.listingVector(vec, deps.embedder.embedModel, mapped.filters, 50)).map((h) => ({ ...h, source: 'listing' } as RetrievalHit)));
      if (sources.includes('knowledge')) legs.push((await deps.repo.knowledgeVector(vec, deps.embedder.embedModel, 50)).map((h) => ({ ...h, source: 'knowledge' } as RetrievalHit)));
      vector = fuseRrf(legs, key);
    }
    const rankings: Record<Mode, RetrievalHit[] | null> = { fused, text, vector: vectorOff ? null : vector };
    const scores = {} as QuestionResult['scores'];
    const firstRank = {} as QuestionResult['firstRank'];
    for (const mode of ['fused', 'text', 'vector'] as const) {
      const ranking = rankings[mode];
      if (!ranking) { scores[mode] = null; firstRank[mode] = null; continue; }
      scores[mode] = Object.fromEntries(ks.map((k) => [k, scoreRanking(ranking, expect, k)]));
      const first = ranking.findIndex((hit) => matches(hit, expect));
      firstRank[mode] = first >= 0 && first < 20 ? first + 1 : null;
    }
    const error = deps.embedder.last.error;
    results.push({ id: question.id, stale, skipped: false, vectorOff, rateLimited: /429|RESOURCE_EXHAUSTED/i.test(String(error)), scores, firstRank });
    if (index < questions.length - 1) await sleep(deps.delayMs);
  }
  const mean = {} as EvalReport['mean'];
  for (const mode of ['fused', 'text', 'vector'] as const) {
    mean[mode] = Object.fromEntries(ks.map((k) => {
      const scored = results.map((r) => r.scores[mode]?.[k]).filter((s): s is Score => s !== undefined);
      const n = scored.length;
      return [k, { hit: n ? scored.reduce((a, s) => a + s.hit, 0) / n : 0, recall: n ? scored.reduce((a, s) => a + s.recall, 0) / n : 0, rr: n ? scored.reduce((a, s) => a + s.rr, 0) / n : 0, n }];
    }));
  }
  return { questions: results, ks, mean, coverage: deps.coverage };
}

export function formatReport(r: EvalReport): string {
  const scored = r.questions.filter((q) => !q.skipped).length;
  const off = r.questions.filter((q) => q.vectorOff).length;
  const lines = [`Embedding model: ${r.questions.length && off === r.questions.length ? 'vector legs off' : 'configured'}`, `Questions scored: ${scored}; skipped: ${r.questions.filter((q) => q.skipped).length}; vector-off: ${off}`];
  lines.push(`mode ${r.ks.flatMap((k) => [`hit@${k}`, `recall@${k}`, `MRR@${k}`]).join(' ')} n`);
  for (const mode of ['fused', 'text', 'vector'] as const) {
    const vals = r.ks.flatMap((k) => { const s = r.mean[mode][k]!; return [s.hit, s.recall, s.rr].map((n) => n.toFixed(3)); });
    const n = Math.max(0, ...r.ks.map((k) => r.mean[mode][k]!.n));
    lines.push(`${mode} ${vals.join(' ')} ${n}`);
  }
  const c = r.coverage;
  lines.push(`Coverage: published listings ${c.published_listings}; published without chunk ${c.published_without_chunk}; listing chunks other model ${c.listing_chunks_other_model}; knowledge chunks ${c.knowledge_chunks}; knowledge chunks other model ${c.knowledge_chunks_other_model}`);
  lines.push('Fused misses at k=8:');
  for (const q of r.questions.filter((x) => !x.skipped && x.scores.fused?.[8]?.hit === 0)) {
    lines.push(`${q.id} fused ${q.firstRank.fused ?? 'miss'} text ${q.firstRank.text ?? 'miss'} vector ${q.firstRank.vector ?? 'miss'}`);
  }
  const stale = r.questions.flatMap((q) => q.stale.map((item) => `${q.id}: ${item}`));
  lines.push(`Stale items: ${stale.length ? stale.join('; ') : 'none'}`);
  const limited = r.questions.filter((q) => q.rateLimited).map((q) => q.id);
  if (limited.length) lines.push(`Gemini rate limit (429) on: ${limited.join(', ')}. Vector results for these are missing; rerun with a larger --delay-ms or check aistudio.google.com/rate-limit.`);
  return lines.join('\n');
}
