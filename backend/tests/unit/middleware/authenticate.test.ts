import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';
import {
  createAuthMiddleware,
  createOptionalAuthMiddleware,
  requireRole,
  requireListingOwner,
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

describe('requireListingOwner', () => {
  const ID = '11111111-1111-4111-8111-111111111111';
  const NOT_FOUND = { statusCode: 404, code: 'not_found', message: 'Housing option was not found.' };
  const housing = { get: vi.fn() };
  const nxt = vi.fn();
  const listing = (owner: { id: string } | null, status: string) => housing.get.mockResolvedValue({ id: ID, owner, status });
  const call = (u: unknown, query: unknown = { id: ID }) =>
    requireListingOwner(housing as never, (r) => (r as any).query.id)(
      { headers: {}, query, user: u } as unknown as Request,
      res,
      nxt,
    );
  const landlord = (id: string) => ({ id, role: 'landlord' });

  beforeEach(() => {
    housing.get.mockReset();
    nxt.mockReset();
  });

  it('passes the owner', async () => {
    listing({ id: 'u1' }, 'draft');
    await call(landlord('u1'));
    expect(nxt).toHaveBeenCalledOnce();
    expect(nxt).toHaveBeenCalledWith();
    expect(housing.get).toHaveBeenCalledWith(ID);
  });

  it.each([{ id: 'u9' }, null])('passes an admin (owner %j)', async (owner) => {
    listing(owner, 'draft');
    await call({ id: 'a1', role: 'admin' });
    expect(nxt).toHaveBeenCalledOnce();
  });

  it('forbids a non-owner on a published listing', async () => {
    listing({ id: 'u1' }, 'published');
    await expect(call(landlord('u2'))).rejects.toMatchObject({
      statusCode: 403, code: 'forbidden', message: 'You do not have permission to do this.',
    });
    expect(nxt).not.toHaveBeenCalled();
  });

  it.each(['draft', 'rented', 'archived'])('hides a non-owned %s listing as 404', async (status) => {
    listing({ id: 'u1' }, status);
    await expect(call(landlord('u2'))).rejects.toMatchObject(NOT_FOUND);
    expect(nxt).not.toHaveBeenCalled();
  });

  it('hides an ownerless draft from a landlord', async () => {
    listing(null, 'draft');
    await expect(call(landlord('u2'))).rejects.toMatchObject(NOT_FOUND);
  });

  it('returns 401 without req.user', async () => {
    await expect(call(undefined)).rejects.toMatchObject({ statusCode: 401, code: 'unauthorized' });
    expect(housing.get).not.toHaveBeenCalled();
  });

  it.each([[undefined, 'Housing ID is required.'], ['nope', 'Housing ID must be a valid UUID.']])(
    'rejects id %j',
    async (id, message) => {
      await expect(call(landlord('u1'), { id })).rejects.toMatchObject({ statusCode: 400, message });
      expect(housing.get).not.toHaveBeenCalled();
    },
  );

  it('propagates the 404 for a missing listing', async () => {
    const e = AppError.notFound('Housing option was not found.');
    housing.get.mockRejectedValue(e);
    await expect(call(landlord('u1'))).rejects.toBe(e);
  });
});
