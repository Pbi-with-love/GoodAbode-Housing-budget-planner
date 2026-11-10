import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { requiredUuid } from '../../shared/query.js';
import type { CollectionsService } from './collections.service.js';

export class CollectionsController {
  constructor(private readonly service: CollectionsService) {}

  listCollections = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const collections = await this.service.list(user.id);
    res.status(200).json({ collections });
  };

  createCollection = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const collection = await this.service.create(user.id, req.body);
    res.status(201).json(collection);
  };

  renameCollection = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const id = requiredUuid(req.params.id, 'Collection ID');
    const collection = await this.service.rename(user.id, id, req.body);
    res.status(200).json(collection);
  };

  deleteCollection = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const id = requiredUuid(req.params.id, 'Collection ID');
    await this.service.delete(user.id, id);
    res.status(204).send();
  };

  listCollectionItems = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const id = requiredUuid(req.params.id, 'Collection ID');
    const options = await this.service.listItems(user.id, id);
    res.status(200).json({ options });
  };

  addCollectionItem = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const id = requiredUuid(req.params.id, 'Collection ID');
    await this.service.addItem(user.id, id, req.body);
    res.status(204).send();
  };

  removeCollectionItem = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const id = requiredUuid(req.params.id, 'Collection ID');
    const housingId = requiredUuid(req.params.housingId, 'Housing ID');
    await this.service.removeItem(user.id, id, housingId);
    res.status(204).send();
  };
}
