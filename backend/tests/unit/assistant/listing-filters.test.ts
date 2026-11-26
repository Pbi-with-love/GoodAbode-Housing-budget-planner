import { mapListingFilters } from '../../../src/modules/assistant/retrieval/listing-filters.js';

const keys = ['sauna', 'balcony'];
const map = (a: unknown) => mapListingFilters(a, keys);

describe('mapListingFilters', () => {
  it('coerces numeric strings', () => {
    const r = map({ max_rent: '700' });
    expect(r.filters.max_rent).toBe(700);
    expect(r.dropped).toEqual([]);
  });

  it('accepts numbers', () => {
    expect(map({ bedrooms_min: 2 }).filters.bedrooms_min).toBe(2);
  });

  it('drops non-numeric numbers', () => {
    const r = map({ max_rent: '700€' });
    expect(r.filters).not.toHaveProperty('max_rent');
    expect(r.dropped).toContainEqual(expect.objectContaining({ field: 'max_rent', value: '700€' }));
  });

  it('drops out-of-range values with the Zod message', () => {
    const r = map({ bedrooms_min: 1.5 });
    expect(r.filters).not.toHaveProperty('bedrooms_min');
    expect(r.dropped[0]).toMatchObject({ field: 'bedrooms_min' });
    expect(r.dropped[0]!.reason).toContain('whole number');
  });

  it('normalizes housing types', () => {
    expect(map({ housing_type: ['Studio', 'private apartment'] }).filters.housing_type).toEqual(['studio', 'private_apartment']);
  });

  it('drops unknown housing types one by one', () => {
    const r = map({ housing_type: 'studio,castle' });
    expect(r.filters.housing_type).toEqual(['studio']);
    expect(r.dropped).toContainEqual(expect.objectContaining({ field: 'housing_type', value: 'castle' }));
  });

  it('keeps known amenity keys and drops unknown', () => {
    const r = map({ amenities: ['Sauna', 'pool'] });
    expect(r.filters.amenities).toEqual(['sauna']);
    expect(r.dropped).toContainEqual({ field: 'amenities', value: 'pool', reason: 'unknown amenity' });
  });

  it('drops unsupported fields', () => {
    const r = map({ near: 'transport', sort: 'price_asc', page: 2 });
    expect(r.filters).toEqual({});
    expect(r.dropped).toHaveLength(3);
    expect(r.dropped.every((d) => d.reason === 'not supported')).toBe(true);
  });

  it('drops min and max rent when min > max', () => {
    const r = map({ min_rent: 900, max_rent: 500 });
    expect(r.filters).not.toHaveProperty('min_rent');
    expect(r.filters).not.toHaveProperty('max_rent');
    expect(r.dropped).toHaveLength(2);
  });

  it('accepts a valid date, drops a bad one', () => {
    expect(map({ available_by: '2027-01-01' }).filters.available_by).toBe('2027-01-01');
    const r = map({ available_by: 'next week' });
    expect(r.filters).not.toHaveProperty('available_by');
    expect(r.dropped[0]).toMatchObject({ field: 'available_by' });
  });

  it('non-object input', () => {
    for (const x of [null, 'x', []]) expect(map(x)).toEqual({ filters: {}, dropped: [] });
  });

  it('output has no defaults', () => {
    expect(map({ city: 'Tampere' }).filters).toEqual({ city: 'Tampere' });
  });
});
