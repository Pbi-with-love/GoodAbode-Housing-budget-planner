import { z } from 'zod';
import { roundToCents } from '../../shared/utils.js';
import { PageQuery } from '../../shared/pagination.js';
import type { HousingDraft, HousingImageDraft, AmenityDraft } from './housing.model.js';

const HOUSING_TYPES = ['studio', 'private_apartment', 'shared_apartment', 'family_apartment'] as const;

export const LISTING_SORTS = ['newest', 'price_asc', 'price_desc', 'size_desc'] as const;
export type ListingSort = (typeof LISTING_SORTS)[number];

export const ListingSearchQuery = PageQuery.extend({
  sort: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .enum(LISTING_SORTS, {
        errorMap: () => ({ message: 'Sort must be one of newest, price_asc, price_desc, size_desc.' }),
      })
      .default('newest'),
  ),
});

function parseText(label: string) {
  return z
    .string({ message: `${label} is required.` })
    .transform((s) => s.trim())
    .pipe(z.string().min(1, { message: `${label} is required.` }));
}

function parseCoordinate(label: string, min: number, max: number) {
  const requiredMessage = `${label} is required.`;
  const numberMessage = `${label} must be a number.`;
  const rangeMessage = `${label} is outside the valid range.`;

  return z.preprocess(
    (val) => {
      if (val === undefined || val === null) return undefined;
      if (typeof val === 'number') return val;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed === '') return undefined;
        const parsed = parseFloat(trimmed);
        return Number.isNaN(parsed) ? trimmed : parsed;
      }
      return val;
    },
    z
      .number({ required_error: requiredMessage, invalid_type_error: numberMessage })
      .refine((n) => Number.isFinite(n), { message: numberMessage })
      .refine((n) => n >= min && n <= max, { message: rangeMessage }),
  );
}

function parseCost(label: string, required: boolean) {
  const requiredMessage = `${label} is required.`;
  const numberMessage = `${label} must be a number.`;
  const positiveMessage = `${label} must be greater than 0.`;
  const maxMessage = `${label} must be at most 1000000.`;

  const schema = z.preprocess(
    (val) => {
      if (val === undefined || val === null) return required ? undefined : 0;
      if (typeof val === 'number') return val;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed === '') return required ? undefined : 0;
        const parsed = parseFloat(trimmed);
        return Number.isNaN(parsed) ? trimmed : parsed;
      }
      return val;
    },
    z
      .number({ required_error: requiredMessage, invalid_type_error: numberMessage })
      .refine((n) => Number.isFinite(n), { message: numberMessage })
      .refine((n) => (required ? n > 0 : n >= 0), { message: positiveMessage })
      .refine((n) => n <= 1_000_000, { message: maxMessage })
      .transform(roundToCents),
  );

  return schema;
}

function parsePositiveNumber(label: string, max?: number) {
  const requiredMessage = `${label} is required.`;
  const numberMessage = `${label} must be a number.`;
  const positiveMessage = `${label} must be greater than 0.`;
  const maxMessage = `${label} must be at most ${max}.`;

  return z.preprocess(
    (val) => {
      if (val === undefined || val === null) return undefined;
      if (typeof val === 'number') return val;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed === '') return undefined;
        const parsed = parseFloat(trimmed);
        return Number.isNaN(parsed) ? trimmed : parsed;
      }
      return val;
    },
    z
      .number({ required_error: requiredMessage, invalid_type_error: numberMessage })
      .refine((n) => Number.isFinite(n), { message: numberMessage })
      .refine((n) => n > 0, { message: positiveMessage })
      .refine((n) => max === undefined || n <= max, { message: maxMessage })
      .transform(roundToCents),
  );
}

function parseInteger(label: string) {
  const requiredMessage = `${label} is required.`;
  const numberMessage = `${label} must be a number.`;
  const intMessage = `${label} must be a non-negative integer.`;

  return z.preprocess(
    (val) => {
      if (val === undefined || val === null) return undefined;
      if (typeof val === 'number') return val;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed === '') return undefined;
        const parsed = parseFloat(trimmed);
        return Number.isNaN(parsed) ? trimmed : parsed;
      }
      return val;
    },
    z
      .number({ required_error: requiredMessage, invalid_type_error: numberMessage })
      .refine((n) => Number.isFinite(n), { message: numberMessage })
      .refine((n) => n >= 0 && Number.isInteger(n) && n <= 2_147_483_647, { message: intMessage }),
  );
}

function parseOptionalText() {
  return z.preprocess(
    (val) => {
      if (val === undefined || val === null) return null;
      return val;
    },
    z.union([
      z.null(),
      z
        .string({ message: 'Description must be text.' })
        .transform((s) => {
          const trimmed = s.trim();
          return trimmed === '' ? null : trimmed;
        }),
    ]),
  );
}

function parseStringArray(label: string) {
  return z.preprocess(
    (val) => {
      if (val === undefined || val === null) return [];
      return val;
    },
    z
      .array(
        z
          .string({ message: `${label} item is required.` })
          .transform((s) => s.trim())
          .pipe(z.string().min(1, { message: `${label} item is required.` })),
        { message: `${label} must be an array.` },
      )
      .default([]),
  );
}

const locationSchema = z.object({
  address: parseText('Address'),
  city: parseText('City'),
  postal_code: parseText('Postal code'),
  country: parseText('Country'),
  latitude: parseCoordinate('Latitude', -90, 90),
  longitude: parseCoordinate('Longitude', -180, 180),
});

const housingBodySchema = z.object({
  name: parseText('Name'),
  location: z.preprocess(
    (val) => {
      if (val === undefined || val === null) return undefined;
      return val;
    },
    locationSchema.refine(() => true, { message: 'Location is required.' }),
  ).refine((val) => val !== undefined, { message: 'Location is required.' }),
  rent: parseCost('Rent', true),
  utilities: parseCost('Utilities', false),
  internet: parseCost('Internet', false),
  bedrooms: parseInteger('Bedrooms'),
  bathrooms: parseInteger('Bathrooms'),
  size_m2: parsePositiveNumber('Size', 100_000),
  description: parseOptionalText(),
  housing_type: z.preprocess(
    (val) => {
      if (val === undefined || val === null) return undefined;
      if (typeof val === 'string') return val.trim();
      return val;
    },
    z
      .string({ message: 'Housing type is required.' })
      .min(1, { message: 'Housing type is required.' })
      .refine((s): s is (typeof HOUSING_TYPES)[number] => (HOUSING_TYPES as readonly string[]).includes(s), {
        message: 'Housing type must be one of: studio, private_apartment, shared_apartment, family_apartment.',
      }),
  ),
  images: parseStringArray('Images'),
  amenities: parseStringArray('Amenities'),
});

export const CreateHousingInput = housingBodySchema;

export const ListingInput = housingBodySchema.omit({ images: true, amenities: true }).extend({
  deposit: z
    .number({ message: 'Deposit must be a number.' })
    .min(0, { message: 'Deposit must be at least 0.' })
    .max(1_000_000, { message: 'Deposit must be at most 1000000.' })
    .transform(roundToCents)
    .nullable()
    .optional(),
  available_from: z
    .string({ message: 'Available from must be a date (YYYY-MM-DD).' })
    .date('Available from must be a date (YYYY-MM-DD).')
    .nullable()
    .optional(),
});

export const ListingPatch = ListingInput.partial().refine((v) => Object.keys(v).length > 0, {
  message: 'Provide at least one field to update.',
});
export type ListingPatchFields = z.infer<typeof ListingPatch>;

export const UpdateHousingInput = housingBodySchema.extend({
  id: z.preprocess(
    (val) => {
      if (val === undefined || val === null) return undefined;
      if (typeof val === 'string') return val.trim();
      return val;
    },
    z
      .string({ message: 'Housing ID is required.' })
      .min(1, { message: 'Housing ID is required.' })
      .uuid({ message: 'Housing ID must be a valid UUID.' }),
  ),
});

export function toDraft(data: z.infer<typeof CreateHousingInput>, id?: string): HousingDraft {
  const images: HousingImageDraft[] = data.images.map((url, index) => ({
    image_url: url,
    display_order: index,
  }));

  // The join table has a composite primary key, so a repeated amenity in the
  // payload would otherwise violate it and fail the whole request.
  const amenities: AmenityDraft[] = [];
  const seenAmenities = new Set<string>();
  for (const name of data.amenities) {
    if (!seenAmenities.has(name)) {
      seenAmenities.add(name);
      amenities.push({ name });
    }
  }

  return {
    ...(id !== undefined ? { id } : {}),
    name: data.name,
    location: data.location,
    rent: data.rent,
    utilities: data.utilities,
    internet: data.internet,
    bedrooms: data.bedrooms,
    bathrooms: data.bathrooms,
    size_m2: data.size_m2,
    description: data.description,
    housing_type: data.housing_type,
    images,
    amenities,
  };
}

export type CreateHousingInputType = z.infer<typeof CreateHousingInput>;
export type UpdateHousingInputType = z.infer<typeof UpdateHousingInput>;
