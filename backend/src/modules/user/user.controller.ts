import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { requiredUuid } from '../../shared/query.js';
import type { UserService } from './user.service.js';

export class UserController {
  constructor(private readonly service: UserService) {}

  getUser = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.service.getPublic(requiredUuid(req.params.id, 'User ID')));
  };

  getUserListings = async (req: Request, res: Response): Promise<void> => {
    const id = requiredUuid(req.params.id, 'User ID');
    res.status(200).json(await this.service.listingsOf(id, req.query, (req as Partial<AuthenticatedRequest>).user?.id));
  };

  getMyListingStats = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    res.status(200).json(await this.service.listingStats(user.id));
  };

  getMyListings = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    res.status(200).json(await this.service.myListings(user.id, req.query));
  };
}
