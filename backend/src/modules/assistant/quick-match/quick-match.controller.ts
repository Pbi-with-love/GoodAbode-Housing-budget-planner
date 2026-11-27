import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../../middleware/authenticate.js';
import { AppError } from '../../../shared/errors.js';
import { QuickMatchService, QuickMatchUnavailable } from './quick-match.service.js';

export class QuickMatchController {
  constructor(private readonly service: QuickMatchService) {}
  match = async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;
    try { res.status(200).json(await this.service.match(req.body, user ? { id: user.id } : undefined)); }
    catch (e) {
      if (e instanceof QuickMatchUnavailable) { res.status(503).json({ error: 'The assistant is not available right now.', code: 'assistant_unavailable' }); return; }
      if (e instanceof AppError) { res.status(e.statusCode).json(e.toJSON()); return; }
      throw e;
    }
  };
}
