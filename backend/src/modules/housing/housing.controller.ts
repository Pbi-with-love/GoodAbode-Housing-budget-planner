import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { AppError } from '../../shared/errors.js';
import { readFormFile } from '../../middleware/upload.js';
import type { HousingService } from './housing.service.js';
import type { BudgetService } from '../budget/budget.service.js';
import type { HousingOption } from './housing.model.js';
import type { ListingAction } from './housing.model.js';
import { canView, summarize } from './housing.model.js';
import type { Destination } from '../destination/destination.model.js';
import { estimate } from '../destination/destination.model.js';
import type { DestinationService } from '../destination/destination.service.js';
import { optionalTextQuery, optionalUuidQuery, requiredUuid } from '../../shared/query.js';

export class HousingController {
  constructor(
    private readonly service: HousingService,
    private readonly budgetService: BudgetService,
    private readonly destinations: DestinationService,
  ) {}

  private async enrichOptions(
    options: HousingOption[],
    req: Request,
    destination?: Destination,
  ) {
    const userId = (req as Partial<AuthenticatedRequest>).user?.id;
    const budgetAmount = userId ? await this.budgetService.amountFor(userId) : undefined;
    const summaries = options.map((o) => summarize(o, budgetAmount));

    if (destination) {
      for (const summary of summaries) {
        summary.commute = estimate(
          {
            latitude: summary.location.latitude,
            longitude: summary.location.longitude,
          },
          destination,
        );
      }
    }

    return summaries;
  }

  getHousingOption = async (req: Request, res: Response): Promise<void> => {
    const id = optionalUuidQuery(req.query.id, 'Housing ID');
    const destinationId = optionalTextQuery(req.query.destination, 'Destination');
    const destination =
      destinationId === undefined ? undefined : this.destinations.get(destinationId);

    if (destinationId !== undefined && destination === undefined) {
      throw AppError.notFound('Destination was not found.');
    }

    const viewer = (req as Partial<AuthenticatedRequest>).user;
    if (id) {
      const option = await this.service.getVisible(id, viewer);
      const enriched = await this.enrichOptions([option], req, destination);
      res.status(200).json({ options: enriched });
    } else {
      const options = (await this.service.list()).filter((o) => canView(o, viewer));
      const enriched = await this.enrichOptions(options, req, destination);
      res.status(200).json({ options: enriched });
    }
  };

  createHousingOption = async (req: Request, res: Response): Promise<void> => {
    const option = await this.service.create(req.body, (req as AuthenticatedRequest).user.id);
    const enriched = await this.enrichOptions([option], req);
    res.status(201).json({ options: enriched });
  };

  updateHousingOption = async (req: Request, res: Response): Promise<void> => {
    const option = await this.service.update(req.body);
    const enriched = await this.enrichOptions([option], req);
    res.status(200).json({ options: enriched });
  };

  private async one(option: HousingOption, req: Request) {
    return (await this.enrichOptions([option], req))[0];
  }

  searchListings = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as Partial<AuthenticatedRequest>).user?.id;
    const budget = userId ? await this.budgetService.amountFor(userId) : undefined;
    const page = await this.service.search(req.query, userId ? { budget } : undefined);
    res.status(200).json({ ...page, items: page.items.map((o) => summarize(o, budget)) });
  };

  getListing = async (req: Request, res: Response): Promise<void> => {
    const id = requiredUuid(req.params.id, 'Housing ID');
    const option = await this.service.getVisible(id, (req as Partial<AuthenticatedRequest>).user);
    res.status(200).json(await this.one(option, req));
  };

  createListing = async (req: Request, res: Response): Promise<void> => {
    const option = await this.service.createListing(req.body, (req as AuthenticatedRequest).user.id);
    res.status(201).json(await this.one(option, req));
  };

  patchListing = async (req: Request, res: Response): Promise<void> => {
    const option = await this.service.patch(req.params.id as string, req.body);
    res.status(200).json(await this.one(option, req));
  };

  deleteListing = async (req: Request, res: Response): Promise<void> => {
    if (!(await this.service.delete(req.params.id as string))) {
      throw AppError.notFound('Housing option was not found.');
    }
    res.status(204).send();
  };

  uploadListingImage = async (req: Request, res: Response): Promise<void> => {
    res.status(201).json(await this.service.uploadImage(req.params.id as string, await readFormFile(req, 'file')));
  };

  deleteListingImage = async (req: Request, res: Response): Promise<void> => {
    await this.service.deleteImage(req.params.id as string, req.params.imageId);
    res.status(204).send();
  };

  reorderListingImages = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.service.reorderImages(req.params.id as string, req.body));
  };

  transitionListing = (action: ListingAction) => async (req: Request, res: Response): Promise<void> => {
    const option = await this.service.transition(req.params.id as string, action);
    res.status(200).json(await this.one(option, req));
  };

  deleteHousingOption = async (req: Request, res: Response): Promise<void> => {
    const id = requiredUuid(req.query.id, 'Housing ID');
    const deleted = await this.service.delete(id);
    if (!deleted) {
      throw AppError.notFound('Housing option was not found.');
    }
    res.status(204).send();
  };
}
