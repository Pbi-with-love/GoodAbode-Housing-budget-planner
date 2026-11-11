import { describe, expect, it, vi } from 'vitest';
import { AmenitiesService } from '../../../src/modules/amenities/amenities.service.js';

describe('AmenitiesService', () => {
  it('list returns what the repository returns', async () => {
    const items = [{ id: 'a', key: 'wifi', name: 'WiFi', category: 'basic', icon: null }];
    const repo = { list: vi.fn().mockResolvedValue(items) };
    expect(await new AmenitiesService(repo as never).list()).toBe(items);
  });
});
