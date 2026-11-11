import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../src/shared/errors.js';
import { AmenitiesService } from '../../../src/modules/amenities/amenities.service.js';

describe('AmenitiesService', () => {
  it('list returns what the repository returns', async () => {
    const items = [{ id: 'a', key: 'wifi', name: 'WiFi', category: 'basic', icon: null }];
    const repo = { list: vi.fn().mockResolvedValue(items) };
    expect(await new AmenitiesService(repo as never).list()).toBe(items);
  });

  const ID = '11111111-1111-4111-8111-111111111111';
  const body = { key: 'wifi', name: 'WiFi', category: 'basic' };
  const make = (repo: Record<string, unknown>) => new AmenitiesService(repo as never);

  it('create passes icon null when omitted and returns the row', async () => {
    const row = { id: ID, ...body, icon: null };
    const repo = { create: vi.fn().mockResolvedValue(row) };
    expect(await make(repo).create(body)).toBe(row);
    expect(repo.create).toHaveBeenCalledWith({ ...body, icon: null });
  });

  it('create rejects an invalid body with 400 and never calls the repo', async () => {
    const repo = { create: vi.fn() };
    await expect(make(repo).create({ ...body, key: 'Wi-Fi' })).rejects.toMatchObject({ statusCode: 400, code: 'bad_request' });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('create maps 23505 on amenities_key_key to 409 amenity_key_taken', async () => {
    const repo = { create: vi.fn().mockRejectedValue({ code: '23505', constraint_name: 'amenities_key_key' }) };
    await expect(make(repo).create(body)).rejects.toMatchObject({ statusCode: 409, code: 'amenity_key_taken' });
  });

  it('create maps any other 23505 to 409 amenity_name_taken', async () => {
    const repo = { create: vi.fn().mockRejectedValue({ code: '23505', constraint_name: 'amenities_name_key' }) };
    await expect(make(repo).create(body)).rejects.toMatchObject({ statusCode: 409, code: 'amenity_name_taken' });
  });

  it('create rethrows non-unique errors unchanged', async () => {
    const err = new Error('db down');
    await expect(make({ create: vi.fn().mockRejectedValue(err) }).create(body)).rejects.toBe(err);
  });

  it('update merges over the current row', async () => {
    const cur = { id: ID, key: 'sauna', name: 'Sauna', category: 'building', icon: 'sauna' };
    const updated = { ...cur, icon: null };
    const repo = { get: vi.fn().mockResolvedValue(cur), update: vi.fn().mockResolvedValue(updated) };
    expect(await make(repo).update(ID, { icon: null })).toBe(updated);
    expect(repo.update).toHaveBeenCalledWith(ID, { name: 'Sauna', category: 'building', icon: null });
  });

  it('update rejects a key property with 400 key_immutable', async () => {
    const repo = { get: vi.fn(), update: vi.fn() };
    await expect(make(repo).update(ID, { key: 'sauna', name: 'X' })).rejects.toMatchObject({ statusCode: 400, code: 'key_immutable' });
    expect(repo.get).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('update rejects an empty body with 400', async () => {
    const repo = { get: vi.fn(), update: vi.fn() };
    await expect(make(repo).update(ID, {})).rejects.toMatchObject({ statusCode: 400, message: 'Nothing to update.' });
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('update rejects an invalid field with 400', async () => {
    const repo = { get: vi.fn(), update: vi.fn() };
    await expect(make(repo).update(ID, { name: 'a'.repeat(101) })).rejects.toMatchObject({ statusCode: 400, code: 'bad_request' });
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('update with a non-uuid id throws 404 without calling the repo; missing row throws 404', async () => {
    const repo = { get: vi.fn().mockResolvedValue(undefined), update: vi.fn() };
    await expect(make(repo).update('nope', { name: 'X' })).rejects.toMatchObject({ statusCode: 404, code: 'amenity_not_found' });
    expect(repo.get).not.toHaveBeenCalled();
    await expect(make(repo).update(ID, { name: 'X' })).rejects.toMatchObject({ statusCode: 404, code: 'amenity_not_found' });
  });

  it('update maps 23505 to 409 amenity_name_taken', async () => {
    const repo = {
      get: vi.fn().mockResolvedValue({ id: ID, key: 'k', name: 'A', category: 'basic', icon: null }),
      update: vi.fn().mockRejectedValue({ code: '23505', constraint_name: 'amenities_name_key' }),
    };
    await expect(make(repo).update(ID, { name: 'B' })).rejects.toMatchObject({ statusCode: 409, code: 'amenity_name_taken' });
  });

  it('delete maps repository outcomes and non-uuid ids', async () => {
    const repo = { delete: vi.fn() };
    repo.delete.mockResolvedValueOnce('not_found');
    await expect(make(repo).delete(ID)).rejects.toMatchObject({ statusCode: 404, code: 'amenity_not_found' });
    repo.delete.mockResolvedValueOnce('in_use');
    await expect(make(repo).delete(ID)).rejects.toMatchObject({ statusCode: 409, code: 'amenity_in_use' });
    repo.delete.mockResolvedValueOnce('deleted');
    await expect(make(repo).delete(ID)).resolves.toBeUndefined();
    repo.delete.mockClear();
    await expect(make(repo).delete('nope')).rejects.toBeInstanceOf(AppError);
    expect(repo.delete).not.toHaveBeenCalled();
  });
});
