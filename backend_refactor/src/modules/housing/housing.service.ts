import { AppError } from '../../shared/errors.js';
import type { HousingOption } from './housing.model.js';
import type { HousingRepository } from './housing.repository.js';
import { CreateHousingInput, UpdateHousingInput, toDraft } from './housing.schema.js';

export class HousingService {
  constructor(private readonly repository: HousingRepository) {}

  async list(): Promise<HousingOption[]> {
    return this.repository.list();
  }

  async get(id: string): Promise<HousingOption> {
    const option = await this.repository.get(id);
    if (!option) {
      throw AppError.notFound('Housing option was not found.');
    }
    return option;
  }

  async create(body: unknown): Promise<HousingOption> {
    const result = CreateHousingInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const draft = toDraft(result.data);
    return this.repository.create(draft);
  }

  async update(body: unknown): Promise<HousingOption> {
    const result = UpdateHousingInput.safeParse(body);
    if (!result.success) {
      throw AppError.badRequest(result.error.errors[0]!.message);
    }
    const draft = toDraft(result.data, result.data.id);
    const option = await this.repository.update(draft);
    if (!option) {
      throw AppError.notFound('Housing option was not found.');
    }
    return option;
  }

  async delete(id: string): Promise<boolean> {
    return this.repository.delete(id);
  }
}
