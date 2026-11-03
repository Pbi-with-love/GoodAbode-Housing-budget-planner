import { CreateHousingInput, UpdateHousingInput, toDraft } from '../../../src/modules/housing/housing.schema.js';

function validInput(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Test Apartment',
    location: {
      address: 'Street 1',
      city: 'City',
      postal_code: '12345',
      country: 'Country',
      latitude: 61.5,
      longitude: 23.8,
    },
    rent: 850,
    utilities: 60,
    internet: 20,
    bedrooms: 2,
    bathrooms: 1,
    size_m2: 54.5,
    description: null,
    housing_type: 'private_apartment',
    images: ['https://example.com/img1.jpg'],
    amenities: ['WiFi', 'Parking'],
    ...overrides,
  };
}

describe('CreateHousingInput', () => {
  it('parses a valid complete input', () => {
    const result = CreateHousingInput.safeParse(validInput());
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe('Test Apartment');
      expect(result.data.rent).toBe(850);
    }
  });

  it('defaults utilities to 0 when omitted', () => {
    const { utilities: _, ...input } = validInput();
    const result = CreateHousingInput.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.utilities).toBe(0);
    }
  });

  it('defaults internet to 0 when omitted', () => {
    const { internet: _, ...input } = validInput();
    const result = CreateHousingInput.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.internet).toBe(0);
    }
  });

  it('defaults images to [] when omitted', () => {
    const { images: _, ...input } = validInput();
    const result = CreateHousingInput.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.images).toEqual([]);
    }
  });

  it('defaults amenities to [] when omitted', () => {
    const { amenities: _, ...input } = validInput();
    const result = CreateHousingInput.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.amenities).toEqual([]);
    }
  });

  it('rejects invalid housing_type "private-apartment"', () => {
    const result = CreateHousingInput.safeParse(
      validInput({ housing_type: 'private-apartment' }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.errors.map((e) => e.message);
      expect(messages).toContainEqual(
        expect.stringContaining('Housing type must be one of'),
      );
    }
  });

  it.each(['studio', 'private_apartment', 'shared_apartment', 'family_apartment'] as const)(
    'accepts valid housing_type "%s"',
    (type) => {
      const result = CreateHousingInput.safeParse(validInput({ housing_type: type }));
      expect(result.success).toBe(true);
    },
  );

  it('rejects negative bedrooms', () => {
    const result = CreateHousingInput.safeParse(validInput({ bedrooms: -1 }));
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.errors.map((e) => e.message);
      expect(messages).toContainEqual('Bedrooms must be a non-negative integer.');
    }
  });

  it('rejects rent = 0', () => {
    const result = CreateHousingInput.safeParse(validInput({ rent: 0 }));
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.errors.map((e) => e.message);
      expect(messages).toContainEqual('Rent must be greater than 0.');
    }
  });

  it('rejects latitude 100 in nested location', () => {
    const result = CreateHousingInput.safeParse(
      validInput({
        location: {
          address: 'Street 1',
          city: 'City',
          postal_code: '12345',
          country: 'Country',
          latitude: 100,
          longitude: 23.8,
        },
      }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.errors.map((e) => e.message);
      expect(messages).toContainEqual('Latitude is outside the valid range.');
    }
  });

  it('rejects an unrealistically large size', () => {
    const result = CreateHousingInput.safeParse(validInput({ size_m2: 100_001 }));
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.errors.map((e) => e.message);
      expect(messages).toContainEqual('Size must be at most 100000.');
    }
  });

  it('rounds cost values to cents', () => {
    const result = CreateHousingInput.safeParse(
      validInput({ rent: 850.555, utilities: 60.444, internet: 20.999 }),
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.rent).toBe(850.56);
      expect(result.data.utilities).toBe(60.44);
      expect(result.data.internet).toBe(21);
    }
  });
});

describe('UpdateHousingInput', () => {
  it('requires id field', () => {
    const result = UpdateHousingInput.safeParse(validInput());
    expect(result.success).toBe(false);
  });

  it('parses when id is provided', () => {
    const result = UpdateHousingInput.safeParse(
      validInput({ id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' }),
    );
    expect(result.success).toBe(true);
  });
});

describe('toDraft()', () => {
  it('converts images string array to HousingImageDraft[] with display_order = index', () => {
    const input = validInput();
    const parsed = CreateHousingInput.parse(input);
    const draft = toDraft(parsed);

    expect(draft.images).toEqual([
      { image_url: 'https://example.com/img1.jpg', display_order: 0 },
    ]);
  });

  it('converts amenities string array to AmenityDraft[]', () => {
    const input = validInput();
    const parsed = CreateHousingInput.parse(input);
    const draft = toDraft(parsed);

    expect(draft.amenities).toEqual([{ name: 'WiFi' }, { name: 'Parking' }]);
  });

  it('removes repeated amenities so the join table cannot conflict', () => {
    const input = validInput({ amenities: ['WiFi', 'WiFi', 'Parking', 'WiFi'] });
    const parsed = CreateHousingInput.parse(input);
    const draft = toDraft(parsed);

    expect(draft.amenities).toEqual([{ name: 'WiFi' }, { name: 'Parking' }]);
  });
});
