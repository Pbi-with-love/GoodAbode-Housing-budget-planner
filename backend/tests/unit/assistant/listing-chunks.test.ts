import { buildListingText } from '../../../src/modules/assistant/embedding/listing-chunks.js';
import type { NearbyPlace } from '../../../src/modules/places/places.model.js';

const base = {
  name: 'Sunny Studio',
  housing_type: 'shared_room',
  address: 'Hämeenkatu 1',
  postal_code: '33100',
  city: 'Tampere',
  description: 'Bright and quiet.',
  amenities: ['Sauna', 'Balcony'],
  nearby: [] as NearbyPlace[],
  campus: null as string | null,
};

const place = (name: string, category: NearbyPlace['category'], distance_m: number): NearbyPlace => ({
  category,
  distance_m,
  walking_minutes: 5,
  place: { id: name, name, category, address: 'x', latitude: 0, longitude: 0 },
});
const tram = place('Kaleva tram stop', 'transport', 320);
const market = place('K-Market Kaleva', 'grocery', 410);

describe('buildListingText', () => {
  it('lists nearby place names without distances', () => {
    const text = buildListingText({ ...base, nearby: [tram, market], campus: 'TAMK — Main Campus' });
    expect(text).toContain('Near: Kaleva tram stop (transport), K-Market Kaleva (grocery)');
    expect(text).toContain('Closest campus: TAMK — Main Campus');
    expect(text).not.toContain('320');
    expect(text).not.toContain('410');
  });

  it('omits the Near line when nothing is within range', () => {
    expect(buildListingText({ ...base, nearby: [] })).not.toContain('Near:');
  });

  it('nearby order is stable', () => {
    expect(buildListingText({ ...base, nearby: [market, tram] })).toBe(
      buildListingText({ ...base, nearby: [tram, market] }),
    );
  });

  it('builds the embedded text', () => {
    expect(buildListingText(base)).toBe(
      [
        'Sunny Studio',
        'Type: shared room',
        'Address: Hämeenkatu 1, 33100 Tampere',
        'Amenities: Balcony, Sauna',
        '',
        'Bright and quiet.',
      ].join('\n'),
    );
  });

  it('omits empty amenities and description', () => {
    const text = buildListingText({ ...base, amenities: [], description: null });
    expect(text).not.toContain('Amenities:');
    expect(text).toBe(['Sunny Studio', 'Type: shared room', 'Address: Hämeenkatu 1, 33100 Tampere'].join('\n'));
  });

  it('sorts amenities so the hash is stable', () => {
    expect(buildListingText({ ...base, amenities: ['Sauna', 'Balcony'] })).toBe(
      buildListingText({ ...base, amenities: ['Balcony', 'Sauna'] }),
    );
  });

  it('never includes numbers from rent or size', () => {
    const text = buildListingText({ ...base, rent: 650, size_m2: 40 } as typeof base);
    expect(text).not.toContain('650');
    expect(text).not.toContain('40');
  });
});
