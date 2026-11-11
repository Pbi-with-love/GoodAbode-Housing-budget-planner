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
});
