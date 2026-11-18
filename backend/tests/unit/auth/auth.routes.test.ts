import { AppError } from '../../../src/shared/errors.js';
import express from 'express';
import request from 'supertest';
import { AuthController } from '../../../src/modules/auth/auth.controller.js';
import { createAuthRouter } from '../../../src/modules/auth/auth.routes.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { MAX_IMAGE_BYTES } from '../../../src/modules/media/index.js';

const stubAuth = ((req: any, _res: any, next: any) => {
  req.user = { id: 'u1' };
  next();
}) as any;

function makeApp() {
  const service = { updateAvatar: vi.fn().mockResolvedValue({ id: 'u1', avatar_url: 'x' }) };
  const app = express();
  app.use(express.json());
  app.use(createAuthRouter(new AuthController(service as any), stubAuth));
  app.use(errorHandler);
  return { app, service };
}

describe('PUT /api/account/avatar', () => {
  it('passes the uploaded file bytes to the service', async () => {
    const { app, service } = makeApp();
    const res = await request(app).put('/api/account/avatar').attach('file', Buffer.from('abc'), 'a.jpg');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 'u1', avatar_url: 'x' });
    expect(service.updateAvatar).toHaveBeenCalledWith('u1', Buffer.from('abc'));
  });

  it('passes undefined for a JSON body', async () => {
    const { app, service } = makeApp();
    await request(app).put('/api/account/avatar').send({});
    expect(service.updateAvatar).toHaveBeenCalledWith('u1', undefined);
  });

  it('passes undefined when the multipart body has no file', async () => {
    const { app, service } = makeApp();
    await request(app).put('/api/account/avatar').field('x', 'y');
    expect(service.updateAvatar).toHaveBeenCalledWith('u1', undefined);
  });

  it('400s on a garbage multipart body', async () => {
    const { app, service } = makeApp();
    const res = await request(app)
      .put('/api/account/avatar')
      .set('Content-Type', 'multipart/form-data; boundary=zzz')
      .send('garbage');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_multipart');
    expect(service.updateAvatar).not.toHaveBeenCalled();
  });

  it('413s on an oversized body', async () => {
    const { app, service } = makeApp();
    const res = await request(app)
      .put('/api/account/avatar')
      .attach('file', Buffer.alloc(MAX_IMAGE_BYTES + 1024 * 1024 + 1), 'big.jpg');
    expect(res.status).toBe(413);
    expect(res.body.code).toBe('image_too_large');
    expect(service.updateAvatar).not.toHaveBeenCalled();
  });
});


describe('PUT /api/account/password', () => {
  it('requires authentication and forwards the authenticated identity', async () => {
    const service = { changePassword: vi.fn().mockResolvedValue(undefined) };
    const auth = (req: any, _res: any, next: any) => {
      if (!req.headers.authorization) return next(AppError.unauthorized('Sign in.'));
      req.user = { id: 'u1', email: 'user@example.com' }; next();
    };
    const app = express(); app.use(express.json());
    app.use(createAuthRouter(new AuthController(service as never), auth)); app.use(errorHandler);
    await request(app).put('/api/account/password').send({}).expect(401);
    expect(service.changePassword).not.toHaveBeenCalled();
    const body = { current_password: 'old-password', new_password: 'new-password' };
    await request(app).put('/api/account/password').set('Authorization', 'Bearer token').send(body).expect(204);
    expect(service.changePassword).toHaveBeenCalledWith({ id: 'u1', email: 'user@example.com' }, 'token', body);
  });
});
