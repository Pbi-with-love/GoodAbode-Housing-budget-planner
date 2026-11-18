import express from 'express';
import request from 'supertest';
import { vi } from 'vitest';
import { createAuthRouter } from '../../../src/modules/auth/auth.routes.js';
import { AuthController } from '../../../src/modules/auth/auth.controller.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { AppError } from '../../../src/shared/errors.js';

const authenticateStub = (req: any, _res: any, next: any) => {
  const h = req.headers.authorization as string | undefined;
  if (!h) throw AppError.unauthorized('x');
  req.user = { id: 'u1', role: h.replace('Bearer ', '') };
  next();
};

function makeApp() {
  const noop = vi.fn((_req, res) => res.status(200).end());
  const controller = {
    register: noop, login: noop, logout: noop, getSession: noop, updateAccount: noop, updateAvatar: noop, changePassword: noop,
    changeRole: vi.fn((_req, res) => res.status(200).end()),
  };
  const app = express();
  app.use(express.json());
  app.use(createAuthRouter(controller as never, authenticateStub as never));
  app.use(errorHandler);
  return { app, controller };
}

describe('PATCH /api/admin/users/:id/role', () => {
  it('401 without a token', async () => {
    const { app, controller } = makeApp();
    await request(app).patch('/api/admin/users/x/role').expect(401);
    expect(controller.changeRole).not.toHaveBeenCalled();
  });

  it.each(['tenant', 'landlord'])('403 forbidden for %s', async (role) => {
    const { app, controller } = makeApp();
    const res = await request(app).patch('/api/admin/users/x/role').set('Authorization', `Bearer ${role}`).expect(403);
    expect(res.body.code).toBe('forbidden');
    expect(controller.changeRole).not.toHaveBeenCalled();
  });

  it('reaches the controller for admin', async () => {
    const { app, controller } = makeApp();
    await request(app).patch('/api/admin/users/x/role').set('Authorization', 'Bearer admin').expect(200);
    expect(controller.changeRole).toHaveBeenCalledOnce();
    expect(controller.changeRole.mock.calls[0]![0].params.id).toBe('x');
  });
});

describe('AuthController.changeRole', () => {
  it('calls the service with actor, target and body, and responds 200', async () => {
    const user = { id: 't1', role: 'admin' };
    const svc = { changeRole: vi.fn().mockResolvedValue(user) };
    const req = { user: { id: 'admin1' }, params: { id: 't1' }, body: { role: 'admin' } };
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };

    await new AuthController(svc as never).changeRole(req as never, res as never);

    expect(svc.changeRole).toHaveBeenCalledWith('admin1', 't1', { role: 'admin' });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(user);
  });
});
