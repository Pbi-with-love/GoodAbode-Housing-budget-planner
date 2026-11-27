import type postgres from 'postgres';
import { HousingRepository, listingFilterSql } from '../../../src/modules/housing/housing.repository.js';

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

function makeRepo(rows: object[], amenityRows: object[] = []) {
  const queries: string[] = [];
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = Object.assign(
    (strings: TemplateStringsArray | object, ...values: unknown[]) => {
      if (!Array.isArray(strings) || !('raw' in strings)) return { __set: strings };
      const text = (strings as TemplateStringsArray).join('?');
      queries.push(text);
      calls.push({ text, values });
      if (text.includes('COUNT(*)::int AS total')) return Promise.resolve([{ total: 7 }]);
      if (text.includes('FROM amenities')) return Promise.resolve(amenityRows);
      return Promise.resolve(text.includes('FROM housing_images') ? [] : rows);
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

  it('returns each amenity with its catalogue key, category and icon', async () => {
    const sauna = { id: 'a1', key: 'sauna', name: 'Sauna', category: 'building', icon: null };
    const { repo, calls } = makeRepo([baseRow], [{ housing_id: 'h1', ...sauna }]);
    const [option] = await repo.list();

    expect(option!.amenities).toEqual([sauna]);
    expect(calls.find((c) => c.text.includes('FROM amenities'))!.text).toContain('a.key, a.name, a.category, a.icon');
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
    const count = calls.find((c) => c.text.includes('COUNT(*)::int AS total'))!;
    expect(count.text).toContain("status = 'published'");
  });

  const all = {
    page: 1, page_size: 20, sort: 'newest', city: 'Tampere', housing_type: ['studio'], min_rent: 400, max_rent: 900,
    max_total: 1000, bedrooms_min: 1, min_size_m2: 25, available_by: '2027-01-01',
    bbox: { minLng: 23.6, minLat: 61.4, maxLng: 23.9, maxLat: 61.6 },
  } as const;

  it.each([
    ['AND lower(l.city) = lower(?::text)', ['Tampere']],
    ['AND h.housing_type = ANY(?::text[])', [['studio']]],
    ['AND h.rent >= ?::numeric', [400]],
    ['AND h.rent <= ?::numeric', [900]],
    ['AND (h.rent + h.utilities + h.internet) <= ?::numeric', [1000]],
    ['AND h.bedrooms >= ?::int', [1]],
    ['AND h.size_m2 >= ?::numeric', [25]],
    ['AND (h.available_from IS NULL OR h.available_from <= ?::date)', ['2027-01-01']],
    [
      'AND l.longitude BETWEEN ?::numeric AND ?::numeric AND l.latitude BETWEEN ?::numeric AND ?::numeric',
      [23.6, 23.9, 61.4, 61.6],
    ],
  ])('applies %s to the page and count queries', async (fragment, values) => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listPublished(all as never);
    const hits = calls.filter((c) => squash(c.text) === fragment);
    expect(hits).toHaveLength(2);
    for (const h of hits) expect(h.values).toEqual(values);
  });

  it('emits no condition without filters', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listPublished({ page: 1, page_size: 20, sort: 'newest' });
    expect(calls.some((c) => squash(c.text).startsWith('AND '))).toBe(false);
  });

  it('treats 0 as a filter', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listPublished({ page: 1, page_size: 20, sort: 'newest', min_rent: 0 });
    const hit = calls.find((c) => squash(c.text) === 'AND h.rent >= ?::numeric')!;
    expect(hit.values).toEqual([0]);
  });

  it('counts with the same join and status', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    const result = await repo.listPublished(all as never);
    const count = calls.find((c) => c.text.includes('COUNT(*)::int AS total'))!;
    expect(count.text).toContain('JOIN locations l ON l.id = h.location_id');
    expect(count.text).toContain("h.status = 'published'");
    expect(result.total).toBe(7);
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

describe('HousingRepository total_below and listPublishedPoints', () => {
  const squash = (t: string) => t.replace(/\s+/g, ' ').trim();
  const TB = 'AND (h.rent + h.utilities + h.internet) < ?::numeric';
  const tb = (calls: { text: string }[]) => calls.filter((c) => squash(c.text) === TB);

  it('adds total_below to the page and count queries', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listPublished({ page: 1, page_size: 20, sort: 'newest', total_below: 1000 });
    expect(tb(calls)).toHaveLength(2);
    tb(calls).forEach((c) => expect(c.values).toEqual([1000]));
  });

  it('omits total_below when unset', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listPublished({ page: 1, page_size: 20, sort: 'newest' });
    expect(tb(calls)).toHaveLength(0);
  });

  it('loads unpaged points with numeric coordinates', async () => {
    const { repo, calls } = makeRepo([{ id: 'h1', latitude: '61.5', longitude: '23.8' }]);
    const pts = await repo.listPublishedPoints({ page: 1, page_size: 20, sort: 'commute', total_below: 1000 });
    expect(pts).toEqual([{ id: 'h1', latitude: 61.5, longitude: 23.8 }]);
    const q = calls.find((c) => c.text.includes('SELECT h.id, l.latitude, l.longitude'))!;
    expect(q.text).toContain("h.status = 'published'");
    expect(q.text).not.toContain('LIMIT');
    expect(q.text).not.toContain('OFFSET');
    const texts = calls.map((c) => squash(c.text));
    expect(texts.filter((t) => t === 'h.published_at DESC NULLS LAST, h.id')).toHaveLength(1);
    expect(tb(calls)).toHaveLength(1);
  });

  it('orders points by the sql sort', async () => {
    const { repo, calls } = makeRepo([]);
    await repo.listPublishedPoints({ page: 1, page_size: 20, sort: 'price_asc' });
    expect(calls.map((c) => squash(c.text))).toContain('(h.rent + h.utilities + h.internet) ASC, h.id');
  });
});

describe('HousingRepository amenity_ids', () => {
  const A = '11111111-1111-4111-8111-111111111111';
  const B = '22222222-2222-4222-8222-222222222222';
  const squash = (t: string) => t.replace(/\s+/g, ' ').trim();
  const draft = {
    name: 'x', rent: 1, utilities: 1, internet: 1, bedrooms: 1, bathrooms: 1, size_m2: 1,
    description: null, housing_type: 'studio', images: [], amenities: [],
    location: { address: 'a', city: 'c', postal_code: 'p', country: 'FI', latitude: 1, longitude: 2 },
  };

  function makeAmenityRepo(rows: object[], known: string[]) {
    const calls: { text: string; values: unknown[] }[] = [];
    const state = { beginRejected: false };
    const sql: any = Object.assign(
      (strings: TemplateStringsArray | object, ...values: unknown[]) => {
        if (!Array.isArray(strings) || !('raw' in strings)) return { __set: strings };
        const text = squash((strings as TemplateStringsArray).join('?'));
        calls.push({ text, values });
        if (text.includes('INSERT INTO housing_amenities')) return Promise.resolve(known.map((amenity_id) => ({ amenity_id })));
        return Promise.resolve(text.includes('FROM housing_images') || text.includes('FROM amenities') ? [] : rows);
      },
      {
        array: (v: unknown[]) => v,
        begin: async (fn: (tx: unknown) => Promise<unknown>) => {
          try { return await fn(sql); } catch (e) { state.beginRejected = true; throw e; }
        },
      },
    );
    return { repo: new HousingRepository(sql as unknown as postgres.Sql), calls, state };
  }
  const writes = (calls: { text: string }[]) => calls.filter((c) => /(INSERT|DELETE)[^]*housing_amenities/.test(c.text));

  it('create deletes then inserts the links after the listing row', async () => {
    const { repo, calls } = makeAmenityRepo([baseRow], [A, B]);
    await repo.create({ ...draft, amenity_ids: [A, B] } as never, 'o1');
    const texts = calls.map((c) => c.text);
    const iOpt = texts.findIndex((t) => t.includes('INSERT INTO housing_options'));
    const iDel = texts.findIndex((t) => t.includes('DELETE FROM housing_amenities WHERE housing_id ='));
    const iIns = texts.findIndex((t) => t.includes('INSERT INTO housing_amenities'));
    expect(iOpt).toBeGreaterThanOrEqual(0);
    expect(iDel).toBeGreaterThan(iOpt);
    expect(iIns).toBeGreaterThan(iDel);
    expect(texts[iIns]).toContain('FROM amenities a WHERE a.id = ANY(');
    expect(texts[iIns]).toContain('::uuid[]');
    expect(calls[iIns]!.values).toContainEqual([A, B]);
  });

  it.each([[undefined], [[]]])('create with amenity_ids %j runs no link write', async (ids) => {
    const { repo, calls } = makeAmenityRepo([baseRow], []);
    await repo.create({ ...draft, amenity_ids: ids } as never, 'o1');
    expect(writes(calls)).toHaveLength(0);
  });

  it('patch with amenity_ids only bumps updated_at, then replaces links', async () => {
    const { repo, calls } = makeAmenityRepo([baseRow], [A]);
    await repo.patch('h1', { amenity_ids: [A] });
    expect(calls.some((c) => c.text.includes('UPDATE housing_options SET updated_at = NOW()'))).toBe(true);
    for (const c of calls) for (const v of c.values as { __set?: object }[]) expect(v?.__set ?? {}).not.toHaveProperty('amenity_ids');
    const w = writes(calls).map((c) => c.text);
    expect(w[0]).toContain('DELETE FROM housing_amenities');
    expect(w[1]).toContain('INSERT INTO housing_amenities');
  });

  it('patch with [] clears without inserting', async () => {
    const { repo, calls } = makeAmenityRepo([baseRow], []);
    await repo.patch('h1', { amenity_ids: [] });
    const w = writes(calls).map((c) => c.text);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('DELETE FROM housing_amenities');
  });

  it('patch without amenity_ids leaves links alone', async () => {
    const { repo, calls } = makeAmenityRepo([baseRow], []);
    await repo.patch('h1', { rent: 900 });
    expect(writes(calls)).toHaveLength(0);
  });

  it('patch on a missing listing writes no links', async () => {
    const { repo, calls } = makeAmenityRepo([], [A]);
    expect(await repo.patch('h1', { amenity_ids: [A] })).toBeUndefined();
    expect(writes(calls)).toHaveLength(0);
  });

  it('create rejects an unknown id and never reads the listing back', async () => {
    const { repo, calls, state } = makeAmenityRepo([baseRow], [A]);
    await expect(repo.create({ ...draft, amenity_ids: [A, B] } as never, 'o1')).rejects.toMatchObject({
      statusCode: 400, code: 'unknown_amenity', message: `Amenity ${B} was not found.`,
    });
    expect(state.beginRejected).toBe(true);
    expect(calls.some((c) => c.text.includes('WHERE h.id ='))).toBe(false);
  });

  it('patch rejects an unknown id inside the transaction', async () => {
    const { repo, state } = makeAmenityRepo([baseRow], [A]);
    await expect(repo.patch('h1', { amenity_ids: [A, B] })).rejects.toMatchObject({
      statusCode: 400, code: 'unknown_amenity', message: `Amenity ${B} was not found.`,
    });
    expect(state.beginRejected).toBe(true);
  });
});

describe('HousingRepository amenities filter', () => {
  const squash = (t: string) => t.replace(/\s+/g, ' ').trim();
  const F =
    'AND h.id IN (SELECT ha.housing_id FROM housing_amenities ha JOIN amenities a ON a.id = ha.amenity_id WHERE a.key = ANY(?::text[]) GROUP BY ha.housing_id HAVING COUNT(*) = ?::int)';
  const am = (calls: { text: string }[]) => calls.filter((c) => squash(c.text) === F);
  const p = { page: 1, page_size: 20, sort: 'newest', amenities: ['wifi', 'sauna'] } as const;

  it('filters the page and count queries', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listPublished({ ...p });
    expect(am(calls)).toHaveLength(2);
    am(calls).forEach((c) => expect(c.values).toEqual([['wifi', 'sauna'], 2]));
  });

  it('filters the commute points query once', async () => {
    const { repo, calls } = makeRepo([]);
    await repo.listPublishedPoints({ ...p });
    expect(am(calls)).toHaveLength(1);
  });

  it('adds nothing without amenities', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listPublished({ page: 1, page_size: 20, sort: 'newest' });
    expect(calls.some((c) => c.text.includes('HAVING COUNT(*)'))).toBe(false);
  });
});

describe('HousingRepository create writes no images', () => {
  const draft = {
    name: 'x', rent: 1, utilities: 1, internet: 1, bedrooms: 1, bathrooms: 1, size_m2: 1,
    description: null, housing_type: 'studio',
    location: { address: 'a', city: 'c', postal_code: 'p', country: 'FI', latitude: 1, longitude: 2 },
  };
  it('create issues no housing_images SQL', async () => {
    const { repo, calls } = makeRepo([{ ...baseRow, id: 'h1' }]);
    await repo.create(draft as never, 'o1');
    expect(calls.some((c) => /INSERT INTO housing_images|DELETE FROM housing_images/.test(c.text))).toBe(false);
  });
});

describe('listingFilterSql', () => {
  it('listingFilterSql binds filters as parameters', async () => {
    const { calls, repo: _r } = makeRepo([]);
    const sql: any = Object.assign(
      (strings: TemplateStringsArray | object, ...values: unknown[]) => {
        if (Array.isArray(strings) && 'raw' in strings) calls.push({ text: (strings as TemplateStringsArray).join('?'), values });
        return Promise.resolve([]);
      },
      { array: (v: unknown[]) => v },
    );
    listingFilterSql(sql as unknown as postgres.Sql, { city: 'Tampere', max_rent: 700 } as any);
    const values = calls.flatMap((c) => c.values);
    const text = calls.map((c) => c.text).join(' ');
    expect(values).toContain('Tampere');
    expect(values).toContain(700);
    expect(text).toContain('lower(l.city)');
    expect(text).toContain('h.rent <=');
  });
});
