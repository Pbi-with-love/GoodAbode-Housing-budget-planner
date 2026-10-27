import { AppError } from '../../shared/errors.js';
import type { Location } from './location.model.js';
import type { LocationRepository } from './location.repository.js';
import { CreateLocationInput, UpdateLocationInput } from './location.schema.js';

export class LocationService {
  constructor(private readonly repository: LocationRepository) {}

  async list(): Promise<Location[]> {
    return this.repository.list();
  }

  async get(id: string): Promise<Location> {
    const location = await this.repository.get(id);
    if (!location) {
      throw AppError.notFound('Location was not found.');
    }
    return location;
  }

  async create(body: unknown): Promise<Location> {
    const result = CreateLocationInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    return this.repository.create(result.data);
  }

  async update(id: string, body: unknown): Promise<Location> {
    const result = UpdateLocationInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const location = await this.repository.update(id, result.data);
    if (!location) {
      throw AppError.notFound('Location was not found.');
    }
    return location;
  }

  async delete(id: string): Promise<void> {
    try {
      const deleted = await this.repository.delete(id);
      if (!deleted) {
        throw AppError.notFound('Location was not found.');
      }
    } catch (err: unknown) {
      if (err instanceof AppError) throw err;
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code: string }).code === '23503'
      ) {
        throw AppError.badRequest(
          'Location is referenced by a housing option and cannot be deleted.',
        );
      }
      throw err;
    }
  }
}
