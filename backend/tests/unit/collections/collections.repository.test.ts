import type postgres from 'postgres';
import { CollectionsRepository } from '../../../src/modules/collections/collections.repository.js';

function makeRepo() {
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (text.includes('FROM collections c')) {
      return Promise.resolve([{ id: 'c1', name: 'n', created_at: 'x', item_count: 0 }]);
    }
    if (text.includes('COUNT(*)')) return Promise.resolve([{ total: 1 }]);
    return Promise.resolve([{ housing_id: 'h1' }]);
  };
  return { repo: new CollectionsRepository(sql as postgres.Sql), calls };
}

const predicate = "h.status IN ('published', 'rented') OR h.owner_id =";

describe('CollectionsRepository.listItemPage', () => {
  it('pages savable items by added time and counts them', async () => {
    const { repo, calls } = makeRepo();

    await expect(repo.listItemPage('c1', 'u1', { page: 1, page_size: 20 })).resolves.toEqual({
      ids: ['h1'],
      total: 1,
    });

    const ids = calls.find((c) => !c.text.includes('COUNT(*)'))!;
    expect(ids.text).toContain('JOIN housing_options h');
    expect(ids.text).toContain(predicate);
    expect(ids.text).toContain('ORDER BY ci.created_at DESC, ci.housing_id');
    expect(ids.text).toContain('LIMIT');
    expect(ids.text).toContain('OFFSET');
    expect(ids.values).toEqual(expect.arrayContaining(['c1', 'u1', 20, 0]));

    const count = calls.find((c) => c.text.includes('COUNT(*)'))!;
    expect(count.text).toContain(predicate);
    expect(count.values).toEqual(expect.arrayContaining(['c1', 'u1']));
  });
});

describe('CollectionsRepository item_count', () => {
  it('list() counts only savable items', async () => {
    const { repo, calls } = makeRepo();

    const [collection] = await repo.list('u1');

    expect(collection!.item_count).toBe(0);
    expect(calls[0]!.text).toContain('LEFT JOIN housing_options h');
    expect(calls[0]!.text).toContain('COUNT(h.id)');
    expect(calls[0]!.text).toContain(predicate);
    expect(calls[0]!.values).toContain('u1');
  });

  it('get() counts only savable items', async () => {
    const { repo, calls } = makeRepo();

    await repo.get('u1', 'c1');

    expect(calls[0]!.text).toContain('LEFT JOIN housing_options h');
    expect(calls[0]!.text).toContain('COUNT(h.id)');
    expect(calls[0]!.text).toContain(predicate);
    expect(calls[0]!.values).toContain('u1');
  });
});
