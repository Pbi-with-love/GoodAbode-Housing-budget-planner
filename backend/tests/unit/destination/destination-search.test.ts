import { DestinationSearch } from '../../../src/modules/destination/destination-search.js';
import { parseDistanceQuery } from '../../../src/modules/destination/destination.schema.js';
const response = (features: unknown[]) => new Response(JSON.stringify({ features }), { headers: { 'Content-Type': 'application/json' } });
describe('Destination place search', () => {
  it('validates input before contacting the provider', () => {
    const fetcher = vi.fn(); const service = new DestinationSearch('https://example.com/api/', fetcher);
    expect(() => service.search('a')).toThrow('at least 3'); expect(fetcher).not.toHaveBeenCalled();
  });
  it('normalizes valid coordinates and caches repeated searches', async () => {
    const fetcher = vi.fn().mockResolvedValue(response([
      { geometry: { coordinates: [23.8, 61.5] }, properties: { name: 'Hospital', city: 'Tampere', country: 'Finland' } },
      { geometry: { coordinates: [300, 200] }, properties: { name: 'Bad' } },
    ]));
    const service = new DestinationSearch('https://example.com/api/', fetcher);
    const items = await service.search('Hospital');
    expect(items).toHaveLength(1); expect(items[0]).toMatchObject({ latitude: 61.5, longitude: 23.8, display_name: 'Hospital, Tampere, Finland' });
    expect(items[0]!.id).toContain('custom:61.5:23.8:');
    expect(await service.search('hospital')).toEqual(items); expect(fetcher).toHaveBeenCalledOnce();
    expect(new URL(fetcher.mock.calls[0]![0]).searchParams.get('q')).toBe('Hospital');
  });
  it('returns no matches explicitly', async () => {
    const service = new DestinationSearch('https://example.com/api/', vi.fn().mockResolvedValue(response([])));
    expect(await service.search('unknown place')).toEqual([]);
  });
  it('returns a safe provider failure', async () => {
    const service = new DestinationSearch('https://example.com/api/', vi.fn().mockRejectedValue(new Error('upstream secret')));
    await expect(service.search('Tampere')).rejects.toMatchObject({ statusCode: 503, code: 'destination_search_unavailable' });
  });
  it('supports custom distance coordinates and rejects incomplete destinations', () => {
    expect(parseDistanceQuery({ latitude: '61.5', longitude: '23.8', destination_latitude: '61.4', destination_longitude: '23.9', destination_name: 'Work' })).toMatchObject({ destination_latitude: 61.4, destination_longitude: 23.9, destination_name: 'Work' });
    expect(() => parseDistanceQuery({ latitude: '61.5', longitude: '23.8', destination_latitude: '61.4' })).toThrow('both destination');
    expect(() => parseDistanceQuery({ latitude: '61.5', longitude: '23.8', destination_latitude: '61.4', destination_longitude: '23.9', destination: 'tamk-main' })).toThrow('both destination');
  });
});
