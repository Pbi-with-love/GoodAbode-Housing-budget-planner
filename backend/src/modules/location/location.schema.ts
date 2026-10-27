import { z } from 'zod';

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

export const CreateLocationInput = z.object({
  address: parseText('Address'),
  city: parseText('City'),
  postal_code: parseText('Postal code'),
  country: parseText('Country'),
  latitude: parseCoordinate('Latitude', -90, 90),
  longitude: parseCoordinate('Longitude', -180, 180),
});

export const UpdateLocationInput = CreateLocationInput;

export type CreateLocationInputType = z.infer<typeof CreateLocationInput>;
export type UpdateLocationInputType = z.infer<typeof UpdateLocationInput>;
