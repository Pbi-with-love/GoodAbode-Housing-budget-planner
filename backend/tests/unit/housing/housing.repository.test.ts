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
    async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?');
      queries.push(text);
      calls.push({ text, values });
      return text.includes('FROM housing_images') || text.includes('FROM amenities') ? [] : rows;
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

    const housingQueries = queries.filter((q) => q.includes('FROM housing_options'));
    expect(housingQueries).toHaveLength(3);
    for (const q of housingQueries) {
      expect(q).toContain('LEFT JOIN users u ON u.id = h.owner_id');
      expect(q).toContain("to_char(h.available_from, 'YYYY-MM-DD')");
      expect(q).toContain("status = 'published'");
      expect(q).not.toMatch(/\b(email|password_hash|phone|avatar_key|role)\b/);
    }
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
