import type postgres from 'postgres';
import { HousingRepository } from '../../../src/modules/housing/housing.repository.js';

const baseRow = {
  id: 'h1',
  location_id: 'l1',
  name: 'Studio',
  rent: '650.00',
  utilities: '0',
  internet: '0',
  bedrooms: 1,
  bathrooms: 1,
  size_m2: '30',
  description: null,
  housing_type: 'studio',
  address: 'Street 1',
  city: 'Tampere',
  postal_code: '33100',
  country: 'Finland',
  latitude: '61.5',
  longitude: '23.8',
  status: 'published',
  deposit: '650.00',
  available_from: '2027-01-01',
  published_at: new Date('2026-01-03T00:00:00Z'),
  created_at: new Date('2026-01-02T03:04:05Z'),
  updated_at: new Date('2026-01-02T03:04:05Z'),
  owner_id: 'u1',
  owner_name: 'Aino',
  owner_listing_count: 3,
};

function makeRepo(rows: object[]) {
  const queries: string[] = [];
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = Object.assign(
    (strings: TemplateStringsArray | object, ...values: unknown[]) => {
      if (!Array.isArray(strings) || !('raw' in strings)) return { __set: strings };
      const text = (strings as TemplateStringsArray).join('?');
      queries.push(text);
      calls.push({ text, values });
      if (text.includes('COUNT(*)') && !text.includes('JOIN locations')) return Promise.resolve([{ total: 7 }]);
      return Promise.resolve(text.includes('FROM housing_images') || text.includes('FROM amenities') ? [] : rows);
    },
    { array: (v: unknown[]) => v, begin: (fn: (tx: unknown) => unknown) => fn(sql) },
  );
  return { repo: new HousingRepository(sql as unknown as postgres.Sql), queries, calls };
}

describe('HousingRepository listing fields', () => {
  it('maps lifecycle fields and the public owner', async () => {
    const { repo } = makeRepo([baseRow]);
    const [option] = await repo.list();

    expect(option!.status).toBe('published');
    expect(option!.deposit).toBe(650);
    expect(option!.available_from).toBe('2027-01-01');
    expect(option!.owner).toEqual({ id: 'u1', name: 'Aino', avatar_url: null, listing_count: 3 });
    expect(JSON.parse(JSON.stringify(option)).created_at).toBe('2026-01-02T03:04:05.000Z');
  });

  it('maps a listing without owner, deposit or dates', async () => {
    const { repo } = makeRepo([
      { ...baseRow, owner_id: null, owner_name: null, deposit: null, available_from: null, published_at: null },
    ]);
    const [option] = await repo.list();

    expect(option).toMatchObject({ owner: null, deposit: null, available_from: null, published_at: null });
  });

  it('get and listByIds return the same fields', async () => {
    const { repo } = makeRepo([baseRow]);
    const [listed] = await repo.list();
    expect(listed!.status).toBe('published');

    expect(await repo.get('h1')).toEqual(listed);
    expect((await repo.listByIds(['h1']))[0]).toEqual(listed);
  });

  it('selects the owner without private user columns', async () => {
    const { repo, queries } = makeRepo([baseRow]);
    await repo.list();
    await repo.get('h1');
    await repo.listByIds(['h1']);
    await repo.listPublished({ page: 1, page_size: 20, sort: 'newest' });

    const housingQueries = queries.filter((q) => q.includes('FROM housing_options') && !q.includes('COUNT(*)::int AS total'));
    expect(housingQueries).toHaveLength(4);
    for (const q of housingQueries) {
      expect(q).toContain('LEFT JOIN users u ON u.id = h.owner_id');
      expect(q).toContain("to_char(h.available_from, 'YYYY-MM-DD')");
      expect(q).toContain("status = 'published'");
      expect(q).not.toMatch(/\b(email|password_hash|phone|avatar_key|role)\b/);
    }
  });
});

describe('HousingRepository.listPublished', () => {
  const squash = (t: string) => t.replace(/\s+/g, ' ').trim();

  it('filters published in SQL, paginates and returns the total', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    const result = await repo.listPublished({ page: 3, page_size: 20, sort: 'newest' });

    const q = calls.find((c) => c.text.includes('FROM housing_options') && c.text.includes('LIMIT'))!;
    expect(q.text).toContain("h.status = 'published'");
    expect(q.text).toContain('OFFSET');
    expect(q.values).toEqual(expect.arrayContaining([20, 40]));
    expect(result.total).toBe(7);
    expect(result.items[0]).toEqual((await repo.list())[0]);
  });

  it.each([
    ['newest', 'h.published_at DESC NULLS LAST, h.id'],
    ['price_asc', '(h.rent + h.utilities + h.internet) ASC, h.id'],
    ['price_desc', '(h.rent + h.utilities + h.internet) DESC, h.id'],
    ['size_desc', 'h.size_m2 DESC, h.id'],
  ] as const)('orders by %s', async (sort, fragment) => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listPublished({ page: 1, page_size: 20, sort });
    expect(calls.map((c) => squash(c.text))).toContain(fragment);
  });

  it('counts published listings', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listPublished({ page: 1, page_size: 20, sort: 'newest' });
    const count = calls.find((c) => c.text.includes('COUNT(*)') && !c.text.includes('JOIN locations'))!;
    expect(count.text).toContain("status = 'published'");
  });
});

describe('HousingRepository.create', () => {
  it('create inserts the owner and draft status', async () => {
    const { repo, calls } = makeRepo([{ ...baseRow, id: 'h1' }]);
    await repo.create(
      {
        name: 'x', rent: 1, utilities: 1, internet: 1, bedrooms: 1, bathrooms: 1, size_m2: 1,
        description: null, housing_type: 'studio', images: [], amenities: [],
        location: { address: 'a', city: 'c', postal_code: 'p', country: 'FI', latitude: 1, longitude: 2 },
      } as never,
      'owner-1',
    );
    const insert = calls.find((c) => c.text.includes('INSERT INTO housing_options'))!;
    expect(insert.text).toContain('owner_id');
    expect(insert.text).toContain('status');
    expect(insert.values).toEqual(expect.arrayContaining(['owner-1', 'draft']));
  });
});

describe('HousingRepository.create listing fields', () => {
  const draft = {
    name: 'x', rent: 1, utilities: 1, internet: 1, bedrooms: 1, bathrooms: 1, size_m2: 1,
    description: null, housing_type: 'studio', images: [], amenities: [],
    location: { address: 'a', city: 'c', postal_code: 'p', country: 'FI', latitude: 1, longitude: 2 },
  };

  it('passes deposit and available_from to the INSERT', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.create({ ...draft, deposit: 650, available_from: '2027-01-01' } as never, 'l1');
    const insert = calls.find((c) => c.text.includes('INSERT INTO housing_options'))!;
    expect(insert.text).toContain('deposit');
    expect(insert.text).toContain('available_from');
    expect(insert.values).toEqual(expect.arrayContaining([650, '2027-01-01']));
  });

  it('writes null when they are absent', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.create(draft as never, 'l1');
    const insert = calls.find((c) => c.text.includes('INSERT INTO housing_options'))!;
    expect(insert.values.filter((v) => v === null)).toHaveLength(3); // description + 2
  });
});

describe('HousingRepository.patch', () => {
  it('updates only the given columns and bumps updated_at', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.patch('h1', { rent: 900, description: null });
    const update = calls.find((c) => c.text.includes('UPDATE housing_options'))!;
    expect(update.text).toContain('updated_at = NOW()');
    expect(update.values).toContainEqual({ __set: { rent: 900, description: null } });
    expect(calls.some((c) => /(INSERT|UPDATE|DELETE)[^]*housing_(images|amenities)/.test(c.text))).toBe(false);
    for (const c of calls) {
      for (const v of c.values as { __set?: object }[]) {
        expect(Object.keys(v?.__set ?? {})).not.toEqual(expect.arrayContaining(['status']));
        expect(Object.keys(v?.__set ?? {})).not.toEqual(expect.arrayContaining(['owner_id']));
      }
    }
    expect(calls.some((c) => c.text.includes('UPDATE locations'))).toBe(false);
  });

  it('updates the location row when a location is given', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    const location = { address: 'a', city: 'c', postal_code: 'p', country: 'FI', latitude: 1, longitude: 2 };
    await repo.patch('h1', { location });
    expect(calls.some((c) => c.text.includes('UPDATE locations'))).toBe(true);
    expect(calls.some((c) => c.values.some((v) => (v as any)?.__set === location))).toBe(true);
  });

  it('returns undefined when the listing does not exist', async () => {
    const { repo } = makeRepo([]);
    expect(await repo.patch('h1', { rent: 900 })).toBeUndefined();
  });
});
