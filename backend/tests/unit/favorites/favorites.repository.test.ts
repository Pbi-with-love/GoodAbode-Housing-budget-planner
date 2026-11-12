import type postgres from 'postgres';
import { FavoritesRepository } from '../../../src/modules/favorites/favorites.repository.js';

function makeRepo() {
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?');
    calls.push({ text, values });
    return Promise.resolve(
      text.includes('COUNT(*)') ? [{ total: 2 }] : [{ housing_id: 'h1' }, { housing_id: 'h2' }],
    );
  };
  return { repo: new FavoritesRepository(sql as postgres.Sql), calls };
}

describe('FavoritesRepository.listPage', () => {
  it('pages savable favorites by saved time and counts them', async () => {
    const { repo, calls } = makeRepo();

    await expect(repo.listPage('u1', { page: 3, page_size: 20 })).resolves.toEqual({
      ids: ['h1', 'h2'],
      total: 2,
    });

    const predicate = "h.status IN ('published', 'rented') OR h.owner_id =";
    const ids = calls.find((c) => !c.text.includes('COUNT(*)'))!;
    expect(ids.text).toContain('JOIN housing_options h');
    expect(ids.text).toContain(predicate);
    expect(ids.text).toContain('ORDER BY s.created_at DESC, s.housing_id');
    expect(ids.text).toContain('LIMIT');
    expect(ids.text).toContain('OFFSET');
    expect(ids.values).toEqual(expect.arrayContaining(['u1', 20, 40]));

    const count = calls.find((c) => c.text.includes('COUNT(*)'))!;
    expect(count.text).toContain(predicate);
    expect(count.values).toContain('u1');
  });
});
