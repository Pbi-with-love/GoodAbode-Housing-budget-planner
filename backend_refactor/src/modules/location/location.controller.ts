import type { Request, Response } from 'express';
import type { LocationService } from './location.service.js';

export class LocationController {
  constructor(private readonly service: LocationService) {}

  listLocations = async (_req: Request, res: Response): Promise<void> => {
    const locations = await this.service.list();
    res.status(200).json(locations);
  };

  getLocation = async (req: Request, res: Response): Promise<void> => {
    const id = req.params.id as string;
    const location = await this.service.get(id);
    res.status(200).json(location);
  };

  createLocation = async (req: Request, res: Response): Promise<void> => {
    const location = await this.service.create(req.body);
    res.status(201).json(location);
  };

  updateLocation = async (req: Request, res: Response): Promise<void> => {
    const id = req.params.id as string;
    const location = await this.service.update(id, req.body);
    res.status(200).json(location);
  };

  deleteLocation = async (req: Request, res: Response): Promise<void> => {
    const id = req.params.id as string;
    await this.service.delete(id);
    res.status(204).send();
  };
}
