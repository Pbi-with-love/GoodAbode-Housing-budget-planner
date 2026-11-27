import { PlacesService } from '../../../src/modules/places/places.service.js';
import { PLACE_CATEGORIES, distanceMetres, walkingMinutes } from '../../../src/modules/places/places.model.js';
import { AssistantPlaces, parseOsmCatalogue } from '../../../src/modules/assistant/places/assistant-places.js';

const cafe = { id: 'osm-node-1', name: 'Cafe One', category: 'cafe', address: 'Hämeenkatu 1, Tampere', latitude: 61.4978, longitude: 23.761 };
const raw = (...places: object[]) => ({ source: 's', fetched_at: '2026-11-24', places });
const place = (id: string, name: string, category: string, latitude = 61.5, longitude = 23.76) =>
  ({ id, name, category, address: 'x', latitude, longitude }) as any;
const point = { latitude: 61.4978, longitude: 23.761 };
const handPicked = (places: any[] = []) => ({ list: () => places });

describe('parseOsmCatalogue', () => {
  it('accepts a valid catalogue', () => {
    expect(parseOsmCatalogue({ places: [cafe] })).toHaveLength(1);
  });

  it.each([
    ['empty name', { ...cafe, name: '' }],
    ['category bar', { ...cafe, category: 'bar' }],
    ['category hospital', { ...cafe, category: 'hospital' }],
    ['latitude 62.5', { ...cafe, latitude: 62.5 }],
    ['id x-1', { ...cafe, id: 'x-1' }],
  ])('rejects a malformed catalogue: %s', (_n, bad) => {
    expect(() => parseOsmCatalogue(raw(bad))).toThrow();
  });

  it('rejects a duplicate id', () => {
    expect(() => parseOsmCatalogue(raw(cafe, { ...cafe, name: 'Other' }))).toThrow();
  });
});

describe('AssistantPlaces with the bundled file', () => {
  it('bundled file is valid', () => {
    const hand = new PlacesService().list();
    const all = new AssistantPlaces(new PlacesService()).list();
    const handIds = new Set(hand.map((p) => p.id));
    const osm = all.filter((p) => !handIds.has(p.id));
    for (const c of ['grocery', 'cafe', 'kiosk', 'sights']) expect(osm.some((p) => p.category === c)).toBe(true);
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (const p of all) {
      expect(p.latitude).toBeGreaterThanOrEqual(61.4);
      expect(p.latitude).toBeLessThanOrEqual(61.56);
      expect(p.longitude).toBeGreaterThanOrEqual(23.6);
      expect(p.longitude).toBeLessThanOrEqual(23.95);
    }
  });

  it('public categories are untouched', () => {
    expect([...PLACE_CATEGORIES]).toEqual(['transport', 'grocery', 'hospital', 'kindergarten']);
    const ids = new PlacesService().list().map((p) => p.id);
    expect(ids).toHaveLength(28);
    expect(ids.every((id) => !id.startsWith('osm-'))).toBe(true);
  });

  it('lists by category', () => {
    const places = new AssistantPlaces(new PlacesService());
    const cafes = places.list('cafe');
    expect(cafes.length).toBeGreaterThan(0);
    expect(cafes.every((p) => p.category === 'cafe')).toBe(true);
    expect(places.list().length).toBeGreaterThan(new PlacesService().list().length);
  });

  it('nearest finds a café', () => {
    const [item, ...rest] = new AssistantPlaces(new PlacesService()).nearest(point, ['cafe']);
    expect(rest).toHaveLength(0);
    expect(item!.category).toBe('cafe');
    expect(item!.distance_m).toBe(distanceMetres(point, item!.place));
    expect(item!.walking_minutes).toBe(walkingMinutes(item!.distance_m));
  });

  it('nearest matches the public service for old categories', () => {
    expect(new AssistantPlaces(new PlacesService()).nearest(point, ['transport'])).toEqual(
      new PlacesService().nearest(point, ['transport']),
    );
  });
});

describe('AssistantPlaces with an injected catalogue', () => {
  it('nearest is closest first and skips empty categories', () => {
    const osm = [
      place('osm-node-1', 'Far Cafe', 'cafe', 61.51, 23.76),
      place('osm-node-2', 'Near Kiosk', 'kiosk', 61.4979, 23.761),
    ];
    const res = new AssistantPlaces(handPicked(), osm).nearest(point, ['cafe', 'kiosk', 'sights']);
    expect(res.map((r) => r.category)).toEqual(['kiosk', 'cafe']);
  });

  it('finds by name ignoring case and diacritics', () => {
    const hospital = place('hospital-hatanpaa', 'Hatanpää Hospital', 'hospital');
    const res = new AssistantPlaces(handPicked([hospital]), []).findByName('hatanpaa');
    expect(res.map((p) => p.id)).toEqual(['hospital-hatanpaa']);
  });

  it('exact match comes first', () => {
    const osm = [
      place('osm-node-1', 'Tullikamari Café', 'cafe'),
      place('osm-node-2', 'Tullikamari', 'sights'),
    ];
    expect(new AssistantPlaces(handPicked(), osm).findByName('tullikamari')[0]!.name).toBe('Tullikamari');
  });

  it('limits results', () => {
    const osm = Array.from({ length: 8 }, (_, i) => place(`osm-node-${i + 1}`, `Cafe ${i}`, 'cafe'));
    expect(new AssistantPlaces(handPicked(), osm).findByName('cafe', 3)).toHaveLength(3);
  });

  it('blank query finds nothing', () => {
    const osm = [place('osm-node-1', 'Cafe', 'cafe')];
    expect(new AssistantPlaces(handPicked(), osm).findByName('  ')).toEqual([]);
  });
});
