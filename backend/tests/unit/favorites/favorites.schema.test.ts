import { describe, expect, it } from 'vitest';
import { FavoriteHousingInput } from '../../../src/modules/favorites/favorites.schema.js';

describe('FavoriteHousingInput', () => {
  const housingId = '550e8400-e29b-41d4-a716-446655440000';

  it('accepts a valid housing_id', () => {
    const result = FavoriteHousingInput.safeParse({ housing_id: housingId });
    expect(result.success).toBe(true);
  });

  it('rejects a missing housing_id', () => {
    const result = FavoriteHousingInput.safeParse({});
    expect(result.success).toBe(false);
  });

  it('rejects a non-UUID housing_id', () => {
    const result = FavoriteHousingInput.safeParse({ housing_id: 'not-a-uuid' });
    expect(result.success).toBe(false);
  });
});
