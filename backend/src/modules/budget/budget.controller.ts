import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import type { BudgetService } from './budget.service.js';

export class BudgetController {
  constructor(private readonly service: BudgetService) {}

  getMonthlyBudget = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const budget = await this.service.get(user.id);
    res.status(200).json({ budget: budget ?? null });
  };

  upsertMonthlyBudget = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const budget = await this.service.upsert(user.id, req.body);
    res.status(200).json(budget);
  };

  deleteMonthlyBudget = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    await this.service.delete(user.id);
    res.status(204).send();
  };
}
