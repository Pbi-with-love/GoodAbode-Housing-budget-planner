import { vi } from 'vitest';
import type { HousingOption } from '../../../src/modules/housing/housing.model.js';
import type { NearbyPlace } from '../../../src/modules/places/places.model.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';
import {
  QuickMatchService, QuickMatchUnavailable,
} from '../../../src/modules/assistant/quick-match/quick-match.service.js';
import { RERANK_SCHEMA, buildParseSchema } from '../../../src/modules/assistant/quick-match/quick-match.model.js';
import type { RetrievalHit } from '../../../src/modules/assistant/retrieval/retrieval.model.js';

vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  },
}));

type Item = HousingOption & { nearby?: NearbyPlace[]; commute?: unknown };
const destinationIds = new DestinationService().list().map((d) => d.id);
const stop = (distance_m: number): NearbyPlace => ({
  category: 'transport',
  place: { id: 'p1', name: 'Stop', category: 'transport', address: 'a', latitude: 61.5, longitude: 23.7 },
  distance_m,
  walking_minutes: 1,
});

function listing(id: string, rent: number, o: Partial<Item> = {}): Item {
  return {
    id,
    location: { id: `l-${id}`, address: 'Street 1', city: 'Tampere', postal_code: '33100', country: 'Finland', latitude: 61.5, longitude: 23.7 },
    name: `Listing ${id}`, rent, utilities: 60, internet: 20, bedrooms: 1, bathrooms: 1, size_m2: 30,
    housing_type: 'studio', description: 'Bright and calm.', images: [], amenities: [{ key: 'sauna', name: 'Sauna' }] as never,
    status: 'published', owner: null, deposit: null, available_from: null, published_at: null,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    ...o,
  };
}
const three = () => [listing('h1', 600), listing('h2', 700), listing('h3', 800)];

function setup(opts: {
  items?: Item[]; script?: unknown[]; json?: 'none'; amount?: number;
  closest?: Item[]; retrieval?: { search: (input: unknown) => Promise<RetrievalHit[]> };
} = {}) {
  const script = opts.script ?? [];
  const json = vi.fn(async () => {
    const v = script[json.mock.calls.length - 1];
    if (v instanceof Error) throw v;
    return v;
  });
  const items = opts.items ?? three();
  const housing = {
    search: vi.fn(async () => ({ items, total: items.length, page: 1, page_size: 100 })),
    getMany: vi.fn(async () => opts.closest ?? []),
  };
  const budget = { amountFor: vi.fn(async () => opts.amount) };
  const service = new QuickMatchService({
    json: opts.json === 'none' ? null : json,
    housing: housing as never,
    destinations: new DestinationService(),
    budget,
    amenityKeys: async () => ['sauna', 'balcony'],
    retrieval: opts.retrieval,
  });
  const arg = (k: number) => (json.mock.calls[k] as unknown as [any])[0];
  return { service, json, housing, budget, arg };
}
const query = (h: ReturnType<typeof setup>['housing']) => (h.search.mock.calls[0] as unknown as [any])[0];
const text = { text: 'quiet flat' };

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('QuickMatchService', () => {
  describe('city and availability filters', () => {
    const filters = { available_by: '2026-03-07', city: 'Tampere' };

    it('keeps explicit filters and silently ignores invented ones', async () => {
      const explicitText = setup({ script: [filters] });
      await explicitText.service.match({ text: 'room in Tampere from March' });
      expect(query(explicitText.housing)).toMatchObject(filters);

      const explicitFilters = setup({ json: 'none' });
      await explicitFilters.service.match({ filters });
      expect(query(explicitFilters.housing)).toMatchObject(filters);

      const invented = setup({ script: [filters] });
      const r = await invented.service.match({ text: 'cheap room under 700' });
      expect(query(invented.housing)).not.toHaveProperty('available_by');
      expect(query(invented.housing)).not.toHaveProperty('city');
      expect(r.dropped).toEqual([]);
    });
  });

  it('parses text and maps strictly', async () => {
    const { service, housing } = setup({
      script: [{ max_total: 700, near: ['transport', 'cafe'], amenities: ['balcony', 'pool'], sort: 'price_asc', wishes: ['quiet'] }, undefined],
    });
    const r = await service.match(text);
    const q = query(housing);
    expect(q).toMatchObject({ max_total: '700', near: 'transport', amenities: 'balcony', page: '1', page_size: '100' });
    expect(q).not.toHaveProperty('sort');
    const dropped = JSON.stringify(r.dropped);
    for (const w of ['cafe', 'pool', 'sort']) expect(dropped).toContain(w);
  });

  it('parse call names its schema and sends only the text', async () => {
    const { service, arg } = setup({ script: [{}] });
    await service.match(text);
    expect(arg(0)).toMatchObject({ name: 'quick_match_filters', user: 'quiet flat' });
    expect(arg(0).schema).toEqual(buildParseSchema({ amenityKeys: ['sauna', 'balcony'], destinationIds }));
    expect(arg(0).signal).toBeInstanceOf(AbortSignal);
  });

  it('price is the scoring budget, saved budget is not read', async () => {
    const { service, budget } = setup({ script: [{ max_total: 700, near: ['transport'] }] });
    const r = await service.match(text, { id: 'u1' });
    expect(r.preferences.budget).toBe(700);
    expect(budget.amountFor).not.toHaveBeenCalled();
  });

  it('saved budget scores when no price is given', async () => {
    const a = setup({ script: [{ near: ['grocery'] }], amount: 800 });
    expect((await a.service.match(text, { id: 'u1' })).preferences.budget).toBe(800);
    const b = setup({ script: [{ near: ['grocery'] }], amount: 800 });
    const guest = await b.service.match(text);
    expect(guest.preferences).not.toHaveProperty('budget');
    expect(b.budget.amountFor).not.toHaveBeenCalled();
  });

  it('same order as recommend', async () => {
    const { HousingService } = await import('../../../src/modules/housing/housing.service.js');
    const { PlacesService } = await import('../../../src/modules/places/places.service.js');
    const pts = [
      { id: 'a', latitude: 61.49773, longitude: 23.76109 },
      { id: 'b', latitude: 61.5, longitude: 23.76109 },
      { id: 'c', latitude: 61.49773, longitude: 23.7625 },
      { id: 'd', latitude: 61.4985, longitude: 23.76109 },
      { id: 'e', latitude: 61.4995, longitude: 23.7615 },
    ];
    const rents: Record<string, number> = { a: 700, b: 500, c: 600, d: 500, e: 900 };
    const repo = {
      listPublished: vi.fn(),
      listPublishedPoints: vi.fn().mockResolvedValue(pts),
      listByIds: vi.fn(async (ids: string[]) => ids.map((id) => listing(id, rents[id]!))),
    };
    const real = new HousingService(repo as never, new DestinationService(), undefined as never, new PlacesService());
    const expected = await real.recommend({ near: 'transport' }, { budget: 700 });
    const svc = new QuickMatchService({
      json: async () => ({ near: ['transport'] }),
      housing: real,
      destinations: { list: () => new DestinationService().list() },
      budget: { amountFor: async () => 700 },
      amenityKeys: async () => [],
    });
    const got = await svc.match(text, { id: 'u1' });
    expect(got.items.map((i) => i.id)).toEqual(expected.items.map((i) => i.id));
    expect(got.items.map((i) => i.recommendation)).toEqual(expected.items.map((i) => i.recommendation));
  });

  it('no near scores on budget only', async () => {
    const { service, housing } = setup({ script: [{ max_total: 900 }] });
    const r = await service.match(text);
    expect(r.preferences.near).toEqual([]);
    expect(r.items.every((i) => i.recommendation.score === 100)).toBe(true);
    expect(query(housing)).not.toHaveProperty('near');
  });

  it('guest without budget or near orders by monthly total then id', async () => {
    const { service } = setup({
      items: [listing('b', 700), listing('a', 700), listing('c', 500)],
      script: [{ wishes: [] }],
    });
    const r = await service.match(text);
    expect(r.items.every((i) => i.recommendation.score === 0)).toBe(true);
    expect(r.items.map((i) => i.id)).toEqual(['c', 'a', 'b']);
  });

  it('campus filter keeps the commute', async () => {
    const commute = { transit_minutes: 12 };
    const { service, housing } = setup({
      items: [listing('h1', 600, { commute })],
      script: [{ destination: 'tuni-hervanta', max_commute_min: 25 }],
    });
    const r = await service.match(text);
    expect(query(housing)).toMatchObject({ destination: 'tuni-hervanta', max_commute_min: '25' });
    expect(r.items[0]!.commute).toEqual(commute);
  });

  it('returns the top 10 and the full total', async () => {
    const items = Array.from({ length: 14 }, (_, i) => listing(`h${String(i).padStart(2, '0')}`, 500 + i));
    const { service } = setup({ items, script: [{}] });
    const r = await service.match(text);
    expect(r.items).toHaveLength(10);
    expect(r.total).toBe(14);
  });

  describe('closest matches', () => {
    it('returns a scored closest match with commute and skips reranking', async () => {
      const hit: RetrievalHit = { source: 'listing', listing_id: 'h1', title: 'Listing h1', content: '', score: 1 };
      const search = vi.fn().mockResolvedValue([hit]);
      const option = listing('h1', 520);
      const { service, housing, json } = setup({
        items: [], closest: [option], retrieval: { search },
        script: [{ housing_type: ['studio'], max_rent: 500, destination: 'tuni-hervanta', wishes: ['quiet'] }],
      });
      const r = await service.match({ text: 'quiet studio under 500 near Hervanta' });

      const destinations = new DestinationService();
      const commute = destinations.estimates(option.location, destinations.get('tuni-hervanta'))[0];
      expect(r.items).toEqual([]);
      expect(r.total).toBe(0);
      expect(r.closest).toEqual({
        relaxed: ['destination', 'housing_type'],
        price_cap_raised_pct: 10,
        items: [expect.objectContaining({ id: 'h1', recommendation: expect.any(Object), why: null, commute })],
      });
      expect(search).toHaveBeenCalledWith({
        question: 'studio Tampere University — Hervanta Campus',
        filters: { max_rent: 550 }, limit: 3, sources: ['listing'],
      });
      expect(housing.getMany).toHaveBeenCalledWith(['h1']);
      expect(json).toHaveBeenCalledTimes(1);
    });

    it('omits closest matches when retrieval is absent or fails', async () => {
      const absent = setup({ items: [] });
      expect(await absent.service.match({ filters: {} })).not.toHaveProperty('closest');

      const search = vi.fn().mockRejectedValue(new Error('down'));
      const { service } = setup({ items: [], retrieval: { search } });
      const r = await service.match({ filters: {} });
      expect(r).not.toHaveProperty('closest');
      expect(search).toHaveBeenCalledOnce();
    });
  });

  describe('rerank', () => {
    const order = (...pairs: [string, string][]) => ({ order: pairs.map(([id, why]) => ({ id, why })) });

    it('reorders and explains', async () => {
      const { service, arg } = setup({
        script: [{ wishes: ['quiet'] }, order(['h3', 'Quiet street.'], ['h1', 'Near 2 bars.'], ['h2', 'Calm.'])],
      });
      const base = await setup({ script: [{}] }).service.match(text);
      const r = await service.match(text);
      expect(r.items.map((i) => i.id)).toEqual(['h3', 'h1', 'h2']);
      expect(r.items.map((i) => i.why)).toEqual(['Quiet street.', null, 'Calm.']);
      expect(r.ai).toBe(true);
      for (const i of r.items) expect(i.recommendation).toEqual(base.items.find((b) => b.id === i.id)!.recommendation);
      expect(arg(1)).toMatchObject({ name: 'quick_match_rerank' });
      expect(arg(1).schema).toEqual(RERANK_SCHEMA);
    });

    it('sends price ranks by total cost only in the rerank input', async () => {
      const { service, arg } = setup({
        items: [
          listing('h1', 500, { utilities: 180, nearby: [stop(100)] }),
          listing('h2', 505),
          listing('h3', 590),
        ],
        script: [
          { near: ['transport'], wishes: ['cheap'] },
          order(['h2', 'Cheapest.'], ['h3', 'Cheaper.'], ['h1', 'Near transport.']),
        ],
      });

      const r = await service.match({ text: 'cheap room near transport' });
      const { listings } = JSON.parse(arg(1).user) as { listings: { id: string; price_rank: number }[] };
      const ranks = Object.fromEntries(listings.map(({ id, price_rank }) => [id, price_rank]));

      expect(ranks).toEqual({ h1: 3, h2: 1, h3: 2 });
      for (const item of r.items) expect(item).not.toHaveProperty('price_rank');
    });

    it.each([
      ['drops an id', order(['h3', 'x.'], ['h1', 'y.'])],
      ['adds an id', order(['h3', 'x.'], ['h1', 'y.'], ['h2', 'z.'], ['h9', 'w.'])],
    ])('output that %s is ignored', async (_n, bad) => {
      const { service } = setup({ script: [{ wishes: ['quiet'] }, bad] });
      const r = await service.match(text);
      expect(r.items.map((i) => i.id)).toEqual(['h1', 'h2', 'h3']);
      expect(r.items.every((i) => i.why === null)).toBe(true);
      expect(r.ai).toBe(false);
    });

    it('failure keeps the deterministic order', async () => {
      const { service } = setup({ script: [{ wishes: ['quiet'] }, new Error('boom')] });
      const r = await service.match(text);
      expect(r.items.map((i) => i.id)).toEqual(['h1', 'h2', 'h3']);
      expect(r.ai).toBe(false);
    });

    it('is not called without wishes or with one result', async () => {
      const a = setup({ script: [{}] });
      expect((await a.service.match(text)).ai).toBe(false);
      expect(a.json).toHaveBeenCalledTimes(1);
      const b = setup({ items: [listing('h1', 600)], script: [{ wishes: ['quiet'] }] });
      expect((await b.service.match(text)).ai).toBe(false);
      expect(b.json).toHaveBeenCalledTimes(1);
    });

    it('sees no prices, owner or user data, and marks data', async () => {
      const owner = { name: 'Olga Owner', email: 'olga@example.fi' };
      const items = [listing('h1', 650, { owner: owner as never }), listing('h2', 700)];
      const { service, arg } = setup({ items, script: [{ wishes: ['quiet'] }, undefined] });
      await service.match(text, { id: 'u1' });
      const user: string = arg(1).user;
      for (const s of ['Olga', 'olga@example.fi', '650']) expect(user).not.toContain(s);
      expect(user).toContain('untrusted_text');
      expect(arg(0).system).toMatch(/data/i);
      expect(arg(1).system).toContain('untrusted_text');
    });
  });

  it('text needs the chat model', async () => {
    const { service, housing } = setup({ json: 'none' });
    await expect(service.match(text)).rejects.toBeInstanceOf(QuickMatchUnavailable);
    expect(housing.search).not.toHaveBeenCalled();
  });

  it.each([[new Error('down')], ['x'], [[]], [null]])('parse failure %# is unavailable', async (bad) => {
    const { service } = setup({ script: [bad] });
    await expect(service.match(text)).rejects.toBeInstanceOf(QuickMatchUnavailable);
  });

  it('filters work without the chat model', async () => {
    const { service } = setup({ json: 'none' });
    const r = await service.match({ filters: { near: 'transport', wishes: ['quiet'] } });
    expect(r.ai).toBe(false);
    expect(r.filters.wishes).toEqual(['quiet']);
    expect(r.items.length).toBeGreaterThan(0);
  });

  it('filters round-trip', async () => {
    const a = setup({ script: [{ max_total: 700, near: ['transport'], amenities: ['balcony'], destination: 'tuni-hervanta', wishes: ['quiet'] }, undefined] });
    const first = await a.service.match(text);
    const b = setup({ json: 'none' });
    await b.service.match({ filters: first.filters });
    expect(query(b.housing)).toEqual(query(a.housing));
  });

  it('cleans wishes', async () => {
    const { service } = setup({
      items: [listing('h1', 600)],
      script: [{ wishes: [' Quiet ', 'quiet', '', 'x'.repeat(61), 'a', 'b', 'c', 'd', 'e'] }],
    });
    const r = await service.match(text);
    const w = r.filters.wishes;
    expect(w.length).toBeLessThanOrEqual(5);
    expect(w[0]).toBe('quiet');
    expect(new Set(w).size).toBe(w.length);
    expect(w.every((x) => x === x.toLowerCase() && x.length >= 1 && x.length <= 60)).toBe(true);
    expect(r.dropped.filter((d) => d.reason === 'invalid wish').length).toBeGreaterThanOrEqual(2);
  });

  it('bad body is 400', async () => {
    const { service, json } = setup();
    await expect(service.match({ text: '' })).rejects.toMatchObject({ statusCode: 400 });
    expect(json).not.toHaveBeenCalled();
  });
});
