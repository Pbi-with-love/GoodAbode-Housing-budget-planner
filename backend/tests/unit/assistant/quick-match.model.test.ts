import { HOUSING_TYPES } from '../../../src/modules/housing/housing.schema.js';
import { PLACE_CATEGORIES } from '../../../src/modules/places/places.model.js';
import {
  QuickMatchBody, RERANK_SCHEMA, buildParseSchema, cleanWhy, isPermutation,
} from '../../../src/modules/assistant/quick-match/quick-match.model.js';
import { RERANK_PROMPT } from '../../../src/modules/assistant/quick-match/quick-match.prompt.js';

const ids = ['tuni-city-centre', 'tuni-hervanta', 'tamk-main', 'tamk-mediapolis'];
const props = (s: any) => s.properties;

describe('QuickMatchBody', () => {
  it('accepts text or filters, not both', () => {
    const ok = (v: unknown) => QuickMatchBody.safeParse(v).success;
    expect(ok({ text: 'x' })).toBe(true);
    expect(ok({ filters: {} })).toBe(true);
    expect(ok({ text: 'x', filters: {} })).toBe(false);
    expect(ok({})).toBe(false);
    expect(ok({ text: '   ' })).toBe(false);
    expect(ok({ text: 'x'.repeat(501) })).toBe(false);
    expect(ok({ text: 'x', extra: 1 })).toBe(false);
    expect(ok({ filters: 'x' })).toBe(false);
  });
});

describe('buildParseSchema', () => {
  it('carries the enums', () => {
    const s: any = buildParseSchema({ amenityKeys: ['sauna'], destinationIds: ids });
    expect(s.type).toBe('object');
    expect(props(s).amenities.items.enum).toEqual(['sauna']);
    expect(props(s).destination.enum).toEqual(ids);
    expect(props(s).near.items.enum).toEqual([...PLACE_CATEGORIES]);
    expect(props(s).housing_type.items.enum).toEqual([...HOUSING_TYPES]);
    expect(props(s)).not.toHaveProperty('sort');
    expect(props(s)).not.toHaveProperty('within_budget');
    expect(props(s).wishes.maxItems).toBe(5);
    expect(s).not.toHaveProperty('required');
  });
});

describe('RERANK_SCHEMA', () => {
  it('is an object with at most 10 ordered items', () => {
    const s: any = RERANK_SCHEMA;
    expect(s.type).toBe('object');
    expect(props(s).order.maxItems).toBe(10);
    expect(props(s).order.items.required).toEqual(expect.arrayContaining(['id', 'why']));
  });
});

describe('RERANK_PROMPT', () => {
  it('tells the model not to mention prices', () => {
    expect(RERANK_PROMPT).toMatch(/Never mention prices/);
  });

  it('explains the price rank', () => {
    expect(RERANK_PROMPT).toMatch(/price_rank 1 is the cheapest/);
  });
});

describe('cleanWhy', () => {
  it('drops sentences with digits', () => {
    expect(cleanWhy('Quiet street. Only 5 min to the bus! Has a balcony.')).toBe('Quiet street. Has a balcony.');
  });

  it('returns null when the only sentence mentions missing data', () => {
    expect(cleanWhy('Shared apartment fits a room search, and no price is supplied to compare affordability.'))
      .toBeNull();
  });

  it('drops the sentence about missing data and keeps the other sentence', () => {
    expect(cleanWhy('Cheapest of these rooms. Size is not provided.')).toBe('Cheapest of these rooms.');
  });

  it('keeps a number-free explanation based on price rank', () => {
    const why = 'Cheapest shared room, right by the campus.';
    expect(cleanWhy(why)).toBe(why);
  });

  it('caps length and handles junk', () => {
    expect(cleanWhy('word '.repeat(60))!.length).toBeLessThanOrEqual(200);
    expect(cleanWhy('Costs 650.')).toBeNull();
    for (const v of [42, null, '']) expect(cleanWhy(v)).toBeNull();
  });
});

describe('isPermutation', () => {
  it('accepts only each id exactly once', () => {
    expect(isPermutation(['b', 'a'], ['a', 'b'])).toBe(true);
    expect(isPermutation(['a'], ['a', 'b'])).toBe(false);
    expect(isPermutation(['a', 'a'], ['a', 'b'])).toBe(false);
    expect(isPermutation(['a', 'c'], ['a', 'b'])).toBe(false);
  });
});
