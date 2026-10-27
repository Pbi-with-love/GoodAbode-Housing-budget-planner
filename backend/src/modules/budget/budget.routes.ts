import { Router } from 'express';
import type { BudgetController } from './budget.controller.js';
import type { createAuthMiddleware } from '../../middleware/authenticate.js';

export function createBudgetRouter(
  controller: BudgetController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
): Router {
  const router = Router();

  router.get('/api/budget', authenticate, controller.getMonthlyBudget);
  router.put('/api/budget', authenticate, controller.upsertMonthlyBudget);
  router.delete('/api/budget', authenticate, controller.deleteMonthlyBudget);

  return router;
}
