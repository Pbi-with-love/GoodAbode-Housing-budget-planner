import { z } from 'zod';
import { AppError } from '../../shared/errors.js';

function trimToUndefined(value: unknown): unknown {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }
  return value;
}

function coordinate(label: string, min: number, max: number) {
  const numberMessage = `${label} must be a number.`;
  const rangeMessage = `${label} is outside the valid range.`;

  return z.preprocess(
    (value) => {
      if (value === undefined || value === null) return undefined;
      if (typeof value === 'number') return value;
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed === '') return undefined;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : trimmed;
      }
      return value;
    },
    z
      .number({ invalid_type_error: numberMessage })
      .refine((n) => Number.isFinite(n), { message: numberMessage })
      .refine((n) => n >= min && n <= max, { message: rangeMessage })
      .optional(),
  );
}

const distanceQuerySchema = z
  .object({
    latitude: coordinate('Latitude', -90, 90),
    longitude: coordinate('Longitude', -180, 180),
    housing_id: z.preprocess(
      trimToUndefined,
      z
        .string({ invalid_type_error: 'Housing ID must be a valid UUID.' })
        .uuid({ message: 'Housing ID must be a valid UUID.' })
        .optional(),
    ),
    destination_latitude: coordinate('Destination latitude', -90, 90),
    destination_longitude: coordinate('Destination longitude', -180, 180),
    destination_name: z.string().trim().min(1).max(150).optional(),
    destination: z.preprocess(
      trimToUndefined,
      z.string({ invalid_type_error: 'Destination must be a string.' }).optional(),
    ),
  })
  .superRefine((query, context) => {
    const hasCustom = query.destination_latitude !== undefined || query.destination_longitude !== undefined;
    if (hasCustom && (query.destination_latitude === undefined || query.destination_longitude === undefined || query.destination !== undefined)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Provide both destination coordinates, without a campus ID.' });
    }
    if (query.destination_name !== undefined && !hasCustom) context.addIssue({ code: z.ZodIssueCode.custom, message: 'Destination name needs destination coordinates.' });
    const hasCoordinates = query.latitude !== undefined || query.longitude !== undefined;

    if (query.housing_id !== undefined && hasCoordinates) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide either housing_id or latitude and longitude, not both.',
      });
      return;
    }

    if (query.housing_id === undefined) {
      if (query.latitude === undefined && query.longitude === undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Provide housing_id or both latitude and longitude.',
        });
      } else if (query.latitude !== undefined && query.longitude === undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Longitude is required when latitude is provided.',
        });
      } else if (query.latitude === undefined && query.longitude !== undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Latitude is required when longitude is provided.',
        });
      }
    }
  });

export type DistanceQuery = z.infer<typeof distanceQuerySchema>;

export function parseDistanceQuery(query: unknown): DistanceQuery {
  const result = distanceQuerySchema.safeParse(query);
  if (!result.success) {
    throw AppError.badRequest(result.error.errors[0]!.message);
  }
  return result.data;
}
