import { customDestination, DestinationSearch } from './destination-search.js';
import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import type { GeoPoint } from './destination.model.js';
import { parseDistanceQuery } from './destination.schema.js';
import type { DestinationService } from './destination.service.js';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import type { HousingService } from '../housing/housing.service.js';

export class DestinationController {
  constructor(
    private readonly destinations: DestinationService,
    private readonly housingService: Pick<HousingService, 'getVisible'>,
    private readonly search?: DestinationSearch,
  ) {}

  listDestinations = (_req: Request, res: Response): void => {
    res.status(200).json({ destinations: this.destinations.list() });
  };

  searchDestinations = async (req: Request, res: Response): Promise<void> => {
    if (!this.search) throw AppError.internal('Destination search is unavailable.', 'destination_search_unavailable');
    res.json({ destinations: await this.search.search(req.query.q) });
  };

  getDistance = async (req: Request, res: Response): Promise<void> => {
    const query = parseDistanceQuery(req.query);

    const destination = query.destination_latitude !== undefined && query.destination_longitude !== undefined
      ? customDestination(query.destination_latitude, query.destination_longitude, query.destination_name ?? 'Selected destination')
      : query.destination
      ? this.destinations.get(query.destination)
      : undefined;
    if (query.destination !== undefined && destination === undefined) {
      throw AppError.notFound('Destination was not found.');
    }

    let origin: GeoPoint;
    if (query.housing_id !== undefined) {
      const option = await this.housingService.getVisible(
        query.housing_id,
        (req as Partial<AuthenticatedRequest>).user,
      );
      origin = {
        latitude: option.location.latitude,
        longitude: option.location.longitude,
      };
    } else {
      origin = {
        latitude: query.latitude!,
        longitude: query.longitude!,
      };
    }

    res.status(200).json({
      origin,
      distances: this.destinations.estimates(origin, destination),
    });
  };
}
