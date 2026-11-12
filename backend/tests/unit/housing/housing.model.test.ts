import { total, summarize, canView, toListingImage } from '../../../src/modules/housing/housing.model.js';
import type { HousingOption } from '../../../src/modules/housing/housing.model.js';

function makeOption(overrides: Partial<HousingOption> = {}): HousingOption {
  return {
    id: 'test-id',
    location: {
      id: 'loc-1',
      address: 'Street 1',
      city: 'City',
      postal_code: '12345',
      country: 'Country',
      latitude: 61.5,
      longitude: 23.8,
    },
    name: 'Test Apartment',
    rent: 850,
    utilities: 60,
    internet: 20,
    bedrooms: 2,
    bathrooms: 1,
    size_m2: 54.5,
    description: null,
    housing_type: 'private_apartment',
    owner: null,
    status: 'published',
    deposit: null,
    available_from: null,
    published_at: null,
    images: [],
    amenities: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('total()', () => {
  it('sums rent, utilities, and internet', () => {
    const option = makeOption();
    expect(total(option)).toBe(930);
  });

  it('rounds fractional values to cents', () => {
    const option = makeOption({
      rent: 850.005,
      utilities: 60.003,
      internet: 20.001,
    });
    // 850.005 + 60.003 + 20.001 = 930.009 → roundToCents → 930.01
    expect(total(option)).toBe(930.01);
  });
});

describe('summarize()', () => {
  it('reports the monthly cost per square metre', () => {
    const result = summarize(makeOption());

    expect(result.total).toBe(930);
    expect(result.cost_per_m2).toBe(17.06);
  });

  it('does not divide by zero when size is missing', () => {
    const result = summarize(makeOption({ size_m2: 0 }));

    expect(result.cost_per_m2).toBe(0);
  });

  it('returns status "no_budget" when no budget is provided', () => {
    const option = makeOption();
    const result = summarize(option);

    expect(result.budget_status).toBe('no_budget');
    expect(result.status).toBe('published');
    expect(result.total).toBe(930);
    expect('remaining' in result).toBe(false);
    expect('over_by' in result).toBe(false);
  });

  it('returns status "within" when budget exceeds total', () => {
    const option = makeOption();
    const result = summarize(option, 1000);

    expect(result.budget_status).toBe('within');
    expect(result.status).toBe('published');
    expect(result.total).toBe(930);
    expect(result.remaining).toBe(70);
    expect('over_by' in result).toBe(false);
  });

  it('returns status "over" when total exceeds budget', () => {
    const option = makeOption();
    const result = summarize(option, 900);

    expect(result.budget_status).toBe('over');
    expect(result.status).toBe('published');
    expect(result.total).toBe(930);
    expect(result.over_by).toBe(30);
    expect('remaining' in result).toBe(false);
  });

  it('returns status "over" when budget exactly equals total', () => {
    const option = makeOption();
    const result = summarize(option, 930);

    expect(result.budget_status).toBe('over');
    expect(result.status).toBe('published');
    expect(result.over_by).toBe(0);
    expect('remaining' in result).toBe(false);
  });

  it('keeps the lifecycle status next to budget_status', () => {
    const result = summarize(makeOption({ status: 'published' }), 1000);
    expect(result.status).toBe('published');
    expect(result.budget_status).toBe('within');
  });

  it('does not include remaining or over_by keys when not applicable', () => {
    const noBudget = summarize(makeOption());
    expect('remaining' in noBudget).toBe(false);
    expect('over_by' in noBudget).toBe(false);

    const within = summarize(makeOption(), 1000);
    expect('over_by' in within).toBe(false);

    const over = summarize(makeOption(), 900);
    expect('remaining' in over).toBe(false);
  });
});

describe('canView()', () => {
  const owned = (status: HousingOption['status']) =>
    makeOption({ status, owner: { id: 'l1', name: 'n', avatar_url: null, listing_count: 1 } });
  const tenant = { id: 't1', role: 'tenant' as const };
  const owner = { id: 'l1', role: 'landlord' as const };
  const other = { id: 'l2', role: 'landlord' as const };
  const admin = { id: 'a1', role: 'admin' as const };

  it.each([[undefined], [tenant], [other]])('shows published to %o', (viewer) => {
    expect(canView(owned('published'), viewer)).toBe(true);
  });

  it.each(['draft', 'rented', 'archived'] as const)('%s: owner and admin only', (status) => {
    expect(canView(owned(status), owner)).toBe(true);
    expect(canView(owned(status), admin)).toBe(true);
    expect(canView(owned(status), other)).toBe(false);
    expect(canView(owned(status), undefined)).toBe(false);
  });

  it('an ownerless draft is not visible to anonymous or tenants, but to admins', () => {
    const draft = makeOption({ status: 'draft', owner: null });
    expect(canView(draft, undefined)).toBe(false);
    expect(canView(draft, tenant)).toBe(false);
    expect(canView(draft, admin)).toBe(true);
  });
});

describe('toListingImage', () => {
  it('builds the three variant urls from storage_key', () => {
    const img = toListingImage(
      { publicUrl: (k: string) => 'https://m.test/' + k },
      { id: 'i1', storage_key: 'listings/h1/i1', width: 1920, height: 1080, display_order: 0 },
    );
    expect(img).toEqual({
      id: 'i1',
      urls: {
        thumb: 'https://m.test/listings/h1/i1-thumb.webp',
        medium: 'https://m.test/listings/h1/i1-medium.webp',
        large: 'https://m.test/listings/h1/i1-large.webp',
      },
      width: 1920,
      height: 1080,
      display_order: 0,
    });
  });
});
