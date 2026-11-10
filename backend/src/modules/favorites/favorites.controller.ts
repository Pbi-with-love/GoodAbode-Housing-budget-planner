import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { requiredUuid } from '../../shared/query.js';
import type { FavoritesService } from './favorites.service.js';

export class FavoritesController {
  constructor(private readonly service: FavoritesService) {}

  listFavorites = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const options = await this.service.list(user.id);
    res.status(200).json({ options });
  };

  listFavoriteIds = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const housing_ids = await this.service.listIds(user.id);
    res.status(200).json({ housing_ids });
  };

  addFavorite = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    await this.service.add(user.id, req.body);
    res.status(204).send();
  };

  removeFavorite = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const housingId = requiredUuid(req.params.housingId, 'Housing ID');
    await this.service.remove(user.id, housingId);
    res.status(204).send();
  };
}
