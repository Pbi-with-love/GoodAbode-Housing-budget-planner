import type { Request, Response } from 'express';
import type { AmenitiesService } from './amenities.service.js';

export class AmenitiesController {
  constructor(private readonly service: AmenitiesService) {}

  list = async (_req: Request, res: Response): Promise<void> => {
    const items = await this.service.list();
    res.set('Cache-Control', 'max-age=3600');
    res.status(200).json(items);
  };

  create = async (req: Request, res: Response): Promise<void> => {
    res.status(201).json(await this.service.create(req.body));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.service.update(String(req.params.id), req.body));
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    await this.service.delete(String(req.params.id));
    res.status(204).send();
  };
}
