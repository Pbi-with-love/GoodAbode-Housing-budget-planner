import { fakeEmbedder } from './fake-embedder.js';
import {
  formatReport,
  parseEvalFixture,
  readOnly,
  recordingEmbedder,
  runRetrievalEval,
  scoreRanking,
} from '../../../src/modules/assistant/retrieval/retrieval-eval.js';
import type { Coverage } from '../../../src/modules/assistant/retrieval/retrieval-eval.repository.js';
import type { Embedder } from '../../../src/modules/assistant/llm/embedder.js';
import type { KnowledgeHit, ListingHit, RetrievalHit } from '../../../src/modules/assistant/retrieval/retrieval.model.js';

const L = (title: string, id = `id-${title}`): ListingHit => ({ source: 'listing', listing_id: id, title, content: '', score: 0 });
const K = (title: string, heading: string | null = null, id = `${title}/${heading}`): KnowledgeHit => ({
  source: 'knowledge', chunk_id: id, title, heading, url: null, content: '', score: 0,
});
const q = (id: string, extra: object = {}) => ({
  id, question: `question ${id}`, sources: ['listing'] as ('listing' | 'knowledge')[], expect: { listings: ['A'] }, ...extra,
});
const coverage: Coverage = {
  published_listings: 3, published_without_chunk: 0, listing_chunks_other_model: 0,
  knowledge_chunks: 4, knowledge_chunks_other_model: 0, knowledge_titles: [{ title: 'T', chunks: 4 }],
};

function setup(opts: { inner?: Embedder; fused?: RetrievalHit[]; text?: RetrievalHit[]; known?: { listingNames?: string[] } } = {}) {
  const inner = opts.inner ?? fakeEmbedder('m1');
  const embedder = recordingEmbedder(inner);
  const search = vi.fn(async (input: { question: string }) => {
    try { await embedder.embed([input.question], 'RETRIEVAL_QUERY'); } catch { /* like the real service */ }
    return opts.fused ?? [L('A')];
  });
  const repo = {
    listingText: vi.fn(async () => (opts.text ?? [L('A')]) as any),
    listingVector: vi.fn(async () => [L('A')] as any),
    knowledgeText: vi.fn(async () => [] as any),
    knowledgeVector: vi.fn(async () => [] as any),
  };
  const sleep = vi.fn(async () => {});
  const deps = {
    service: { search } as any, repo, embedder, sleep,
    known: { listingNames: new Set(opts.known?.listingNames ?? ['A']), knowledge: [{ title: 'T', heading: 'H' }] },
    coverage, amenityKeys: ['sauna'] as readonly string[], delayMs: 1000,
  };
  return { deps, search, repo, sleep, inner };
}

describe('recordingEmbedder', () => {
  it('records the vector and the error', async () => {
    const inner = fakeEmbedder('m1');
    const rec = recordingEmbedder(inner);
    expect(rec.embedModel).toBe('m1');
    const out = await rec.embed(['x'], 'RETRIEVAL_QUERY');
    expect(rec.last.vec).toEqual(out[0]);
    expect(rec.last.error).toBeNull();
    rec.reset();
    expect(rec.last).toEqual({ vec: null, error: null });

    const bad = fakeEmbedder('m1');
    bad.failOnCall = 1;
    const rec2 = recordingEmbedder(bad);
    await expect(rec2.embed(['x'], 'RETRIEVAL_QUERY')).rejects.toThrow();
    expect(rec2.last.vec).toBeNull();
    expect(rec2.last.error).toBeTruthy();
  });
});

describe('parseEvalFixture', () => {
  const fx = (questions: unknown[]) => ({ version: 1, reviewed_by: 'x', questions });
  const many = Array.from({ length: 26 }, (_, i) => q(`q${i}`));

  it('accepts a valid fixture', () => {
    const out = parseEvalFixture(fx(many));
    expect(out.length).toBeGreaterThanOrEqual(25);
    expect(new Set(out.map((x) => x.id)).size).toBe(out.length);
  });
  it('rejects duplicate ids', () => {
    expect(() => parseEvalFixture(fx([q('a'), q('a')]))).toThrow(/a/);
  });
  it('rejects empty expect', () => {
    expect(() => parseEvalFixture(fx([q('a', { expect: {} })]))).toThrow();
  });
  it('rejects knowledge expect without the knowledge source', () => {
    expect(() => parseEvalFixture(fx([q('a', { sources: ['listing'], expect: { knowledge: [{ title: 'T' }] } })]))).toThrow();
  });
  it('rejects a blank or 501-char question', () => {
    expect(() => parseEvalFixture(fx([q('a', { question: '   ' })]))).toThrow();
    expect(() => parseEvalFixture(fx([q('a', { question: 'x'.repeat(501) })]))).toThrow();
  });
});

describe('scoreRanking', () => {
  it('hit, recall and reciprocal rank', () => {
    const hits = [L('X'), L('A'), L('Y'), L('B')];
    const expect_ = { listings: ['A', 'B', 'C'] };
    expect(scoreRanking(hits, expect_, 8)).toEqual({ hit: 1, recall: 2 / 3, rr: 1 / 2 });
    expect(scoreRanking(hits, expect_, 1)).toEqual({ hit: 0, recall: 0, rr: 0 });
  });
  it('counts one FAQ title once', () => {
    const hits = [K('T', 'h1'), K('T', 'h2'), K('T', 'h3')];
    expect(scoreRanking(hits, { knowledge: [{ title: 'T' }] }, 8)).toMatchObject({ recall: 1, rr: 1 });
  });
  it('matches heading when given', () => {
    const hits = [K('T', 'H1'), K('U', 'x'), K('T', 'H2')];
    expect(scoreRanking(hits, { knowledge: [{ title: 'T', heading: 'H2' }] }, 8).rr).toBeCloseTo(1 / 3);
  });
  it('does not match a listing name against a FAQ title', () => {
    expect(scoreRanking([K('A')], { listings: ['A'] }, 8).hit).toBe(0);
  });
});

describe('runRetrievalEval', () => {
  it('stale names are excluded and reported', async () => {
    const { deps } = setup({ fused: [L('A')] });
    const r = await runRetrievalEval(deps, [q('a', { expect: { listings: ['A', 'Z'] } }) as any]);
    expect(r.questions[0]!.stale).toEqual(['Z']);
    expect(r.questions[0]!.scores.fused![8]!.recall).toBe(1);
  });

  it('all-stale question is skipped', async () => {
    const { deps } = setup();
    const r = await runRetrievalEval(deps, [q('a'), q('z', { expect: { listings: ['Z'] } }) as any]);
    expect(r.questions.find((x) => x.id === 'z')!.skipped).toBe(true);
    expect(r.mean.fused[8]!.n).toBe(1);
  });

  it('one embed call per question shared with the vector leg', async () => {
    const { deps, repo, inner } = setup();
    await runRetrievalEval(deps, [q('a') as any, q('b') as any]);
    expect((inner as any).calls).toHaveLength(2);
    const [vec, model] = (repo.listingVector.mock.calls as any[][])[0]!;
    expect(vec).toEqual((await fakeEmbedder('m1').embed(['question a'], 'RETRIEVAL_QUERY'))[0]);
    expect(model).toBe('m1');
  });

  it('vector mode off when embedding fails', async () => {
    const inner = fakeEmbedder('m1');
    inner.failOnCall = 1;
    const { deps, repo } = setup({ inner });
    const r = await runRetrievalEval(deps, [q('a') as any]);
    expect(r.questions[0]!.vectorOff).toBe(true);
    expect(r.questions[0]!.scores.vector).toBeNull();
    expect(repo.listingVector).not.toHaveBeenCalled();
    expect(repo.knowledgeVector).not.toHaveBeenCalled();
    expect(r.questions[0]!.scores.fused).not.toBeNull();
    expect(r.questions[0]!.scores.text).not.toBeNull();
  });

  it('429 is flagged and printed', async () => {
    const inner: Embedder = { embedModel: 'm1', embed: () => Promise.reject(new Error('429 RESOURCE_EXHAUSTED')) };
    const { deps } = setup({ inner });
    const r = await runRetrievalEval(deps, [q('a') as any]);
    expect(r.questions[0]!.rateLimited).toBe(true);
    const out = formatReport(r);
    expect(out).toContain('Gemini rate limit (429) on: a');
    expect(out).toContain('--delay-ms');
  });

  it('respects sources', async () => {
    const { deps, repo, search } = setup();
    await runRetrievalEval(deps, [q('a', { sources: ['knowledge'], expect: { knowledge: [{ title: 'T' }] } }) as any]);
    expect(repo.listingText).not.toHaveBeenCalled();
    expect(repo.listingVector).not.toHaveBeenCalled();
    expect(repo.knowledgeText).toHaveBeenCalled();
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ sources: ['knowledge'], limit: 20 }));
  });

  it('fixture filters go through mapListingFilters', async () => {
    const { deps, repo, search } = setup();
    await runRetrievalEval(deps, [q('a', { filters: { max_rent: '700' } }) as any]);
    expect(repo.listingText).toHaveBeenCalledWith('question a', { max_rent: 700 }, 50);
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ filters: { max_rent: 700 } }));

    const s2 = setup();
    await expect(
      runRetrievalEval(s2.deps, [q('b', { filters: { amenities: ['pool'] } }) as any]),
    ).rejects.toThrow();
    expect(s2.search).not.toHaveBeenCalled();
  });

  it('sleeps between questions only', async () => {
    const { deps, sleep } = setup();
    await runRetrievalEval(deps, [q('a') as any, q('b') as any, q('c') as any]);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it('text and vector rankings merge sources like search', async () => {
    const h1 = L('A', 'l1');
    const k1 = K('T', 'H', 'c1');
    const { deps, repo } = setup();
    repo.listingText.mockResolvedValue([h1] as any);
    repo.knowledgeText.mockResolvedValue([k1] as any);
    const r = await runRetrievalEval(deps, [
      q('a', { sources: ['listing', 'knowledge'], expect: { listings: ['A'], knowledge: [{ title: 'T' }] } }) as any,
    ]);
    // equal RRF score, key asc: 'knowledge:c1' < 'listing:l1' so the FAQ chunk is rank 1, the listing rank 2
    expect(r.questions[0]!.scores.text![8]).toEqual({ hit: 1, recall: 1, rr: 1 });
    expect(r.questions[0]!.firstRank.text).toBe(1);
    expect(scoreRanking([k1, h1], { listings: ['A'] }, 8).rr).toBe(1 / 2);
  });

  it('means average scored questions; vector n counts only vector runs', async () => {
    const inner = fakeEmbedder('m1');
    inner.failOnCall = 2;
    const { deps } = setup({ inner });
    const r = await runRetrievalEval(deps, [q('a') as any, q('b') as any]);
    expect(r.mean.fused[8]!.n).toBe(2);
    expect(r.mean.vector[8]!.n).toBe(1);
  });
});

describe('formatReport', () => {
  it('prints the table and misses', async () => {
    const { deps } = setup({ fused: [L('X')], text: [L('X')] });
    const r = await runRetrievalEval(deps, [q('a') as any]);
    const out = formatReport(r);
    for (const s of ['hit@8', 'MRR@20', 'fused', 'text', 'vector', 'miss']) expect(out).toContain(s);
    expect(out).toMatch(/\ba\b.*miss|miss.*\ba\b/s);
  });
});

describe('readOnly', () => {
  it('opens a read-only transaction', async () => {
    const begin = vi.fn(async (_mode: string, fn: (tx: unknown) => unknown) => fn('tx'));
    const fn = vi.fn(async () => 42);
    await expect(readOnly({ begin } as any, fn)).resolves.toBe(42);
    expect(begin).toHaveBeenCalledWith('read only', fn);
  });
});
