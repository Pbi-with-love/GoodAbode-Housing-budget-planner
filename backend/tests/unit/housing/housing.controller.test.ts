import type { Request, Response } from 'express';
import { HousingController } from '../../../src/modules/housing/housing.controller.js';
import type { HousingOption } from '../../../src/modules/housing/housing.model.js';

function makeOption(overrides: Partial<HousingOption> = {}): HousingOption {
  return {
    id: 'opt-1',
    location: {
      id: 'loc-1',
      address: 'Kullervonkatu 4',
      city: 'Tampere',
      postal_code: '33500',
      country: 'Finland',
      latitude: 61.5038,
      longitude: 23.7875,
    },
    name: 'Test Apartment',
    rent: 850,
    utilities: 60,
    internet: 20,
    bedrooms: 2,
    bathrooms: 1,
    size_m2: 54.5,
    description: null,
    housing_type: 'private_apartment',
    images: [],
    amenities: [],
    status: 'published',
    owner: null,
    ...overrides,
  };
}

const ID = '11111111-1111-4111-8111-111111111111';

function mockResponse() {
  const res = {
    status: vi.fn(),
    json: vi.fn(),
  };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
}

function createController() {
  const service = {
    getVisible: vi.fn().mockResolvedValue(makeOption()),
    recommend: vi.fn(),
    createListing: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  };
  const budgetService = {
    amountFor: vi.fn().mockResolvedValue(undefined),
  };
  const controller = new HousingController(service as never, budgetService as never);
  return { controller, service, budgetService };
}

describe('HousingController summaries', () => {
  it('always includes cost_per_m2', async () => {
    const { controller } = createController();
    const res = mockResponse();

    await controller.getListing({ params: { id: ID } } as unknown as Request, res as unknown as Response);

    const payload = res.json.mock.calls[0]![0] as { cost_per_m2: number };
    expect(payload.cost_per_m2).toBe(17.06);
  });

  it('returns a bare summary, not the v1 { options } wrapper', async () => {
    const { controller } = createController();
    const res = mockResponse();

    await controller.getListing({ params: { id: ID } } as unknown as Request, res as unknown as Response);

    const payload = res.json.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload.id).toBe('opt-1');
    expect(payload.options).toBeUndefined();
  });
});

describe('HousingController session budget', () => {
  const U = { id: 'u1' };

  it("uses the session user's budget", async () => {
    const { controller, budgetService } = createController();
    budgetService.amountFor.mockResolvedValue(1000);
    const res = mockResponse();
    await controller.getListing({ params: { id: ID }, user: U } as unknown as Request, res as unknown as Response);
    expect(budgetService.amountFor).toHaveBeenCalledTimes(1);
    expect(budgetService.amountFor).toHaveBeenCalledWith('u1');
    const o = res.json.mock.calls[0]![0] as Record<string, unknown>;
    expect(o.budget_status).toBe('within');
    expect(o.remaining).toBe(70);

    budgetService.amountFor.mockResolvedValue(900);
    const res2 = mockResponse();
    await controller.getListing({ params: { id: ID }, user: U } as unknown as Request, res2 as unknown as Response);
    const o2 = res2.json.mock.calls[0]![0] as Record<string, unknown>;
    expect(o2.budget_status).toBe('over');
    expect(o2.over_by).toBe(30);
  });

  it('has no budget for anonymous requests', async () => {
    const { controller, budgetService } = createController();
    const res = mockResponse();
    await controller.getListing({ params: { id: ID } } as unknown as Request, res as unknown as Response);
    expect(budgetService.amountFor).not.toHaveBeenCalled();
    const o = res.json.mock.calls[0]![0] as Record<string, unknown>;
    expect(o.budget_status).toBe('no_budget');
    expect('remaining' in o).toBe(false);
    expect('over_by' in o).toBe(false);
  });

  it("createListing and patchListing use the writer's budget", async () => {
    const { controller, service, budgetService } = createController();
    service.createListing.mockResolvedValue(makeOption());
    service.patch.mockResolvedValue(makeOption());
    await controller.createListing({ body: {}, user: U } as unknown as Request, mockResponse() as unknown as Response);
    await controller.patchListing(
      { params: { id: ID }, body: {}, user: U } as unknown as Request,
      mockResponse() as unknown as Response,
    );
    expect(budgetService.amountFor).toHaveBeenCalledTimes(2);
    expect(budgetService.amountFor).toHaveBeenCalledWith('u1');
  });
});

describe('HousingController create owner', () => {
  const U = { id: 'u1', role: 'landlord' };
  it('createListing passes the session user as owner', async () => {
    const { controller, service } = createController();
    service.createListing.mockResolvedValue(makeOption());
    const req = { body: {}, user: U } as unknown as Request;
    await controller.createListing(req, mockResponse() as unknown as Response);
    expect(service.createListing).toHaveBeenCalledWith({}, 'u1');
  });
});


describe('HousingController recommendations', () => {
  it.each([undefined, 1000, 900])('includes housing totals and session budget fields for budget %s', async (budget) => {
    const { controller, service, budgetService } = createController();
    budgetService.amountFor.mockResolvedValue(budget);
    const recommendation = { score: 80, matched: ['transport'], reasons: ['Near a tram stop.'] };
    const nearby = [{ category: 'transport', distance_m: 100 }];
    service.recommend.mockResolvedValue({ preferences: { near: ['transport'], max_nearby_m: 800 }, items: [{ ...makeOption(), recommendation, nearby }], total: 1 });
    const res = mockResponse();
    await controller.recommendListings({ query: { near: 'transport' }, ...(budget === undefined ? {} : { user: { id: 'u1' } }) } as unknown as Request, res as unknown as Response);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ total: 1, items: [expect.objectContaining({
      total: 930, cost_per_m2: 17.06, budget_status: budget === undefined ? 'no_budget' : budget > 930 ? 'within' : 'over', recommendation, nearby,
      ...(budget === 1000 ? { remaining: 70 } : budget === 900 ? { over_by: 30 } : {}),
    })] }));
  });
});
