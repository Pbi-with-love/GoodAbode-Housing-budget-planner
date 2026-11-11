import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { AmenitiesController } from '../../../src/modules/amenities/amenities.controller.js';

function mockRes() {
  const res = { set: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  return res;
}

describe('AmenitiesController', () => {
  it('list sets cache header, 200 and the items', async () => {
    const items = [{ id: 'a' }];
    const res = mockRes();
    await new AmenitiesController({ list: vi.fn().mockResolvedValue(items) } as never).list({} as Request, res as unknown as Response);
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'max-age=3600');
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(items);
  });

  it('list rejects when the service rejects', async () => {
    const c = new AmenitiesController({ list: vi.fn().mockRejectedValue(new Error('db down')) } as never);
    await expect(c.list({} as Request, mockRes() as unknown as Response)).rejects.toThrow('db down');
  });
});
