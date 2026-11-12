import { vi } from 'vitest';
import type { HousingOption } from '../../../src/modules/housing/housing.model.js';

vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  },
}));

const { canSave } = await import('../../../src/modules/housing/housing.model.js');
const { HousingService } = await import('../../../src/modules/housing/housing.service.js');
const { DestinationService } = await import('../../../src/modules/destination/destination.service.js');

function make(status: string, ownerId: string | null): HousingOption {
  return {
    id: 'opt-1',
    status,
    owner: ownerId ? { id: ownerId, name: 'O', avatar_url: null, listing_count: 1 } : null,
  } as unknown as HousingOption;
}

describe('canSave', () => {
  it.each(['published', 'rented'])('allows %s for anyone', (status) => {
    expect(canSave(make(status, 'o1'), 'u1')).toBe(true);
  });

  it.each(['draft', 'archived'])('hides %s except from its owner', (status) => {
    expect(canSave(make(status, 'o1'), 'u1')).toBe(false);
    expect(canSave(make(status, 'o1'), 'o1')).toBe(true);
  });

  it('hides an ownerless draft', () => {
    expect(canSave(make('draft', null), 'u1')).toBe(false);
  });
});

describe('HousingService.getSavable', () => {
  const repo = { get: vi.fn() };
  const service = new HousingService(repo as never, new DestinationService());

  beforeEach(() => repo.get.mockReset());

  it('resolves a published option', async () => {
    const option = make('published', 'o1');
    repo.get.mockResolvedValue(option);
    await expect(service.getSavable('opt-1', 'u1')).resolves.toBe(option);
  });

  it("rejects another owner's draft with 404", async () => {
    repo.get.mockResolvedValue(make('draft', 'o1'));
    await expect(service.getSavable('opt-1', 'u1')).rejects.toMatchObject({
      statusCode: 404,
      message: 'Housing option was not found.',
    });
  });

  it('resolves the own draft of the user', async () => {
    const option = make('draft', 'u1');
    repo.get.mockResolvedValue(option);
    await expect(service.getSavable('opt-1', 'u1')).resolves.toBe(option);
  });

  it('rejects a missing option with 404', async () => {
    repo.get.mockResolvedValue(undefined);
    await expect(service.getSavable('opt-1', 'u1')).rejects.toMatchObject({ statusCode: 404 });
  });
});
