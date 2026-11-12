import { ListingSearchQuery, ListingInput, ListingPatch, CreateHousingInput, UpdateHousingInput, toDraft } from '../../../src/modules/housing/housing.schema.js';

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

describe('ListingSearchQuery filters', () => {
  const full = {
    city: ' Tampere ', housing_type: 'studio, shared_apartment,studio,', min_rent: '400', max_rent: '900',
    max_total: '1000', bedrooms_min: '1', min_size_m2: '25', available_by: '2027-01-01', bbox: '23.6,61.4,23.9,61.6',
  };
  const msg = {
    city: 'City must be text of at most 100 characters.',
    housing_type: 'Housing type must be a comma-separated list of: studio, private_apartment, shared_apartment, family_apartment.',
    min_rent: 'Min rent must be a number from 0 to 1000000.',
    max_rent: 'Max rent must be a number from 0 to 1000000.',
    max_total: 'Max total must be a number from 0 to 1000000.',
    bedrooms_min: 'Minimum bedrooms must be a whole number from 0 to 100.',
    min_size_m2: 'Min size must be a number from 0 to 100000.',
    available_by: 'Available by must be a date (YYYY-MM-DD).',
    bbox: 'Bbox must be minLng,minLat,maxLng,maxLat with longitudes from -180 to 180, latitudes from -90 to 90 and min <= max.',
  };

  it('applies defaults with no filters', () => {
    expect(ListingSearchQuery.parse({})).toEqual({ page: 1, page_size: 20, sort: 'newest' });
  });

  it('parses every filter', () => {
    expect(ListingSearchQuery.parse(full)).toMatchObject({
      city: 'Tampere', housing_type: ['studio', 'shared_apartment'], min_rent: 400, max_rent: 900, max_total: 1000,
      bedrooms_min: 1, min_size_m2: 25, available_by: '2027-01-01',
      bbox: { minLng: 23.6, minLat: 61.4, maxLng: 23.9, maxLat: 61.6 },
    });
  });

  it.each([
    { city: '' }, { city: '  ' }, { housing_type: '' }, { housing_type: ',' },
    { min_rent: '' }, { bbox: '' }, { available_by: '' },
  ])('treats blank %o as absent', (q) => {
    const key = Object.keys(q)[0] as keyof typeof q;
    expect(ListingSearchQuery.parse(q)[key]).toBeUndefined();
  });

  it('keeps min_rent 0', () => {
    expect(ListingSearchQuery.parse({ min_rent: '0' }).min_rent).toBe(0);
  });

  it.each([
    ['city', 'x'.repeat(101)], ['city', ['a', 'b']],
    ['housing_type', 'loft'], ['housing_type', 'studio,loft'], ['housing_type', ['studio', 'studio']],
    ['min_rent', '-1'], ['min_rent', 'abc'], ['min_rent', '1000001'], ['max_rent', 'abc'], ['max_total', '-5'],
    ['bedrooms_min', '1.5'], ['bedrooms_min', '-1'], ['bedrooms_min', '101'], ['min_size_m2', '100001'],
    ['available_by', '2027-13-01'], ['available_by', '01.01.2027'],
    ['bbox', '1,2,3'], ['bbox', '1,2,3,4,5'], ['bbox', 'a,2,3,4'], ['bbox', '-181,0,0,1'],
    ['bbox', '0,-91,1,0'], ['bbox', '2,0,1,1'], ['bbox', '0,2,1,1'],
  ] as [keyof typeof msg, unknown][])('rejects %s=%j', (key, value) => {
    const result = ListingSearchQuery.safeParse({ [key]: value });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.errors[0]!.message).toBe(msg[key]);
  });

  it('rejects min_rent above max_rent', () => {
    const result = ListingSearchQuery.safeParse({ min_rent: '900', max_rent: '400' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.errors[0]!.message).toBe('Min rent must not be greater than max rent.');
  });

  it('accepts equal min_rent and max_rent', () => {
    expect(ListingSearchQuery.safeParse({ min_rent: '400', max_rent: '400' }).success).toBe(true);
  });
});

describe('ListingSearchQuery destination', () => {
  const msg = (q: object) => {
    const r = ListingSearchQuery.safeParse(q);
    return r.success ? null : r.error.errors[0]!.message;
  };

  it('defaults to undefined', () => {
    const q = ListingSearchQuery.parse({});
    expect([q.destination, q.max_commute_min, q.within_budget, q.sort]).toEqual([undefined, undefined, undefined, 'newest']);
  });

  it('parses valid values', () => {
    expect(
      ListingSearchQuery.parse({ destination: ' tuni-hervanta ', max_commute_min: '30', within_budget: 'true', sort: 'commute' }),
    ).toMatchObject({ destination: 'tuni-hervanta', max_commute_min: 30, within_budget: true, sort: 'commute' });
    expect(ListingSearchQuery.parse({ within_budget: 'false' }).within_budget).toBe(false);
    const q = ListingSearchQuery.parse({ destination: '', max_commute_min: '', within_budget: '' });
    expect([q.destination, q.max_commute_min, q.within_budget]).toEqual([undefined, undefined, undefined]);
  });

  const DEST = 'Destination must be text of at most 100 characters.';
  const MAX = 'Max commute must be a whole number from 1 to 300.';
  const WB = 'Within budget must be true or false.';
  it.each([
    [{ destination: 'x'.repeat(101) }, DEST],
    [{ destination: ['a', 'b'] }, DEST],
    ...['0', '301', '2.5', 'abc'].map((v) => [{ destination: 'tamk-main', max_commute_min: v }, MAX] as [object, string]),
    ...['yes', '1', ['true', 'true']].map((v) => [{ within_budget: v }, WB] as [object, string]),
    [{ sort: 'distance' }, 'Sort must be one of newest, price_asc, price_desc, size_desc, commute.'],
    [{ max_commute_min: '30' }, 'Max commute needs a destination.'],
    [{ sort: 'commute' }, 'Sort by commute needs a destination.'],
  ] as [object, string][])('rejects %j', (q, m) => {
    expect(msg(q)).toBe(m);
  });
});

describe('ListingInput amenity_ids', () => {
  const A = crypto.randomUUID();
  const B = crypto.randomUUID();
  const MSG = 'Amenity IDs must be a list of at most 100 UUIDs.';
  const { images: _i, amenities: _a, ...base } = validInput();

  it('lower-cases and dedupes in order of first appearance', () => {
    const r = ListingInput.parse({ ...base, amenity_ids: [A.toUpperCase(), A, B] });
    expect(r.amenity_ids).toEqual([A, B]);
  });

  it('omitted is undefined, [] stays []', () => {
    expect(ListingInput.parse(base).amenity_ids).toBeUndefined();
    expect(ListingInput.parse({ ...base, amenity_ids: [] }).amenity_ids).toEqual([]);
  });

  it.each([
    [['x']],
    [[1]],
    [null],
    ['abc'],
    [Array.from({ length: 101 }, () => crypto.randomUUID())],
  ])('rejects %j', (ids) => {
    const r = ListingInput.safeParse({ ...base, amenity_ids: ids });
    expect(r.success).toBe(false);
    expect(!r.success && r.error.errors[0]!.message).toBe(MSG);
  });

  it('a patch with only amenity_ids is valid', () => {
    expect(ListingPatch.safeParse({ amenity_ids: [] }).success).toBe(true);
  });
});

describe('ListingSearchQuery amenities', () => {
  const MSG = 'Amenities must be a comma-separated list of amenity keys (a-z, 0-9, _).';

  it('trims, drops blanks and dedupes', () => {
    expect(ListingSearchQuery.parse({ amenities: ' wifi, sauna,wifi,' }).amenities).toEqual(['wifi', 'sauna']);
  });

  it.each(['', ',', ' , '])('treats %j as absent', (v) => {
    expect(ListingSearchQuery.parse({ amenities: v }).amenities).toBeUndefined();
  });

  it.each(['Wifi', 'wi-fi', 'wifi,' + 'a'.repeat(51), ['wifi', 'sauna']])('rejects %j', (v) => {
    const r = ListingSearchQuery.safeParse({ amenities: v });
    expect(r.success).toBe(false);
    expect(!r.success && r.error.errors[0]!.message).toBe(MSG);
  });
});
