import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { AmenitiesController } from '../../../src/modules/amenities/amenities.controller.js';

function mockRes() {
  const res = { set: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis() };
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

  it('create answers 201 with the new row', async () => {
    const res = mockRes();
    const service = { create: vi.fn().mockResolvedValue({ id: 'a' }) };
    await new AmenitiesController(service as never).create({ body: { key: 'k' } } as Request, res as unknown as Response);
    expect(service.create).toHaveBeenCalledWith({ key: 'k' });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ id: 'a' });
  });

  it('update passes params.id and body, answers 200', async () => {
    const res = mockRes();
    const service = { update: vi.fn().mockResolvedValue({ id: 'a' }) };
    await new AmenitiesController(service as never).update({ params: { id: 'a' }, body: { name: 'N' } } as unknown as Request, res as unknown as Response);
    expect(service.update).toHaveBeenCalledWith('a', { name: 'N' });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ id: 'a' });
  });

  it('delete answers 204 with no body', async () => {
    const res = mockRes();
    const service = { delete: vi.fn().mockResolvedValue(undefined) };
    await new AmenitiesController(service as never).delete({ params: { id: 'a' } } as unknown as Request, res as unknown as Response);
    expect(service.delete).toHaveBeenCalledWith('a');
    expect(res.status).toHaveBeenCalledWith(204);
    expect(res.send).toHaveBeenCalledWith();
  });

  it('write handlers reject when the service rejects', async () => {
    const c = new AmenitiesController({ create: vi.fn().mockRejectedValue(new Error('x')) } as never);
    await expect(c.create({ body: {} } as Request, mockRes() as unknown as Response)).rejects.toThrow('x');
  });
});
