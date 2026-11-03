import type { Request, Response } from 'express';
import { AppError } from '../../../src/shared/errors.js';
import { HousingController } from '../../../src/modules/housing/housing.controller.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';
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
    ...overrides,
  };
}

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
    list: vi.fn().mockResolvedValue([makeOption()]),
    get: vi.fn().mockResolvedValue(makeOption()),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const budgetService = {
    amountFor: vi.fn().mockResolvedValue(undefined),
  };
  const controller = new HousingController(
    service as never,
    budgetService as never,
    new DestinationService(),
  );
  return { controller, service, budgetService };
}

describe('HousingController summaries', () => {
  it('always includes cost_per_m2', async () => {
    const { controller } = createController();
    const res = mockResponse();

    await controller.getHousingOption({ query: {} } as unknown as Request, res as unknown as Response);

    const payload = res.json.mock.calls[0]![0] as { options: { cost_per_m2: number }[] };
    expect(payload.options[0]!.cost_per_m2).toBe(17.06);
  });

  it('adds commute data when a destination is requested', async () => {
    const { controller } = createController();
    const res = mockResponse();

    await controller.getHousingOption(
      { query: { destination: ' tamk-main ' } } as unknown as Request,
      res as unknown as Response,
    );

    const payload = res.json.mock.calls[0]![0] as {
      options: { commute?: { destination: { id: string }; distance_km: number } }[];
    };
    expect(payload.options[0]!.commute?.destination.id).toBe('tamk-main');
    expect(payload.options[0]!.commute?.distance_km).toBe(1.11);
  });

  it('omits commute data when no destination is requested', async () => {
    const { controller } = createController();
    const res = mockResponse();

    await controller.getHousingOption({ query: {} } as unknown as Request, res as unknown as Response);

    const payload = res.json.mock.calls[0]![0] as { options: object[] };
    expect('commute' in payload.options[0]!).toBe(false);
  });

  it('rejects an unknown destination before reading housing', async () => {
    const { controller, service } = createController();
    const res = mockResponse();

    await expect(
      controller.getHousingOption(
        { query: { destination: 'mars' } } as unknown as Request,
        res as unknown as Response,
      ),
    ).rejects.toMatchObject({ statusCode: 404, message: 'Destination was not found.' });

    expect(service.list).not.toHaveBeenCalled();
  });

  it('uses the existing AppError type for missing destinations', async () => {
    const { controller } = createController();

    try {
      await controller.getHousingOption(
        { query: { destination: 'mars' } } as unknown as Request,
        mockResponse() as unknown as Response,
      );
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
    }
  });
});
