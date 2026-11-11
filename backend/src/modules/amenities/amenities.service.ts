import type { AmenitiesRepository } from './amenities.repository.js';
import type { Amenity } from './amenities.model.js';

export class AmenitiesService {
  constructor(private readonly repo: AmenitiesRepository) {}

  list(): Promise<Amenity[]> {
    return this.repo.list();
  }
}
