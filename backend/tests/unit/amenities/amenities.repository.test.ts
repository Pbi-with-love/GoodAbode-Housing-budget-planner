import { describe, expect, it, vi } from 'vitest';
import { AmenitiesRepository } from '../../../src/modules/amenities/amenities.repository.js';

describe('AmenitiesRepository', () => {
  it('list issues one ordered query and passes rows through', async () => {
    const rows = [{ id: 'a', key: 'wifi', name: 'WiFi', category: 'basic', icon: null }];
    const sql = vi.fn().mockResolvedValue(rows);
    const result = await new AmenitiesRepository(sql as never).list();
    expect(result).toBe(rows);
    expect(sql).toHaveBeenCalledTimes(1);
    const text = (sql.mock.calls[0][0] as string[]).join(' ');
    expect(text).toMatch(/FROM amenities\s+ORDER BY category, name/);
  });

  const row = { id: 'a', key: 'wifi', name: 'WiFi', category: 'basic', icon: null };
  const text = (sql: ReturnType<typeof vi.fn>, i = 0) => (sql.mock.calls[i][0] as string[]).join(' ');

  it('get returns the first row or undefined', async () => {
    const sql = vi.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    const repo = new AmenitiesRepository(sql as never);
    expect(await repo.get('a')).toBe(row);
    expect(await repo.get('b')).toBeUndefined();
    expect(text(sql)).toMatch(/WHERE id =/);
  });

  it('create inserts with a generated id and returns the row', async () => {
    const sql = vi.fn().mockResolvedValue([row]);
    const result = await new AmenitiesRepository(sql as never).create({ key: 'wifi', name: 'WiFi', category: 'basic', icon: null });
    expect(result).toBe(row);
    expect(text(sql)).toMatch(/INSERT INTO amenities/);
    expect(text(sql)).toMatch(/RETURNING id, key, name, category, icon/);
    expect(sql.mock.calls[0].slice(1)).toEqual(expect.arrayContaining(['wifi', 'WiFi', 'basic', null]));
  });

  it('update sets name, category, icon and updated_at', async () => {
    const sql = vi.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    const repo = new AmenitiesRepository(sql as never);
    expect(await repo.update('a', { name: 'WiFi', category: 'basic', icon: null })).toBe(row);
    expect(text(sql)).toMatch(/UPDATE amenities/);
    expect(text(sql)).toMatch(/updated_at = NOW\(\)/);
    expect(text(sql)).toMatch(/RETURNING id, key, name, category, icon/);
    expect(await repo.update('b', { name: 'x', category: 'basic', icon: null })).toBeUndefined();
  });

  function deleteWith(...results: unknown[][]) {
    const tx = vi.fn();
    for (const r of results) tx.mockResolvedValueOnce(r);
    const sql = { begin: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
    return { tx, repo: new AmenitiesRepository(sql as never) };
  }

  it('delete returns not_found when the row is missing', async () => {
    const { tx, repo } = deleteWith([]);
    expect(await repo.delete('a')).toBe('not_found');
    expect(tx).toHaveBeenCalledTimes(1);
    expect(text(tx)).toMatch(/FOR UPDATE/);
  });

  it('delete returns in_use and does not delete when a link exists', async () => {
    const { tx, repo } = deleteWith([{ id: 'a' }], [{ used: true }]);
    expect(await repo.delete('a')).toBe('in_use');
    expect(tx.mock.calls.map((_, i) => text(tx, i)).join()).not.toMatch(/DELETE FROM amenities/);
  });

  it('delete deletes an unlinked amenity', async () => {
    const { tx, repo } = deleteWith([{ id: 'a' }], [{ used: false }], []);
    expect(await repo.delete('a')).toBe('deleted');
    expect(text(tx, 1)).toMatch(/housing_amenities/);
    expect(text(tx, 2)).toMatch(/DELETE FROM amenities/);
  });
});
