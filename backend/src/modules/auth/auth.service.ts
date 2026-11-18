import crypto from 'node:crypto';
import argon2 from 'argon2';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { User } from '../user/user.model.js';
import type { UserRepository } from '../user/user.repository.js';
import { processImage, saveVariants, deleteVariants, type StorageDriver } from '../media/index.js';
import type { AuthRepository } from './auth.repository.js';
import type { AuthSession } from './auth.model.js';
import { RegisterInputSchema, LoginInputSchema, UpdateProfileSchema, ChangeRoleSchema, ChangePasswordSchema } from './auth.schema.js';

export class AuthService {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly authRepo: AuthRepository,
    private readonly storage: StorageDriver,
  ) {}

  async register(name: unknown, email: unknown, password: unknown, role?: unknown): Promise<AuthSession> {
    const parsed = RegisterInputSchema.safeParse({ name, email, password, role });
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }

    const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });

    let user: User;
    try {
      user = await this.userRepo.createUser(parsed.data.name, parsed.data.email, passwordHash, parsed.data.role ?? 'tenant');
    } catch (err: unknown) {
      if (isPostgresError(err) && err.code === '23505') {
        throw AppError.conflict('A user with this email already exists.');
      }
      throw err;
    }

    return this.issueSession(user);
  }

  async login(email: unknown, password: unknown): Promise<AuthSession> {
    const parsed = LoginInputSchema.safeParse({ email, password });
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }

    const credentials = await this.userRepo.getUserCredentials(parsed.data.email);
    if (!credentials) {
      throw AppError.badRequest('Email or password is incorrect.');
    }

    const valid = await argon2.verify(credentials.password_hash, parsed.data.password);
    if (!valid) {
      throw AppError.badRequest('Email or password is incorrect.');
    }

    const user: User = {
      id: credentials.id,
      name: credentials.name,
      email: credentials.email,
      role: credentials.role,
      phone: credentials.phone,
      avatar_url: credentials.avatar_url,
      created_at: credentials.created_at,
    };

    return this.issueSession(user);
  }

  async authenticate(token: string): Promise<User> {
    const tokenHash = hashToken(token);
    // No cache: a revoked session or changed user must take effect on the next request.
    const session = await this.authRepo.getSessionForToken(tokenHash);
    if (!session) {
      throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
    }
    if (session.needsRenewal) {
      await this.authRepo.renewSession(tokenHash);
    }
    return session.user;
  }

  async updateAccount(userId: string, body: unknown): Promise<User> {
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }

    const user = await this.userRepo.updateAccount(userId, parsed.data);
    if (!user) {
      throw AppError.notFound('User was not found.');
    }
    return user;
  }

  async changePassword(user: User, token: string, body: unknown): Promise<void> {
    const parsed = ChangePasswordSchema.safeParse(body);
    if (!parsed.success) throw AppError.badRequest(parsed.error.errors[0]!.message);
    const credentials = await this.userRepo.getUserCredentials(user.email);
    if (!credentials || credentials.id !== user.id ||
        !(await argon2.verify(credentials.password_hash, parsed.data.current_password))) {
      throw AppError.badRequest('Current password is incorrect.', 'current_password_incorrect');
    }
    const passwordHash = await argon2.hash(parsed.data.new_password, { type: argon2.argon2id });
    const changed = await this.userRepo.changePassword(user.id, credentials.password_hash, passwordHash, hashToken(token));
    if (!changed) throw AppError.conflict('Your password changed during this request. Please try again.');
  }

  async updateAvatar(userId: string, file: Buffer | undefined): Promise<User> {
    if (!file) {
      throw AppError.badRequest('Upload an image in the "file" field.', 'avatar_file_required');
    }
    const { variants } = await processImage(file);
    const key = `avatars/${userId}/${crypto.randomUUID()}`;
    try {
      await saveVariants(this.storage, key, variants);
      const saved = await this.userRepo.setAvatarKey(userId, key);
      if (!saved) throw AppError.notFound('User was not found.');
      if (saved.oldKey) await deleteVariants(this.storage, saved.oldKey);
      return saved.user;
    } catch (err) {
      await deleteVariants(this.storage, key);
      throw err;
    }
  }

  async changeRole(actorId: string, targetId: string, body: unknown): Promise<User> {
    const notFound = () => AppError.notFound('User was not found.', 'user_not_found');
    if (!z.string().uuid().safeParse(targetId).success) throw notFound();
    const parsed = ChangeRoleSchema.safeParse(body);
    if (!parsed.success) throw AppError.badRequest(parsed.error.errors[0]!.message);
    if (targetId === actorId) {
      throw AppError.forbidden('You cannot change your own role.', 'cannot_change_own_role');
    }
    const user = await this.userRepo.updateRole(targetId, parsed.data.role);
    if (!user) throw notFound();
    await this.revokeAllSessions(targetId);
    return user;
  }

  async logout(token: string): Promise<boolean> {
    return this.authRepo.deleteSession(hashToken(token));
  }

  async revokeAllSessions(userId: string): Promise<number> {
    return this.authRepo.deleteUserSessions(userId);
  }

  async cleanupExpiredSessions(): Promise<number> {
    return this.authRepo.deleteExpiredSessions();
  }

  private async issueSession(user: User): Promise<AuthSession> {
    const rawToken = crypto.randomBytes(64).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = await this.authRepo.createSession(user.id, tokenHash);

    return {
      user,
      access_token: rawToken,
      token_type: 'Bearer',
      expires_at: expiresAt,
    };
  }
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function isPostgresError(err: unknown): err is { code: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}
