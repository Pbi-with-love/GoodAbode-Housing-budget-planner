import { AppError } from '../../shared/errors.js';
import type { AmenitiesRepository } from './amenities.repository.js';
import type { Amenity } from './amenities.model.js';
import { AmenityId, CreateAmenityInput, UpdateAmenityInput } from './amenities.schema.js';

const notFound = () => AppError.notFound('Amenity was not found.', 'amenity_not_found');

function isUniqueViolation(err: unknown): err is { code: string; constraint_name?: string } {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505';
}

function nameTaken() {
  return AppError.conflict('An amenity with this name already exists.', 'amenity_name_taken');
}

export class AmenitiesService {
  constructor(private readonly repo: AmenitiesRepository) {}

  list(): Promise<Amenity[]> {
    return this.repo.list();
  }

  async create(body: unknown): Promise<Amenity> {
    const parsed = CreateAmenityInput.safeParse(body);
    if (!parsed.success) throw AppError.badRequest(parsed.error.errors[0]!.message);
    try {
      return await this.repo.create(parsed.data);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      throw err.constraint_name === 'amenities_key_key'
        ? AppError.conflict('An amenity with this key already exists.', 'amenity_key_taken')
        : nameTaken();
    }
  }

  async update(id: string, body: unknown): Promise<Amenity> {
    if (!AmenityId.safeParse(id).success) throw notFound();
    if (typeof body === 'object' && body !== null && 'key' in body) {
      throw AppError.badRequest('The amenity key cannot be changed.', 'key_immutable');
    }
    const parsed = UpdateAmenityInput.safeParse(body);
    if (!parsed.success) throw AppError.badRequest(parsed.error.errors[0]!.message);
    const { name, category, icon } = parsed.data;
    if (name === undefined && category === undefined && icon === undefined) {
      throw AppError.badRequest('Nothing to update.');
    }
    const current = await this.repo.get(id);
    if (!current) throw notFound();
    try {
      const updated = await this.repo.update(id, {
        name: name ?? current.name,
        category: category ?? current.category,
        icon: icon === undefined ? current.icon : icon,
      });
      if (!updated) throw notFound();
      return updated;
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken();
      throw err;
    }
  }

  async delete(id: string): Promise<void> {
    if (!AmenityId.safeParse(id).success) throw notFound();
    const outcome = await this.repo.delete(id);
    if (outcome === 'not_found') throw notFound();
    if (outcome === 'in_use') {
      throw AppError.conflict('The amenity is still used by a listing.', 'amenity_in_use');
    }
  }
}
