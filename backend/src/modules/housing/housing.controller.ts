import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { AppError } from '../../shared/errors.js';
import { readFormFile } from '../../middleware/upload.js';
import type { HousingService } from './housing.service.js';
import type { BudgetService } from '../budget/budget.service.js';
import type { HousingOption } from './housing.model.js';
import type { ListingAction } from './housing.model.js';
import { summarize } from './housing.model.js';
import { requiredUuid } from '../../shared/query.js';

export class HousingController {
  constructor(
    private readonly service: HousingService,
    private readonly budgetService: BudgetService,
  ) {}

  private async enrichOptions(options: HousingOption[], req: Request) {
    const userId = (req as Partial<AuthenticatedRequest>).user?.id;
    const budgetAmount = userId ? await this.budgetService.amountFor(userId) : undefined;
    return options.map((o) => summarize(o, budgetAmount));
  }

  private async one(option: HousingOption, req: Request) {
    return (await this.enrichOptions([option], req))[0];
  }

  adminListings = async (req: Request, res: Response): Promise<void> => {
    const page = await this.service.listForAdmin(req.query);
    res.status(200).json({ ...page, items: await this.enrichOptions(page.items, req) });
  };

  searchListings = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as Partial<AuthenticatedRequest>).user?.id;
    const budget = userId ? await this.budgetService.amountFor(userId) : undefined;
    const page = await this.service.search(req.query, userId ? { budget } : undefined);
    res.status(200).json({ ...page, items: page.items.map((o) => summarize(o, budget)) });
  };

  browseListings = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as Partial<AuthenticatedRequest>).user?.id;
    const budget = userId ? await this.budgetService.amountFor(userId) : undefined;
    const page = await this.service.browse(req.query, userId ? { budget } : undefined);
    res.status(200).json({ ...page, items: page.items.map((o) => summarize(o, budget)) });
  };

  recommendListings = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as Partial<AuthenticatedRequest>).user?.id;
    const budget = userId ? await this.budgetService.amountFor(userId) : undefined;
    const page = await this.service.recommend(req.query, { budget });
    res.status(200).json({ ...page, items: page.items.map((option) => summarize(option, budget)) });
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
}
