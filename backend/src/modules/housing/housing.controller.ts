import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import type { HousingService } from './housing.service.js';
import type { BudgetService } from '../budget/budget.service.js';
import type { HousingOption } from './housing.model.js';
import { summarize } from './housing.model.js';

export class HousingController {
  constructor(
    private readonly service: HousingService,
    private readonly budgetService: BudgetService,
  ) {}

  private async enrichOptions(options: HousingOption[], req: Request) {
    const raw = req.query.user_id as string | undefined;
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const userId = raw && UUID_RE.test(raw) ? raw : undefined;
    const budgetAmount = userId ? await this.budgetService.amountFor(userId) : undefined;
    return options.map((o) => summarize(o, budgetAmount));
  }

  getHousingOption = async (req: Request, res: Response): Promise<void> => {
    const id = req.query.id as string | undefined;

    if (id) {
      const option = await this.service.get(id);
      const enriched = await this.enrichOptions([option], req);
      res.status(200).json({ options: enriched });
    } else {
      const options = await this.service.list();
      const enriched = await this.enrichOptions(options, req);
      res.status(200).json({ options: enriched });
    }
  };

  createHousingOption = async (req: Request, res: Response): Promise<void> => {
    const option = await this.service.create(req.body);
    const enriched = await this.enrichOptions([option], req);
    res.status(201).json({ options: enriched });
  };

  updateHousingOption = async (req: Request, res: Response): Promise<void> => {
    const option = await this.service.update(req.body);
    const enriched = await this.enrichOptions([option], req);
    res.status(200).json({ options: enriched });
  };

  deleteHousingOption = async (req: Request, res: Response): Promise<void> => {
    const id = req.query.id as string | undefined;
    if (!id) {
      throw AppError.badRequest('Housing ID is required.');
    }
    const deleted = await this.service.delete(id);
    if (!deleted) {
      throw AppError.notFound('Housing option was not found.');
    }
    res.status(204).send();
  };
}
