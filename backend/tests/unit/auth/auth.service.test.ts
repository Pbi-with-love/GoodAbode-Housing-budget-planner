import { vi } from 'vitest';
import type { User, UserCredentials } from '../../../src/modules/user/user.model.js';
import { AppError } from '../../../src/shared/errors.js';

// Mock argon2 before importing the service
vi.mock('argon2', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('$argon2id$hashed'),
    verify: vi.fn().mockResolvedValue(true),
    argon2id: 2,
  },
}));

vi.mock('../../../src/modules/media/index.js', async (orig) => ({
  ...(await orig<object>()),
  processImage: vi.fn(),
}));

import argon2 from 'argon2';
import { processImage } from '../../../src/modules/media/index.js';
import { AuthService } from '../../../src/modules/auth/auth.service.js';

const mockUser: User = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  name: 'John',
  email: 'john@example.com',
  role: 'tenant',
  phone: '+358401234567',
  avatar_url: null,
  created_at: '2025-01-01T00:00:00.000Z',
};

const ADMIN = '11111111-1111-4111-8111-111111111111';
const TARGET = mockUser.id;

const mockCredentials: UserCredentials = {
  ...mockUser,
  password_hash: '$argon2id$hashed',
};

function createMockRepos() {
  const userRepo = {
    createUser: vi.fn().mockResolvedValue(mockUser),
    getUserCredentials: vi.fn().mockResolvedValue(mockCredentials),
    changePassword: vi.fn().mockResolvedValue(true),
    updateAccount: vi.fn().mockResolvedValue({ ...mockUser, name: 'Jane' }),
    updateRole: vi.fn().mockResolvedValue({ ...mockUser, role: 'landlord' }),
    setAvatarKey: vi.fn().mockResolvedValue({ user: mockUser, oldKey: 'avatars/u1/old' }),
  };
  const authRepo = {
    createSession: vi.fn().mockResolvedValue('2025-02-01T00:00:00.000Z'),
    getSessionForToken: vi.fn().mockResolvedValue({ user: mockUser, needsRenewal: false }),
    renewSession: vi.fn().mockResolvedValue(undefined),
    deleteSession: vi.fn().mockResolvedValue(true),
    deleteUserSessions: vi.fn().mockResolvedValue(2),
    deleteExpiredSessions: vi.fn().mockResolvedValue(5),
  };
  return { userRepo, authRepo };
}

describe('AuthService', () => {
  let service: AuthService;
  let userRepo: ReturnType<typeof createMockRepos>['userRepo'];
  let authRepo: ReturnType<typeof createMockRepos>['authRepo'];
  let storage: { put: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    const mocks = createMockRepos();
    userRepo = mocks.userRepo;
    authRepo = mocks.authRepo;
    storage = { put: vi.fn().mockResolvedValue(undefined), delete: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(processImage).mockResolvedValue({
      width: 10,
      height: 10,
      variants: { thumb: Buffer.from('T'), medium: Buffer.from('M'), large: Buffer.from('L') },
    } as any);
    service = new AuthService(userRepo as any, authRepo as any, storage as any);
  });

  describe('register()', () => {
    it('returns an AuthSession on successful registration', async () => {
      const session = await service.register('John', 'john@example.com', 'MyPass123!');

      expect(session.user).toEqual(mockUser);
      expect(session.access_token).toMatch(/^[0-9a-f]{128}$/);
      expect(session.token_type).toBe('Bearer');
      expect(session.expires_at).toBe('2025-02-01T00:00:00.000Z');
      expect(userRepo.createUser).toHaveBeenCalledWith(
        'John',
        'john@example.com',
        '$argon2id$hashed',
        'tenant',
      );
      expect(authRepo.createSession).toHaveBeenCalledWith(
        mockUser.id,
        expect.stringMatching(/^[0-9a-f]{64}$/),
      );
    });

    it('passes landlord and explicit tenant roles to createUser', async () => {
      await service.register('John', 'john@example.com', 'MyPass123!', 'landlord');
      await service.register('John', 'john@example.com', 'MyPass123!', 'tenant');

      expect(userRepo.createUser.mock.calls[0]![3]).toBe('landlord');
      expect(userRepo.createUser.mock.calls[1]![3]).toBe('tenant');
    });

    it.each(['admin', '', null, 5, 'Landlord'])('rejects role %j with 400', async (role) => {
      await expect(
        service.register('John', 'john@example.com', 'MyPass123!', role),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err.statusCode).toBe(400);
        expect(err.message).toBe('Role must be tenant or landlord.');
        return true;
      });
      expect(userRepo.createUser).not.toHaveBeenCalled();
    });

    it('throws 409 AppError when email already exists', async () => {
      userRepo.createUser.mockRejectedValueOnce({ code: '23505' });

      await expect(
        service.register('John', 'john@example.com', 'MyPass123!'),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(409);
        expect(err.message).toBe('A user with this email already exists.');
        return true;
      });
    });

    it('throws 400 AppError for invalid input', async () => {
      await expect(
        service.register('', 'john@example.com', 'MyPass123!'),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(400);
        return true;
      });
    });

    it('re-throws unexpected errors from createUser', async () => {
      const unexpectedError = new Error('connection lost');
      userRepo.createUser.mockRejectedValueOnce(unexpectedError);

      await expect(
        service.register('John', 'john@example.com', 'MyPass123!'),
      ).rejects.toThrow('connection lost');
    });
  });

  describe('login()', () => {
    it('returns an AuthSession on successful login', async () => {
      const session = await service.login('john@example.com', 'MyPass123!');

      expect(session.user).toEqual(mockUser);
      expect(session.access_token).toMatch(/^[0-9a-f]{128}$/);
      expect(session.token_type).toBe('Bearer');
      expect(session.expires_at).toBe('2025-02-01T00:00:00.000Z');
      expect(userRepo.getUserCredentials).toHaveBeenCalledWith('john@example.com');
    });

    it('returns the stored role', async () => {
      userRepo.getUserCredentials.mockResolvedValueOnce({ ...mockCredentials, role: 'landlord' });

      const session = await service.login('john@example.com', 'MyPass123!');

      expect(session.user.role).toBe('landlord');
    });

    it('throws 400 AppError when email is not found', async () => {
      userRepo.getUserCredentials.mockResolvedValueOnce(undefined);

      await expect(
        service.login('wrong@example.com', 'MyPass123!'),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(400);
        expect(err.message).toBe('Email or password is incorrect.');
        return true;
      });
    });

    it('throws 400 AppError when password is incorrect', async () => {
      (argon2.verify as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);

      await expect(
        service.login('john@example.com', 'WrongPass1!'),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(400);
        expect(err.message).toBe('Email or password is incorrect.');
        return true;
      });
    });

    it('throws 400 AppError for invalid login input', async () => {
      await expect(
        service.login('bad', 'MyPass123!'),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(400);
        return true;
      });
    });
  });

  describe('authenticate()', () => {
    it('returns a user for a valid token', async () => {
      const user = await service.authenticate('a'.repeat(128));

      expect(user).toEqual(mockUser);
      expect(authRepo.getSessionForToken).toHaveBeenCalledWith(
        expect.stringMatching(/^[0-9a-f]{64}$/),
      );
    });

    it('returns the role from the session lookup', async () => {
      authRepo.getSessionForToken.mockResolvedValueOnce({
        user: { ...mockUser, role: 'admin' },
        needsRenewal: false,
      });

      const user = await service.authenticate('a'.repeat(128));

      expect(user.role).toBe('admin');
    });

    it('throws 401 AppError when token is invalid', async () => {
      authRepo.getSessionForToken.mockResolvedValueOnce(null);

      await expect(
        service.authenticate('invalid-token'),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(401);
        expect(err.code).toBe('session_invalid');
        expect(err.message).toBe('Session was not found or has expired.');
        return true;
      });
    });

    it('reads the session from the repository on every call', async () => {
      authRepo.getSessionForToken
        .mockResolvedValueOnce({ user: mockUser, needsRenewal: false })
        .mockResolvedValueOnce({ user: { ...mockUser, name: 'Jane' }, needsRenewal: false });

      await service.authenticate('a'.repeat(128));
      const second = await service.authenticate('a'.repeat(128));

      expect(authRepo.getSessionForToken).toHaveBeenCalledTimes(2);
      expect(second.name).toBe('Jane');
    });

    it('rejects the next request once the session is gone', async () => {
      authRepo.getSessionForToken
        .mockResolvedValueOnce({ user: mockUser, needsRenewal: false })
        .mockResolvedValueOnce(null);

      await service.authenticate('a'.repeat(128));
      await expect(service.authenticate('a'.repeat(128))).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(401);
        expect(err.message).toBe('Session was not found or has expired.');
        return true;
      });
    });

    it('renews a session with less than 7 days left', async () => {
      authRepo.getSessionForToken.mockResolvedValueOnce({ user: mockUser, needsRenewal: true });

      const user = await service.authenticate('a'.repeat(128));

      expect(user).toEqual(mockUser);
      const tokenHash = authRepo.getSessionForToken.mock.calls[0]![0];
      expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(authRepo.renewSession).toHaveBeenCalledTimes(1);
      expect(authRepo.renewSession).toHaveBeenCalledWith(tokenHash);
    });

    it('does not renew a session with 7 or more days left', async () => {
      await service.authenticate('a'.repeat(128));

      expect(authRepo.renewSession).not.toHaveBeenCalled();
    });
  });

  describe('logout()', () => {
    it('calls deleteSession with the hashed token and returns the result', async () => {
      const result = await service.logout('a'.repeat(128));

      expect(result).toBe(true);
      expect(authRepo.deleteSession).toHaveBeenCalledWith(
        expect.stringMatching(/^[0-9a-f]{64}$/),
      );
    });

    it('returns false when no session was found', async () => {
      authRepo.deleteSession.mockResolvedValueOnce(false);

      const result = await service.logout('nonexistent-token');

      expect(result).toBe(false);
    });
  });

  describe('revokeAllSessions()', () => {
    it('revokeAllSessions deletes every session of the user', async () => {
      const count = await service.revokeAllSessions(mockUser.id);

      expect(count).toBe(2);
      expect(authRepo.deleteUserSessions).toHaveBeenCalledWith(mockUser.id);
    });
  });

  describe('cleanupExpiredSessions()', () => {
    it('cleanupExpiredSessions deletes expired sessions', async () => {
      const count = await service.cleanupExpiredSessions();

      expect(count).toBe(5);
      expect(authRepo.deleteExpiredSessions).toHaveBeenCalledTimes(1);
    });
  });

  describe('updateAccount()', () => {
    it.each([
      [{ name: 'Jane' }, { name: 'Jane' }],
      [{ phone: null }, { phone: null }],
      [{ phone: ' +358401234567 ' }, { phone: '+358401234567' }],
    ])('passes only the provided fields: %j', async (body, fields) => {
      const user = await service.updateAccount(mockUser.id, body);

      expect(userRepo.updateAccount).toHaveBeenCalledWith(mockUser.id, fields);
      expect(user).toEqual({ ...mockUser, name: 'Jane' });
    });

    it('throws 400 AppError with the first message and does not write', async () => {
      await expect(service.updateAccount(mockUser.id, {})).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(400);
        expect(err.message).toBe('Provide name or phone to update.');
        return true;
      });
      expect(userRepo.updateAccount).not.toHaveBeenCalled();
    });

    it('throws 404 AppError when the user no longer exists', async () => {
      userRepo.updateAccount.mockResolvedValueOnce(undefined);

      await expect(service.updateAccount(mockUser.id, { name: 'Jane' })).rejects.toSatisfy(
        (err: AppError) => {
          expect(err).toBeInstanceOf(AppError);
          expect(err.statusCode).toBe(404);
          return true;
        },
      );
    });
  });

  describe('changePassword()', () => {
    it('verifies the current password and saves an argon2 hash with the current token hash', async () => {
      await service.changePassword(mockUser, 'token', { current_password: 'old-password', new_password: 'new-password' });
      expect(argon2.verify).toHaveBeenCalledWith(mockCredentials.password_hash, 'old-password');
      expect(userRepo.changePassword).toHaveBeenCalledWith(mockUser.id, mockCredentials.password_hash, '$argon2id$hashed', expect.stringMatching(/^[a-f0-9]{64}$/));
    });
    it('does not write when the current password is wrong', async () => {
      vi.mocked(argon2.verify).mockResolvedValueOnce(false);
      await expect(service.changePassword(mockUser, 'token', { current_password: 'wrong-password', new_password: 'new-password' })).rejects.toMatchObject({ code: 'current_password_incorrect' });
      expect(userRepo.changePassword).not.toHaveBeenCalled();
    });
    it.each([
      { current_password: 'old-password', new_password: 'short' },
      { current_password: 'old-password', new_password: 'old-password' },
      { current_password: '', new_password: 'new-password' },
    ])('rejects invalid input before accessing credentials', async (body) => {
      await expect(service.changePassword(mockUser, 'token', body)).rejects.toMatchObject({ statusCode: 400 });
      expect(userRepo.getUserCredentials).not.toHaveBeenCalled();
      expect(userRepo.changePassword).not.toHaveBeenCalled();
    });
    it('rejects a simultaneous password change', async () => {
      userRepo.changePassword.mockResolvedValueOnce(false);
      await expect(service.changePassword(mockUser, 'token', { current_password: 'old-password', new_password: 'new-password' })).rejects.toMatchObject({ statusCode: 409 });
    });
  });

  describe('changeRole()', () => {
    const expectNoRepoCalls = () => {
      expect(userRepo.updateRole).not.toHaveBeenCalled();
      expect(authRepo.deleteUserSessions).not.toHaveBeenCalled();
    };

    it('updates the role, then ends the target sessions', async () => {
      const user = await service.changeRole(ADMIN, TARGET, { role: 'landlord' });

      expect(userRepo.updateRole).toHaveBeenCalledOnce();
      expect(userRepo.updateRole).toHaveBeenCalledWith(TARGET, 'landlord');
      expect(authRepo.deleteUserSessions).toHaveBeenCalledOnce();
      expect(authRepo.deleteUserSessions).toHaveBeenCalledWith(TARGET);
      expect(userRepo.updateRole.mock.invocationCallOrder[0]!).toBeLessThan(
        authRepo.deleteUserSessions.mock.invocationCallOrder[0]!,
      );
      expect(user.role).toBe('landlord');
    });

    it('404 user_not_found for a non-UUID target, no repo calls', async () => {
      await expect(service.changeRole(ADMIN, 'abc', { role: 'admin' })).rejects.toMatchObject({
        statusCode: 404,
        code: 'user_not_found',
      });
      expectNoRepoCalls();
    });

    it('404 user_not_found when the user does not exist, sessions untouched', async () => {
      userRepo.updateRole.mockResolvedValueOnce(undefined);

      await expect(service.changeRole(ADMIN, TARGET, { role: 'admin' })).rejects.toMatchObject({
        statusCode: 404,
        code: 'user_not_found',
      });
      expect(authRepo.deleteUserSessions).not.toHaveBeenCalled();
    });

    it('400 for an invalid role, no repo calls', async () => {
      await expect(service.changeRole(ADMIN, TARGET, { role: 'owner' })).rejects.toMatchObject({
        statusCode: 400,
        code: 'bad_request',
        message: 'Role must be tenant, landlord or admin.',
      });
      expectNoRepoCalls();
    });

    it('403 cannot_change_own_role, no repo calls', async () => {
      await expect(service.changeRole(TARGET, TARGET, { role: 'admin' })).rejects.toMatchObject({
        statusCode: 403,
        code: 'cannot_change_own_role',
        message: 'You cannot change your own role.',
      });
      expectNoRepoCalls();
    });
  });

  describe('updateAvatar()', () => {
    const buf = Buffer.from('img');
    const keyRe = /^avatars\/u1\/([0-9a-f-]{36})-(thumb|medium|large)\.webp$/;
    const newKeys = () => storage.put.mock.calls.map((c) => c[0] as string);
    const deleted = () => storage.delete.mock.calls.map((c) => c[0] as string).sort();

    it('stores 3 variants, saves the key, removes the old variants and returns the user', async () => {
      const user = await service.updateAvatar('u1', buf);

      expect(storage.put).toHaveBeenCalledTimes(3);
      const ids = new Set(newKeys().map((k) => keyRe.exec(k)![1]));
      expect(ids.size).toBe(1);
      const sizes: Record<string, string> = { thumb: 'T', medium: 'M', large: 'L' };
      for (const [k, b, type] of storage.put.mock.calls) {
        expect((b as Buffer).toString()).toBe(sizes[keyRe.exec(k as string)![2]!]);
        expect(type).toBe('image/webp');
      }
      expect(userRepo.setAvatarKey).toHaveBeenCalledWith('u1', `avatars/u1/${[...ids][0]}`);
      expect(deleted()).toEqual(['avatars/u1/old-large.webp', 'avatars/u1/old-medium.webp', 'avatars/u1/old-thumb.webp']);
      expect(user).toBe(mockUser);
    });

    it('does not delete anything when there was no old key', async () => {
      userRepo.setAvatarKey.mockResolvedValue({ user: mockUser, oldKey: null });
      await service.updateAvatar('u1', buf);
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('rejects a missing file with avatar_file_required', async () => {
      await expect(service.updateAvatar('u1', undefined)).rejects.toMatchObject({ statusCode: 400, code: 'avatar_file_required' });
      expect(processImage).not.toHaveBeenCalled();
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('passes a processImage error through before writing', async () => {
      const err = AppError.unsupportedMediaType('x', 'unsupported_image_type');
      vi.mocked(processImage).mockRejectedValue(err);
      await expect(service.updateAvatar('u1', buf)).rejects.toBe(err);
      expect(storage.put).not.toHaveBeenCalled();
      expect(userRepo.setAvatarKey).not.toHaveBeenCalled();
    });

    it('deletes the 3 new keys and rethrows when a put fails', async () => {
      const err = new Error('disk');
      storage.put.mockRejectedValueOnce(err);
      await expect(service.updateAvatar('u1', buf)).rejects.toBe(err);
      expect(deleted()).toEqual(newKeys().sort());
      expect(userRepo.setAvatarKey).not.toHaveBeenCalled();
    });

    it('deletes the new keys and 404s when the user row is gone', async () => {
      userRepo.setAvatarKey.mockResolvedValue(undefined);
      await expect(service.updateAvatar('u1', buf)).rejects.toMatchObject({ statusCode: 404 });
      expect(deleted()).toEqual(newKeys().sort());
    });

    it('deletes the new keys and rethrows when setAvatarKey fails', async () => {
      const err = new Error('db');
      userRepo.setAvatarKey.mockRejectedValue(err);
      await expect(service.updateAvatar('u1', buf)).rejects.toBe(err);
      expect(deleted()).toEqual(newKeys().sort());
    });

    it('still resolves when deleting an old variant fails', async () => {
      storage.delete.mockRejectedValue(new Error('gone'));
      await expect(service.updateAvatar('u1', buf)).resolves.toBe(mockUser);
    });
  });
});
