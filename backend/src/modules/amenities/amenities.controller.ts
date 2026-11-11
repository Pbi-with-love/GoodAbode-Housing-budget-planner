import type { Request, Response } from 'express';
import type { AmenitiesService } from './amenities.service.js';

export class AmenitiesController {
  constructor(private readonly service: AmenitiesService) {}

  list = async (_req: Request, res: Response): Promise<void> => {
    const items = await this.service.list();
    res.set('Cache-Control', 'max-age=3600');
    res.status(200).json(items);
  };
}
