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

// Mock redis before importing the service
vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  },
}));

import argon2 from 'argon2';
import { AuthService } from '../../../src/modules/auth/auth.service.js';

const mockUser: User = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  name: 'John',
  email: 'john@example.com',
  created_at: '2025-01-01T00:00:00.000Z',
};

const mockCredentials: UserCredentials = {
  ...mockUser,
  password_hash: '$argon2id$hashed',
};

function createMockRepos() {
  const userRepo = {
    createUser: vi.fn().mockResolvedValue(mockUser),
    getUserCredentials: vi.fn().mockResolvedValue(mockCredentials),
    updateName: vi.fn().mockResolvedValue({ ...mockUser, name: 'Jane' }),
  };
  const authRepo = {
    createSession: vi.fn().mockResolvedValue('2025-02-01T00:00:00.000Z'),
    getUserForToken: vi.fn().mockResolvedValue(mockUser),
    deleteSession: vi.fn().mockResolvedValue(true),
  };
  return { userRepo, authRepo };
}

describe('AuthService', () => {
  let service: AuthService;
  let userRepo: ReturnType<typeof createMockRepos>['userRepo'];
  let authRepo: ReturnType<typeof createMockRepos>['authRepo'];

  beforeEach(() => {
    vi.clearAllMocks();
    const mocks = createMockRepos();
    userRepo = mocks.userRepo;
    authRepo = mocks.authRepo;
    service = new AuthService(userRepo as any, authRepo as any);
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
      );
      expect(authRepo.createSession).toHaveBeenCalledWith(
        mockUser.id,
        expect.stringMatching(/^[0-9a-f]{64}$/),
      );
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
      expect(authRepo.getUserForToken).toHaveBeenCalledWith(
        expect.stringMatching(/^[0-9a-f]{64}$/),
      );
    });

    it('throws 401 AppError when token is invalid', async () => {
      authRepo.getUserForToken.mockResolvedValueOnce(null);

      await expect(
        service.authenticate('invalid-token'),
      ).rejects.toSatisfy((err: AppError) => {
        expect(err).toBeInstanceOf(AppError);
        expect(err.statusCode).toBe(401);
        expect(err.message).toBe('Session was not found or has expired.');
        return true;
      });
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

  describe('updateName()', () => {
    it('updates and returns the user', async () => {
      const user = await service.updateName(mockUser.id, { name: 'Jane' });

      expect(user.name).toBe('Jane');
      expect(userRepo.updateName).toHaveBeenCalledWith(mockUser.id, 'Jane');
    });

    it('throws 400 AppError for an empty name', async () => {
      await expect(service.updateName(mockUser.id, { name: '' })).rejects.toSatisfy(
        (err: AppError) => {
          expect(err).toBeInstanceOf(AppError);
          expect(err.statusCode).toBe(400);
          return true;
        },
      );
      expect(userRepo.updateName).not.toHaveBeenCalled();
    });

    it('throws 404 AppError when the user no longer exists', async () => {
      userRepo.updateName.mockResolvedValueOnce(undefined);

      await expect(service.updateName(mockUser.id, { name: 'Jane' })).rejects.toSatisfy(
        (err: AppError) => {
          expect(err).toBeInstanceOf(AppError);
          expect(err.statusCode).toBe(404);
          return true;
        },
      );
    });
  });
});
