import crypto from 'node:crypto';
import argon2 from 'argon2';
import { redisClient } from '../../infrastructure/redis.js';
import { AppError } from '../../shared/errors.js';
import type { User } from '../user/user.model.js';
import type { UserRepository } from '../user/user.repository.js';
import type { AuthRepository } from './auth.repository.js';
import type { AuthSession } from './auth.model.js';
import { RegisterInputSchema, LoginInputSchema, UpdateProfileSchema } from './auth.schema.js';

const SESSION_TTL = 900; // 15 minutes in seconds

export class AuthService {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly authRepo: AuthRepository,
  ) {}

  async register(name: unknown, email: unknown, password: unknown): Promise<AuthSession> {
    const parsed = RegisterInputSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }

    const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });

    let user: User;
    try {
      user = await this.userRepo.createUser(parsed.data.name, parsed.data.email, passwordHash);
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
      created_at: credentials.created_at,
    };

    return this.issueSession(user);
  }

  async authenticate(token: string): Promise<User> {
    const tokenHash = hashToken(token);
    const cacheKey = `session:${tokenHash}`;

    // Check Redis cache first
    try {
      const cached = await redisClient.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as User;
      }
    } catch {
      // Redis unavailable — fall through to DB
    }

    // Cache miss or Redis error — query database
    const user = await this.authRepo.getUserForToken(tokenHash);
    if (!user) {
      throw AppError.unauthorized('Session was not found or has expired.');
    }

    // Cache the result in Redis
    try {
      await redisClient.set(cacheKey, JSON.stringify(user), { EX: SESSION_TTL });
    } catch {
      // Best-effort caching — ignore Redis write failures
    }

    return user;
  }

  async updateName(userId: string, body: unknown): Promise<User> {
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.badRequest(parsed.error.errors[0]!.message);
    }

    const user = await this.userRepo.updateName(userId, parsed.data.name);
    if (!user) {
      throw AppError.notFound('User was not found.');
    }
    return user;
  }

  async logout(token: string): Promise<boolean> {
    const tokenHash = hashToken(token);
    const deleted = await this.authRepo.deleteSession(tokenHash);

    // Best-effort cache invalidation
    try {
      await redisClient.del(`session:${tokenHash}`);
    } catch {
      // Ignore Redis errors on logout
    }

    return deleted;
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
