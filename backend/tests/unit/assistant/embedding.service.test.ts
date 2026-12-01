import { createHash } from 'node:crypto';
import type { EmbeddingService as Svc } from '../../../src/modules/assistant/embedding/embedding.service.js';
import type { KnowledgeChunk } from '../../../src/modules/assistant/embedding/knowledge.js';
import { fakeEmbedder } from './fake-embedder.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const listing = (n: number) => ({
  id: `l${n}`, name: `Home ${n}`, housing_type: 'studio', address: `Street ${n}`, postal_code: '33100',
  city: 'Tampere', description: `Text ${n}`, amenities: ['Sauna'], latitude: 61.5, longitude: 23.7,
});
const chunk = (source: string, i = 0): KnowledgeChunk => ({
  source, chunk_index: i, title: 'T', heading: null, url: null, text: `knowledge ${source} ${i}`,
});

function fakeRepo(listings: ReturnType<typeof listing>[], knowledge: Map<string, any> = new Map()) {
  const lstate = new Map<string, { content_hash: string; model: string }>();
  const repo = {
    listListingSources: vi.fn(async () => listings),
    listingState: vi.fn(async () => lstate),
    upsertListingChunks: vi.fn(async (rows: any[]) => {
      for (const r of rows) lstate.set(r.listing_id, { content_hash: r.content_hash, model: r.model });
    }),
    knowledgeState: vi.fn(async () => knowledge),
    upsertKnowledgeChunks: vi.fn(async () => {}),
    deleteKnowledgeExcept: vi.fn(async () => 1),
  };
  return { repo, lstate };
}

const geo = {
  places: { nearest: vi.fn(() => [] as any[]) },
  destinations: { estimates: vi.fn(() => [{ destination: { display_name: 'TAMK — Main Campus' } }] as any[]) },
};

async function setup(opts: { listings?: number; knowledge?: KnowledgeChunk[]; model?: string; kstate?: Map<string, any>; load?: () => Promise<KnowledgeChunk[]> } = {}) {
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  vi.stubEnv('EMBED_BATCH_SIZE', '2');
  vi.resetModules();
  const { EmbeddingService } = await import('../../../src/modules/assistant/embedding/embedding.service.js');
  const { repo, lstate } = fakeRepo(
    Array.from({ length: opts.listings ?? 3 }, (_, i) => listing(i + 1)),
    opts.kstate,
  );
  const embedder = fakeEmbedder(opts.model ?? 'm-embed');
  const service: Svc = new EmbeddingService(repo as any, embedder, opts.load ?? (async () => opts.knowledge ?? []), geo as any);
  return { service, repo, lstate, embedder };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const embeddedTexts = (g: ReturnType<typeof fakeEmbedder>) => g.calls.flatMap((c) => c.texts);

describe('EmbeddingService.run', () => {
  it('embeds missing rows', async () => {
    const { service, embedder } = await setup();
    const res = await service.run();
    expect(embeddedTexts(embedder)).toHaveLength(3);
    expect(embedder.calls.every((c) => c.task === 'RETRIEVAL_DOCUMENT')).toBe(true);
    expect(res.embedded).toBe(3);
  });

  it('skips unchanged rows', async () => {
    const { service, embedder } = await setup();
    await service.run();
    embedder.calls.length = 0;
    const res = await service.run();
    expect(embedder.calls).toHaveLength(0);
    expect(res).toMatchObject({ embedded: 0, unchanged: 3 });
  });

  it('re-embeds when text changes', async () => {
    const { service, embedder, lstate } = await setup();
    await service.run();
    embedder.calls.length = 0;
    lstate.set('l2', { content_hash: 'different', model: 'm-embed' });
    await service.run();
    expect(embeddedTexts(embedder)).toHaveLength(1);
    expect(embeddedTexts(embedder)[0]).toContain('Home 2');
  });

  it('re-embeds when the model changes', async () => {
    const { service, embedder, lstate } = await setup();
    await service.run();
    embedder.calls.length = 0;
    for (const [k, v] of lstate) lstate.set(k, { ...v, model: 'old' });
    await service.run();
    expect(embeddedTexts(embedder)).toHaveLength(3);
  });

  it('force re-embeds everything', async () => {
    const { service, embedder } = await setup();
    await service.run();
    embedder.calls.length = 0;
    await service.run({ force: true });
    expect(embeddedTexts(embedder)).toHaveLength(3);
  });

  it('upserts after each batch', async () => {
    const { service, repo, embedder } = await setup({ listings: 5 });
    await service.run();
    expect(repo.upsertListingChunks).toHaveBeenCalledTimes(3);

    const second = await setup({ listings: 5 });
    second.embedder.failOnCall = 2;
    await expect(second.service.run()).rejects.toThrow();
    expect(second.repo.upsertListingChunks).toHaveBeenCalledTimes(1);
    expect(embedder.calls).toHaveLength(3);
  });

  it('deletes knowledge rows that no longer exist', async () => {
    const kstate = new Map([['faq/old.md#0', { content_hash: 'x', model: 'm-embed' }]]);
    const { service, repo } = await setup({ listings: 0, knowledge: [chunk('faq/a.md'), chunk('faq/a.md', 1)], kstate });
    const res = await service.run();
    expect(repo.deleteKnowledgeExcept).toHaveBeenCalledWith([
      { source: 'faq/a.md', chunk_index: 0 },
      { source: 'faq/a.md', chunk_index: 1 },
    ]);
    expect(res.deleted).toBe(1);
  });

  it('stores model and content hash', async () => {
    const { service, repo } = await setup({ listings: 1, model: 'm-x' });
    await service.run();
    const row = (repo.upsertListingChunks.mock.calls[0]![0] as any[])[0];
    expect(row.model).toBe('m-x');
    expect(row.content_hash).toHaveLength(64);
    expect(row.content_hash).toBe(sha(row.content));
  });

  it('embeds listing text with nearby names', async () => {
    geo.places.nearest.mockReturnValueOnce([
      { category: 'transport', distance_m: 300, walking_minutes: 4,
        place: { id: 'p', name: 'Kaleva tram stop', category: 'transport', address: 'x', latitude: 0, longitude: 0 } },
    ]);
    const { service, repo } = await setup({ listings: 1 });
    await service.run();
    const row = (repo.upsertListingChunks.mock.calls[0]![0] as any[])[0];
    expect(row.content).toContain('Near:');
  });

  it('keeps every knowledge row when the FAQ files cannot be loaded', async () => {
    const { service, repo } = await setup({ load: async () => { throw new Error('ENOENT: no such file or directory'); } });
    await expect(service.run()).rejects.toThrow('ENOENT');
    expect(repo.upsertListingChunks).toHaveBeenCalled();
    expect(repo.deleteKnowledgeExcept).not.toHaveBeenCalled();
  });
});
