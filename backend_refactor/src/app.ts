import express from 'express';
import { errorHandler } from './middleware/error-handler.js';
import { AppError } from './shared/errors.js';

const app = express();

app.use(express.json());

// Routes will be mounted here by feature tickets

// 404 handler for unknown routes
app.use((_req, _res, next) => {
  next(AppError.notFound('Not found'));
});

// Error handler must be last
app.use(errorHandler);

export { app };
