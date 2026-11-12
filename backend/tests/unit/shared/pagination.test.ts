import { describe, expect, it } from 'vitest';
import { PageQuery, offsetOf } from '../../../src/shared/pagination.js';

const PAGE = 'Page must be a whole number from 1 to 10000.';
const SIZE = 'Page size must be a whole number from 1 to 100.';

describe('PageQuery', () => {
  it('defaults', () => expect(PageQuery.parse({})).toEqual({ page: 1, page_size: 20 }));
  it('coerces strings', () =>
    expect(PageQuery.parse({ page: '3', page_size: '50' })).toEqual({ page: 3, page_size: 50 }));
  it('blank is absent', () =>
    expect(PageQuery.parse({ page: '', page_size: '' })).toEqual({ page: 1, page_size: 20 }));
  it.each(['0', '1.5', 'abc', '10001', ['1', '2']])('page %o → message', (page) => {
    const r = PageQuery.safeParse({ page });
    expect(r.success).toBe(false);
    expect(r.error!.errors[0]!.message).toBe(PAGE);
  });
  it.each(['0', '101', '2.5'])('page_size %o → message', (page_size) => {
    expect(PageQuery.safeParse({ page_size }).error!.errors[0]!.message).toBe(SIZE);
  });
  it('offsetOf', () => expect(offsetOf({ page: 3, page_size: 20 })).toBe(40));
});
