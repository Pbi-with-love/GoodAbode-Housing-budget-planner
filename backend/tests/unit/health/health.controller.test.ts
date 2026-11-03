import type { Request, Response } from 'express';
import type postgres from 'postgres';
import { HealthController } from '../../../src/modules/health/health.controller.js';

function mockResponse() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
}

describe('HealthController', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 200 when the database answers', async () => {
    const sql = vi.fn().mockResolvedValue([{ '?column?': 1 }]) as unknown as postgres.Sql;
    const res = mockResponse();

    await new HealthController(sql).check({} as Request, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ status: 'ok', database: 'ok' });
  });

  it('returns 503 when the database is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const sql = vi.fn().mockRejectedValue(new Error('connection refused')) as unknown as postgres.Sql;
    const res = mockResponse();

    await new HealthController(sql).check({} as Request, res);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      status: 'degraded',
      database: 'unavailable',
    });
  });
});
