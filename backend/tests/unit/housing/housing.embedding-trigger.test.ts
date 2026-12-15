import { vi } from 'vitest';

vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: { get: vi.fn().mockResolvedValue(null), set: vi.fn().mockResolvedValue('OK'), del: vi.fn().mockResolvedValue(1) },
}));
const { HousingService } = await import('../../../src/modules/housing/housing.service.js');
const { DestinationService } = await import('../../../src/modules/destination/destination.service.js');

const body = {
  name: 'x', rent: 850, utilities: 60, internet: 20, bedrooms: 1, bathrooms: 1, size_m2: 40,
  description: null, housing_type: 'private_apartment',
  location: { address: 'a', city: 'Tampere', postal_code: '33100', country: 'Finland', latitude: 61.5, longitude: 23.7 },
};
const row = (status = 'draft') => ({ id: 'opt-1', status, images: [] }) as any;

function setup() {
  const repo = { create: vi.fn(), patch: vi.fn(), transition: vi.fn(), get: vi.fn(), delete: vi.fn() };
  const trigger = { requestRefresh: vi.fn() };
  const service = new HousingService(repo as any, new DestinationService(), {} as any, {} as any, trigger);
  return { repo, trigger, service };
}

describe('HousingService embedding trigger', () => {
  it('createListing requests a refresh after a valid create', async () => {
    const { repo, trigger, service } = setup();
    repo.create.mockResolvedValue(row());
    expect(await service.createListing(body, 'u1')).toEqual(row());
    expect(trigger.requestRefresh).toHaveBeenCalledTimes(1);
    expect(repo.create.mock.invocationCallOrder[0]!).toBeLessThan(trigger.requestRefresh.mock.invocationCallOrder[0]!);
  });

  it('createListing does not request a refresh for an invalid body', async () => {
    const { repo, trigger, service } = setup();
    await expect(service.createListing({}, 'u1')).rejects.toMatchObject({ statusCode: 400 });
    expect(trigger.requestRefresh).not.toHaveBeenCalled();
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('patch requests a refresh when the listing exists', async () => {
    const { repo, trigger, service } = setup();
    repo.patch.mockResolvedValue(row());
    await service.patch('opt-1', { name: 'y' });
    expect(trigger.requestRefresh).toHaveBeenCalledTimes(1);
  });

  it('patch does not request a refresh for a missing listing', async () => {
    const { repo, trigger, service } = setup();
    repo.patch.mockResolvedValue(undefined);
    await expect(service.patch('opt-1', { name: 'y' })).rejects.toMatchObject({ statusCode: 404 });
    expect(trigger.requestRefresh).not.toHaveBeenCalled();
  });

  it('transition requests a refresh after a successful publish', async () => {
    const { repo, trigger, service } = setup();
    repo.transition.mockResolvedValue(row('published'));
    await service.transition('opt-1', 'publish');
    expect(trigger.requestRefresh).toHaveBeenCalledTimes(1);
  });

  it('transition does not request a refresh on conflict', async () => {
    const { repo, trigger, service } = setup();
    repo.transition.mockResolvedValue(undefined);
    repo.get.mockResolvedValue(row('archived'));
    await expect(service.transition('opt-1', 'publish')).rejects.toMatchObject({ statusCode: 409 });
    expect(trigger.requestRefresh).not.toHaveBeenCalled();
  });

  it('delete requests a refresh when a listing was deleted', async () => {
    const { repo, trigger, service } = setup();
    repo.delete.mockResolvedValue([]);
    expect(await service.delete('opt-1')).toBe(true);
    expect(trigger.requestRefresh).toHaveBeenCalledTimes(1);
  });

  it('delete does not request a refresh for a missing listing', async () => {
    const { repo, trigger, service } = setup();
    repo.delete.mockResolvedValue(undefined);
    expect(await service.delete('opt-1')).toBe(false);
    expect(trigger.requestRefresh).not.toHaveBeenCalled();
  });

  it('a service built without a trigger still creates listings', async () => {
    const repo = { create: vi.fn().mockResolvedValue(row()) };
    const service = new HousingService(repo as any, new DestinationService(), {} as any, {} as any);
    expect(await service.createListing(body, 'u1')).toEqual(row());
  });
});
