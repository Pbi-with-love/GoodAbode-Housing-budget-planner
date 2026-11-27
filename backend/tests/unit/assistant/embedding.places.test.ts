import { ASSISTANT_PLACE_CATEGORIES } from '../../../src/modules/assistant/places/assistant-places.js';
import { buildListingText } from '../../../src/modules/assistant/embedding/listing-chunks.js';
import { fakeEmbedder } from './fake-embedder.js';

const base = {
  name: 'Sunny Studio', housing_type: 'studio', address: 'Hämeenkatu 1', postal_code: '33100', city: 'Tampere',
  description: null, amenities: [] as string[], campus: null as string | null,
};
const near = (name: string, category: string, distance_m: number) => ({
  category, distance_m, walking_minutes: 5,
  place: { id: name, name, category, address: 'x', latitude: 0, longitude: 0 },
}) as any;

describe('buildListingText with assistant categories', () => {
  it('near line includes cafés', () => {
    const text = buildListingText({ ...base, nearby: [near('Kaleva stop', 'transport', 320), near('Cafe One', 'cafe', 300)] });
    expect(text).toContain('Near: Kaleva stop (transport), Cafe One (cafe)');
  });

  it('near line follows the assistant order', () => {
    const text = buildListingText({
      ...base, nearby: [near('Tower', 'sights', 100), near('Cafe One', 'cafe', 100), near('Shop', 'grocery', 100)],
    });
    expect(text).toContain('Near: Shop (grocery), Cafe One (cafe), Tower (sights)');
  });

  it('listing text has no distances', () => {
    const text = buildListingText({ ...base, nearby: [near('Cafe One', 'cafe', 300)] });
    expect(text).not.toContain('300');
    expect(text).not.toContain('m)');
  });
});

describe('EmbeddingService with assistant places', () => {
  it('embedding asks for every assistant category within range', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.resetModules();
    const { EmbeddingService } = await import('../../../src/modules/assistant/embedding/embedding.service.js');
    const repo = {
      listListingSources: async () => [{ ...base, id: 'l1', description: 'd', latitude: 61.5, longitude: 23.7 }],
      listingState: async () => new Map(),
      upsertListingChunks: async () => {},
      knowledgeState: async () => new Map(),
      upsertKnowledgeChunks: async () => {},
      deleteKnowledgeExcept: async () => 0,
    };
    const nearest = vi.fn(() => [near('Close Cafe', 'cafe', 300), near('Far Kiosk', 'kiosk', 900)]);
    const geo = { places: { nearest }, destinations: { estimates: () => [] as any[] } };
    const embedder = fakeEmbedder('m');
    await new EmbeddingService(repo as any, embedder, async () => [], geo as any).run();
    expect(nearest).toHaveBeenCalledWith(expect.anything(), ASSISTANT_PLACE_CATEGORIES);
    const text = embedder.calls.flatMap((c) => c.texts)[0]!;
    expect(text).toContain('Close Cafe (cafe)');
    expect(text).not.toContain('Far Kiosk');
    vi.unstubAllEnvs();
  });
});
