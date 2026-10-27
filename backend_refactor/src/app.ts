import express from 'express';
import { errorHandler } from './middleware/error-handler.js';
import { createAuthMiddleware } from './middleware/authenticate.js';
import { AppError } from './shared/errors.js';
import { locationRouter } from './modules/location/index.js';
import { sql } from './infrastructure/database.js';
import { UserRepository } from './modules/user/index.js';
import { AuthRepository, AuthService, AuthController, createAuthRouter } from './modules/auth/index.js';

const app = express();

app.use(express.json());

// --- Dependency wiring ---
const userRepo = new UserRepository(sql);
const authRepo = new AuthRepository(sql);
const authService = new AuthService(userRepo, authRepo);
const authController = new AuthController(authService);
const authenticate = createAuthMiddleware(authService);

// --- Routes ---
app.use(createAuthRouter(authController, authenticate));
app.use(locationRouter);

// 404 handler for unknown routes
app.use((_req, _res, next) => {
  next(AppError.notFound('Not found'));
});

// Error handler must be last
app.use(errorHandler);

export { app, authService, authenticate };
