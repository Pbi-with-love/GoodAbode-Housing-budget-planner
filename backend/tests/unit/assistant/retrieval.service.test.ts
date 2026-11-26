import { createHash } from 'node:crypto';
import { vi } from 'vitest';

vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: { get: vi.fn(), set: vi.fn() },
}));

const { redisClient } = await import('../../../src/infrastructure/redis.js');
const { RetrievalService } = await import('../../../src/modules/assistant/retrieval/retrieval.service.js');
const { fakeEmbedder } = await import('./fake-embedder.js');

const L = (id: string) => ({ listing_id: id, title: `T${id}`, content: `c${id}` });
const K = (id: string) => ({ chunk_id: id, title: `T${id}`, heading: null, url: null, content: `c${id}` });

function setup() {
  const repo = {
    listingText: vi.fn().mockResolvedValue([]),
    listingVector: vi.fn().mockResolvedValue([]),
    knowledgeText: vi.fn().mockResolvedValue([]),
    knowledgeVector: vi.fn().mockResolvedValue([]),
  };
  const embedder = fakeEmbedder('m1');
  const embed = vi.spyOn(embedder, 'embed');
  const svc = new RetrievalService(repo as any, embedder, 'm1');
  return { repo, embedder, embed, svc };
}

const key = (norm: string) => 'assistant:qemb:' + createHash('sha256').update('m1\n' + norm).digest('hex');
const vec1536 = Array.from({ length: 1536 }, () => 0.01);

beforeEach(() => {
  vi.mocked(redisClient.get).mockReset().mockResolvedValue(null);
  vi.mocked(redisClient.set).mockReset().mockResolvedValue('OK');
});

describe('RetrievalService', () => {
  it('searchListings fuses text and vector legs', async () => {
    const { repo, svc } = setup();
    repo.listingText.mockResolvedValue([L('h1'), L('h2')]);
    repo.listingVector.mockResolvedValue([L('h2'), L('h3')]);
    const hits = await svc.searchListings({ question: 'quiet studio' });
    expect(hits.map((h) => h.listing_id)).toEqual(['h2', 'h1', 'h3']);
    expect(hits[0]!.score).toBeCloseTo(1 / 62 + 1 / 61, 10);
    expect(hits[1]!.score).toBeCloseTo(1 / 61, 10);
    expect(hits[2]!.score).toBeCloseTo(1 / 62, 10);
  });

  it('searchListings passes filters to both legs', async () => {
    const { repo, svc } = setup();
    await svc.searchListings({ question: 'quiet studio', filters: { city: 'Tampere' } });
    expect(repo.listingText.mock.calls[0]).toContainEqual({ city: 'Tampere' });
    expect(repo.listingVector.mock.calls[0]).toContainEqual({ city: 'Tampere' });
  });

  it('searchKnowledge ignores filters', async () => {
    const { repo, svc } = setup();
    await svc.searchKnowledge({ question: 'sauna rules', filters: { city: 'Tampere' } });
    expect(repo.knowledgeText).toHaveBeenCalled();
    for (const c of [...repo.knowledgeText.mock.calls, ...repo.knowledgeVector.mock.calls]) {
      expect(c).not.toContainEqual({ city: 'Tampere' });
    }
  });

  it('search merges sources by score', async () => {
    const { repo, svc } = setup();
    repo.listingText.mockResolvedValue([L('h1')]);
    repo.knowledgeText.mockResolvedValue([K('k1')]);
    repo.knowledgeVector.mockResolvedValue([K('k1')]);
    const hits = await svc.search({ question: 'quiet studio' });
    expect(hits.map((h) => h.source)).toEqual(['knowledge', 'listing']);
    expect(hits[0]!.score).toBeCloseTo(2 / 61, 10);
  });

  it('search embeds the question once for both sources', async () => {
    const { embed, svc } = setup();
    await svc.search({ question: 'quiet studio' });
    expect(embed).toHaveBeenCalledTimes(1);
  });

  it('search respects sources', async () => {
    const { repo, svc } = setup();
    repo.knowledgeText.mockResolvedValue([K('k1')]);
    const hits = await svc.search({ question: 'quiet studio', sources: ['knowledge'] });
    expect(repo.listingText).not.toHaveBeenCalled();
    expect(repo.listingVector).not.toHaveBeenCalled();
    expect(hits.every((h) => h.source === 'knowledge')).toBe(true);
    expect(hits).toHaveLength(1);
  });

  it('limit defaults to 8 and caps at 20', async () => {
    const { repo, svc } = setup();
    repo.listingText.mockResolvedValue(Array.from({ length: 30 }, (_, i) => L(`h${String(i).padStart(2, '0')}`)));
    expect(await svc.searchListings({ question: 'quiet studio' })).toHaveLength(8);
    await expect(svc.searchListings({ question: 'quiet studio', limit: 50 })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects blank or too long questions', async () => {
    const { repo, embed, svc } = setup();
    for (const question of ['   ', 'a'.repeat(501)]) {
      await expect(svc.search({ question })).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(embed).not.toHaveBeenCalled();
    expect(repo.listingText).not.toHaveBeenCalled();
    expect(repo.knowledgeText).not.toHaveBeenCalled();
  });

  it('uses cached query embedding', async () => {
    const { embed, repo, svc } = setup();
    vi.mocked(redisClient.get).mockResolvedValue(JSON.stringify(vec1536));
    await svc.searchListings({ question: '  Quiet   STUDIO ' });
    expect(redisClient.get).toHaveBeenCalledWith(key('quiet studio'));
    expect(embed).not.toHaveBeenCalled();
    expect(repo.listingVector).toHaveBeenCalled();
  });

  it('caches a new embedding for 7 days', async () => {
    const { embed, svc } = setup();
    await svc.searchListings({ question: '  Quiet   STUDIO ' });
    expect(embed).toHaveBeenCalledWith(['quiet studio'], 'RETRIEVAL_QUERY');
    const [k, v, opts] = vi.mocked(redisClient.set).mock.calls[0] as any[];
    expect(k).toBe(key('quiet studio'));
    expect(JSON.parse(v)).toHaveLength(1536);
    expect(opts).toEqual({ EX: 604800 });
  });

  it('ignores a malformed cache value', async () => {
    const { embed, svc } = setup();
    vi.mocked(redisClient.get).mockResolvedValue('[1,2]');
    await svc.searchListings({ question: 'quiet studio' });
    expect(embed).toHaveBeenCalled();
  });

  it('works without Redis', async () => {
    const { repo, embed, svc } = setup();
    vi.mocked(redisClient.get).mockRejectedValue(new Error('down'));
    vi.mocked(redisClient.set).mockRejectedValue(new Error('down'));
    repo.listingText.mockResolvedValue([L('h1')]);
    const hits = await svc.searchListings({ question: 'quiet studio' });
    expect(hits).toHaveLength(1);
    expect(embed).toHaveBeenCalled();
  });

  it('falls back to full-text when embedding fails', async () => {
    const { repo, embed, svc } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    embed.mockRejectedValue(new Error('quota'));
    repo.listingText.mockResolvedValue([L('h2'), L('h1')]);
    const hits = await svc.searchListings({ question: 'quiet studio' });
    expect(repo.listingVector).not.toHaveBeenCalled();
    expect(hits.map((h) => h.listing_id)).toEqual(['h2', 'h1']);
  });

  it('hits carry no numbers from retrieval', async () => {
    const { repo, svc } = setup();
    repo.listingText.mockResolvedValue([L('h1')]);
    const [hit] = await svc.searchListings({ question: 'quiet studio' });
    expect(Object.keys(hit!).sort()).toEqual(['content', 'listing_id', 'score', 'source', 'title']);
  });
});
