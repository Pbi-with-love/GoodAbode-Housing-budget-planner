import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import type { HousingService } from './housing.service.js';

export class HousingController {
  constructor(private readonly service: HousingService) {}

  getHousingOption = async (req: Request, res: Response): Promise<void> => {
    const id = req.query.id as string | undefined;

    if (id) {
      const option = await this.service.get(id);
      res.status(200).json({ options: [option] });
    } else {
      const options = await this.service.list();
      res.status(200).json({ options });
    }
  };

  createHousingOption = async (req: Request, res: Response): Promise<void> => {
    const option = await this.service.create(req.body);
    res.status(201).json({ options: [option] });
  };

  updateHousingOption = async (req: Request, res: Response): Promise<void> => {
    const option = await this.service.update(req.body);
    res.status(200).json({ options: [option] });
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
