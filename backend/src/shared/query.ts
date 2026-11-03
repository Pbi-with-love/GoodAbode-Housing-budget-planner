import { z } from 'zod';
import { AppError } from './errors.js';

function uuidSchema(label: string) {
  return z
    .string({ invalid_type_error: `${label} must be a valid UUID.` })
    .uuid({ message: `${label} must be a valid UUID.` });
}

/** Validates an optional UUID query parameter; blank values count as absent. */
export function optionalUuidQuery(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const result = uuidSchema(label).safeParse(value);
  if (!result.success) {
    throw AppError.badRequest(result.error.errors[0]!.message);
  }
  return result.data;
}

/** Trims an optional text query parameter; blank values count as absent. */
export function optionalTextQuery(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw AppError.badRequest(`${label} must be a string.`);
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** Validates a required UUID from a query string or route parameter. */
export function requiredUuid(value: unknown, label: string): string {
  if (value === undefined || value === null || value === '') {
    throw AppError.badRequest(`${label} is required.`);
  }
  const result = uuidSchema(label).safeParse(value);
  if (!result.success) {
    throw AppError.badRequest(result.error.errors[0]!.message);
  }
  return result.data;
}
