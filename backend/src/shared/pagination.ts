import { z } from 'zod';

// Blank query values count as absent so the default applies.
function intParam(message: string, max: number, fallback: number) {
  return z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : Number(v)),
    z.number({ invalid_type_error: message }).int(message).min(1, message).max(max, message).default(fallback),
  );
}

export const PageQuery = z.object({
  page: intParam('Page must be a whole number from 1 to 10000.', 10_000, 1),
  page_size: intParam('Page size must be a whole number from 1 to 100.', 100, 20),
});

export type PageParams = { page: number; page_size: number };
export type Page<T> = PageParams & { items: T[]; total: number };

export function offsetOf({ page, page_size }: PageParams): number {
  return (page - 1) * page_size;
}
