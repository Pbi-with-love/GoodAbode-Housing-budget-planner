import { z } from 'zod';
import { roundToCents } from '../../shared/utils.js';
import { PageQuery } from '../../shared/pagination.js';
import type { HousingDraft, AmenityDraft } from './housing.model.js';
import { MAX_IMAGES_PER_LISTING } from './housing.model.js';

export const HOUSING_TYPES = ['studio', 'private_apartment', 'shared_apartment', 'family_apartment'] as const;

export const LISTING_SORTS = ['newest', 'price_asc', 'price_desc', 'size_desc', 'commute'] as const;
export type ListingSort = (typeof LISTING_SORTS)[number];

const BAD = Symbol('bad');

// Query values arrive as strings (or arrays for repeated keys). parse returns BAD to reject; blank = absent.
function filterParam<T>(message: string, parse: (v: string) => T | typeof BAD | undefined) {
  return z
    .unknown()
    .transform((v, ctx): T | undefined => {
      if (v === undefined || v === '') return undefined;
      const out = typeof v === 'string' ? parse(v) : BAD;
      if (out === BAD) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message });
        return z.NEVER;
      }
      return out;
    });
}

function numberParam(message: string, min: number, max: number, int = false) {
  return filterParam<number>(message, (v) => {
    const n = v.trim() === '' ? NaN : Number(v);
    return Number.isFinite(n) && n >= min && n <= max && (!int || Number.isInteger(n)) ? n : BAD;
  });
}

type HousingType = (typeof HOUSING_TYPES)[number];

export const ListingSearchQuery = PageQuery.extend({
  sort: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .enum(LISTING_SORTS, {
        errorMap: () => ({ message: 'Sort must be one of newest, price_asc, price_desc, size_desc, commute.' }),
      })
      .default('newest'),
  ),
  destination: filterParam<string>('Destination must be text of at most 100 characters.', (v) => {
    const t = v.trim();
    return t === '' ? undefined : t.length > 100 ? BAD : t;
  }),
  max_commute_min: numberParam('Max commute must be a whole number from 1 to 300.', 1, 300, true),
  within_budget: filterParam<boolean>('Within budget must be true or false.', (v) =>
    v === 'true' ? true : v === 'false' ? false : BAD,
  ),
  city: filterParam<string>('City must be text of at most 100 characters.', (v) => {
    const t = v.trim();
    return t === '' ? undefined : t.length > 100 ? BAD : t;
  }),
  housing_type: filterParam<HousingType[]>(
    'Housing type must be a comma-separated list of: studio, private_apartment, shared_apartment, family_apartment.',
    (v) => {
      const items = [...new Set(v.split(',').map((t) => t.trim()).filter(Boolean))];
      if (items.length === 0) return undefined;
      return items.every((t): t is HousingType => (HOUSING_TYPES as readonly string[]).includes(t))
        ? (items as HousingType[])
        : BAD;
    },
  ),
  amenities: filterParam<string[]>('Amenities must be a comma-separated list of amenity keys (a-z, 0-9, _).', (v) => {
    const items = [...new Set(v.split(',').map((t) => t.trim()).filter(Boolean))];
    if (items.length === 0) return undefined;
    return items.every((t) => /^[a-z0-9_]{1,50}$/.test(t)) ? items : BAD;
  }),
  min_rent: numberParam('Min rent must be a number from 0 to 1000000.', 0, 1_000_000),
  max_rent: numberParam('Max rent must be a number from 0 to 1000000.', 0, 1_000_000),
  max_total: numberParam('Max total must be a number from 0 to 1000000.', 0, 1_000_000),
  bedrooms_min: numberParam('Minimum bedrooms must be a whole number from 0 to 100.', 0, 100, true),
  min_size_m2: numberParam('Min size must be a number from 0 to 100000.', 0, 100_000),
  available_by: filterParam<string>('Available by must be a date (YYYY-MM-DD).', (v) =>
    z.string().date().safeParse(v).success ? v : BAD,
  ),
  bbox: filterParam<{ minLng: number; minLat: number; maxLng: number; maxLat: number }>(
    'Bbox must be minLng,minLat,maxLng,maxLat with longitudes from -180 to 180, latitudes from -90 to 90 and min <= max.',
    (v) => {
      const parts = v.split(',');
      const nums = parts.map((p) => (p.trim() === '' ? NaN : Number(p)));
      if (nums.length !== 4 || !nums.every(Number.isFinite)) return BAD;
      const [minLng, minLat, maxLng, maxLat] = nums as [number, number, number, number];
      const ok =
        Math.abs(minLng) <= 180 && Math.abs(maxLng) <= 180 && Math.abs(minLat) <= 90 && Math.abs(maxLat) <= 90 &&
        minLng <= maxLng && minLat <= maxLat;
      return ok ? { minLng, minLat, maxLng, maxLat } : BAD;
    },
  ),
}).superRefine((q, ctx) => {
  if (q.destination === undefined && q.max_commute_min !== undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Max commute needs a destination.' });
  }
  if (q.destination === undefined && q.sort === 'commute') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Sort by commute needs a destination.' });
  }
  if (q.min_rent !== undefined && q.max_rent !== undefined && q.min_rent > q.max_rent) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Min rent must not be greater than max rent.' });
  }
});
export type ListingSearch = z.infer<typeof ListingSearchQuery>;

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
  amenities: parseStringArray('Amenities'),
});

export const CreateHousingInput = housingBodySchema;

const AMENITY_IDS_MSG = { message: 'Amenity IDs must be a list of at most 100 UUIDs.' };

export const ListingInput = housingBodySchema.omit({ amenities: true }).extend({
  amenity_ids: z
    .array(z.string(AMENITY_IDS_MSG).uuid(AMENITY_IDS_MSG), AMENITY_IDS_MSG)
    .max(100, AMENITY_IDS_MSG)
    .transform((ids) => [...new Set(ids.map((s) => s.toLowerCase()))])
    .optional(),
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
    amenities,
  };
}

export type CreateHousingInputType = z.infer<typeof CreateHousingInput>;
export type UpdateHousingInputType = z.infer<typeof UpdateHousingInput>;

const IMAGE_IDS_MSG = { message: `Image IDs must be a list of at most ${MAX_IMAGES_PER_LISTING} UUIDs.` };

export const ImageOrderInput = z.object({
  image_ids: z
    .array(z.string(IMAGE_IDS_MSG).uuid(IMAGE_IDS_MSG), IMAGE_IDS_MSG)
    .max(MAX_IMAGES_PER_LISTING, IMAGE_IDS_MSG)
    .transform((ids) => ids.map((s) => s.toLowerCase())),
}, IMAGE_IDS_MSG);
