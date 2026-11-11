import { describe, expect, it } from 'vitest';
import { CreateAmenityInput, UpdateAmenityInput } from '../../../src/modules/amenities/amenities.schema.js';

describe('amenity schemas', () => {
  it('parses a valid create body, trimming name and defaulting icon to null', () => {
    const r = CreateAmenityInput.parse({ key: 'washing_machine', name: ' Washing machine ', category: 'building' });
    expect(r).toEqual({ key: 'washing_machine', name: 'Washing machine', category: 'building', icon: null });
  });

  it.each([
    ['bad key regex', { key: 'Wi-Fi' }],
    ['empty key', { key: '' }],
    ['51-char key', { key: 'a'.repeat(51) }],
    ['blank name', { name: '  ' }],
    ['101-char name', { name: 'a'.repeat(101) }],
    ['unknown category', { category: 'garden' }],
  ])('create rejects %s', (_n, patch) => {
    expect(CreateAmenityInput.safeParse({ key: 'wifi', name: 'WiFi', category: 'basic', ...patch }).success).toBe(false);
  });

  it('update accepts icon null and an empty object', () => {
    expect(UpdateAmenityInput.safeParse({ icon: null }).success).toBe(true);
    expect(UpdateAmenityInput.safeParse({}).success).toBe(true);
  });
});

