import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';
import {
  createAuthMiddleware,
  createOptionalAuthMiddleware,
  requireRole,
  type AuthenticatedRequest,
} from '../../../src/middleware/authenticate.js';
import { AppError } from '../../../src/shared/errors.js';
import type { AuthService } from '../../../src/modules/auth/auth.service.js';
import type { User } from '../../../src/modules/user/user.model.js';

const MSG = 'Session was not found or has expired.';
const req = (authorization?: string) =>
  ({ headers: authorization === undefined ? {} : { authorization } }) as Request;
const res = {} as Response;
const user = { id: 'u1', role: 'tenant' } as unknown as User;

let authService: { authenticate: ReturnType<typeof vi.fn> };
let next: ReturnType<typeof vi.fn>;

beforeEach(() => {
  authService = { authenticate: vi.fn() };
  next = vi.fn();
});

describe('createOptionalAuthMiddleware', () => {
  const mw = () => createOptionalAuthMiddleware(authService as unknown as AuthService);

  it.each([undefined, ''])('continues anonymously with header %j', async (h) => {
    const r = req(h);
    await mw()(r, res, next);
    expect(next).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledWith();
    expect((r as AuthenticatedRequest).user).toBeUndefined();
    expect(authService.authenticate).not.toHaveBeenCalled();
  });

  it('sets req.user for a valid bearer token', async () => {
    authService.authenticate.mockResolvedValue(user);
    const r = req('Bearer good');
    await mw()(r, res, next);
    expect(authService.authenticate).toHaveBeenCalledWith('good');
    expect((r as AuthenticatedRequest).user).toBe(user);
    expect(next).toHaveBeenCalledOnce();
  });

  it.each(['Basic abc', 'Bearer '])('rejects malformed header %s', async (h) => {
    await expect(mw()(req(h), res, next)).rejects.toMatchObject({
      statusCode: 401,
      code: 'session_invalid',
    });
    expect(authService.authenticate).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('propagates the session_invalid error from authenticate', async () => {
    const err = AppError.unauthorized(MSG, 'session_invalid');
    authService.authenticate.mockRejectedValue(err);
    await expect(mw()(req('Bearer bad'), res, next)).rejects.toBe(err);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('createAuthMiddleware (requireAuth)', () => {
  const mw = () => createAuthMiddleware(authService as unknown as AuthService);

  it.each([undefined, ''])('rejects missing token %j', async (h) => {
    await expect(mw()(req(h), res, next)).rejects.toMatchObject({
      statusCode: 401,
      code: 'unauthorized',
      message: MSG,
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('sets req.user for a valid bearer token', async () => {
    authService.authenticate.mockResolvedValue(user);
    const r = req('Bearer good');
    await mw()(r, res, next);
    expect((r as AuthenticatedRequest).user).toBe(user);
    expect(next).toHaveBeenCalledOnce();
  });

  it.each(['Basic abc', 'Bearer '])('rejects malformed header %s', async (h) => {
    await expect(mw()(req(h), res, next)).rejects.toMatchObject({
      statusCode: 401,
      code: 'session_invalid',
    });
    expect(next).not.toHaveBeenCalled();
  });
});

describe('requireRole', () => {
  const mw = requireRole('landlord', 'admin');
  const withRole = (role: string) =>
    ({ headers: {}, user: { ...user, role } }) as unknown as Request;
  const catchErr = (r: Request) => {
    try {
      mw(r, res, next);
    } catch (e) {
      return e;
    }
  };

  it.each(['landlord', 'admin'])('passes role %s', (role) => {
    mw(withRole(role), res, next);
    expect(next).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledWith();
  });

  it('forbids a tenant', () => {
    expect(catchErr(withRole('tenant'))).toMatchObject({
      statusCode: 403,
      code: 'forbidden',
      message: 'You do not have permission to do this.',
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 401 without req.user', () => {
    expect(catchErr(req())).toMatchObject({ statusCode: 401, code: 'unauthorized' });
    expect(next).not.toHaveBeenCalled();
  });
});
