import {
  closestQuery, dropPlaceholders, mapFilterListingsArgs,
} from '../../../src/modules/assistant/chat/listing-search-args.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';
import { ListingSearchQuery } from '../../../src/modules/housing/housing.schema.js';

const ctx = {
  amenityKeys: ['sauna'],
  destinationIds: ['tuni-city-centre', 'tuni-hervanta', 'tamk-main', 'tamk-mediapolis'],
  hasBudget: true,
};
const map = (args: unknown, over: Partial<typeof ctx> = {}) => mapFilterListingsArgs(args, { ...ctx, ...over });
const droppedFields = (r: ReturnType<typeof map>) => r.dropped.map((d) => d.field);

describe('mapFilterListingsArgs', () => {
  it('delegates base filters', () => {
    const r = map({ max_rent: '700', amenities: ['Sauna', 'pool'] });
    expect(r.query.max_rent).toBe('700');
    expect(r.query.amenities).toBe('sauna');
    expect(r.dropped).toContainEqual(expect.objectContaining({ field: 'amenities', value: 'pool', reason: 'unknown amenity' }));
  });

  it('normalizes destination', () => {
    expect(map({ destination: 'Tuni-Hervanta ' }).query.destination).toBe('tuni-hervanta');
    const r = map({ destination: 'mit' });
    expect(r.query.destination).toBeUndefined();
    expect(r.dropped).toContainEqual(expect.objectContaining({ field: 'destination', reason: 'unknown destination' }));
  });

  it('max_commute_min needs a destination', () => {
    const r = map({ max_commute_min: 20 });
    expect(r.query.max_commute_min).toBeUndefined();
    expect(r.dropped.find((d) => d.field === 'max_commute_min')!.reason).toContain('destination');
    expect(map({ max_commute_min: 20, destination: 'tuni-hervanta' }).query.max_commute_min).toBe('20');
  });

  it('near keeps only public categories', () => {
    const r = map({ near: ['Grocery', 'cafe'] });
    expect(r.query.near).toBe('grocery');
    expect(r.dropped).toContainEqual(expect.objectContaining({ field: 'near', value: 'cafe', reason: 'unknown category' }));
  });

  it('max_nearby_m range and dependency', () => {
    const a = map({ near: ['transport'], max_nearby_m: 6000 });
    expect(a.query.max_nearby_m).toBeUndefined();
    expect(a.dropped.find((d) => d.field === 'max_nearby_m')!.reason).toBe('Nearby radius must be a whole number from 50 to 5000 metres.');
    const b = map({ max_nearby_m: 500 });
    expect(b.query.max_nearby_m).toBeUndefined();
    expect(droppedFields(b)).toContain('max_nearby_m');
  });

  it('within_budget needs a budget', () => {
    const r = map({ within_budget: true }, { hasBudget: false });
    expect(r.query.within_budget).toBeUndefined();
    expect(r.dropped).toContainEqual(expect.objectContaining({ field: 'within_budget', reason: 'no budget set' }));
    expect(map({ within_budget: true }).query.within_budget).toBe('true');
  });

  it('sort', () => {
    expect(map({ sort: 'price_asc' }).query.sort).toBe('price_asc');
    const bad = map({ sort: 'random' });
    expect(bad.query.sort).toBeUndefined();
    expect(droppedFields(bad)).toContain('sort');
    const c = map({ sort: 'commute' });
    expect(c.query.sort).toBeUndefined();
    expect(droppedFields(c)).toContain('sort');
  });

  it('paging is fixed', () => {
    const r = map({ page: 3 });
    expect(r.dropped).toContainEqual(expect.objectContaining({ field: 'page', reason: 'not supported' }));
    expect(r.query.page).toBe('1');
    expect(r.query.page_size).toBe('10');
  });

  it('output always parses', () => {
    const r = map({
      city: 'Tampere', housing_type: ['studio'], amenities: ['sauna'], min_rent: 300, max_rent: 800, max_total: 900,
      bedrooms_min: 1, min_size_m2: 20, available_by: '2026-09-01', destination: 'tuni-hervanta', max_commute_min: 25,
      near: ['grocery', 'transport'], max_nearby_m: 600, within_budget: true, sort: 'commute',
    });
    expect(r.dropped).toEqual([]);
    expect(ListingSearchQuery.safeParse(r.query).success).toBe(true);
  });

  it('non-object input', () => {
    expect(map(null)).toEqual({ query: { page: '1', page_size: '10' }, dropped: [] });
  });
});

describe('dropPlaceholders', () => {
  it.each([
    ['null', { city: null }, 'city'],
    ['blank string', { available_by: '  ' }, 'available_by'],
    ['empty array', { near: [] }, 'near'],
    ['min_rent 0', { min_rent: 0 }, 'min_rent'],
    ['max_rent "0"', { max_rent: '0' }, 'max_rent'],
    ['max_total 0', { max_total: 0 }, 'max_total'],
    ['bedrooms_min 0', { bedrooms_min: 0 }, 'bedrooms_min'],
    ['min_size_m2 0', { min_size_m2: 0 }, 'min_size_m2'],
    ['max_commute_min 300', { max_commute_min: 300 }, 'max_commute_min'],
    ['max_nearby_m 5000', { max_nearby_m: 5000 }, 'max_nearby_m'],
    ['within_budget false', { within_budget: false }, 'within_budget'],
    ['within_budget "false"', { within_budget: 'false' }, 'within_budget'],
  ])('removes %s', (_n, input, key) => {
    expect(dropPlaceholders(input)).not.toHaveProperty(key);
  });

  it('keeps real values', () => {
    const real = {
      max_rent: 699.99, bedrooms_min: 1, max_commute_min: 30, max_nearby_m: 800,
      within_budget: true, near: ['grocery'], city: 'Tampere',
    };
    expect(dropPlaceholders(real)).toEqual(real);
  });
});

describe('mapFilterListingsArgs placeholders', () => {
  it('ignores the logged placeholder args silently', () => {
    const r = map({
      city: 'Tampere', near: [], sort: 'price_asc', max_rent: 699.99, min_rent: 0, amenities: [], max_total: 0,
      destination: 'tuni-hervanta', min_size_m2: 0, available_by: '', bedrooms_min: 0, housing_type: ['studio'],
      max_nearby_m: 5000, within_budget: false, max_commute_min: 300,
    }, { hasBudget: false });
    expect(r.query).toEqual({
      city: 'Tampere', housing_type: 'studio', max_rent: '699.99', destination: 'tuni-hervanta',
      sort: 'price_asc', page: '1', page_size: '10',
    });
    expect(r.dropped).toEqual([]);
  });
});

describe('closestQuery', () => {
  const destinations = new DestinationService().list();

  it('relaxes the search and raises the price cap', () => {
    expect(closestQuery({
      housing_type: 'studio', max_rent: '700', destination: 'tuni-hervanta',
      max_commute_min: '30', page: '1', page_size: '10',
    }, destinations)).toEqual({
      question: 'studio Tampere University — Hervanta Campus',
      filters: { max_rent: 770 },
      relaxed: ['destination', 'housing_type', 'max_commute_min'],
      price_cap_raised_pct: 10,
      destination: destinations.find((d) => d.id === 'tuni-hervanta'),
    });
  });

  it('uses a generic question for an empty query', () => {
    expect(closestQuery({}, destinations)).toEqual({
      question: 'student housing', filters: {}, relaxed: [],
      price_cap_raised_pct: null, destination: undefined,
    });
  });
});
