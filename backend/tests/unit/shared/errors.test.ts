import { AppError } from '../../../src/shared/errors.js';

describe('AppError', () => {
  it.each([
    ['badRequest', 400, 'bad_request'],
    ['unauthorized', 401, 'unauthorized'],
    ['forbidden', 403, 'forbidden'],
    ['notFound', 404, 'not_found'],
    ['conflict', 409, 'conflict'],
    ['payloadTooLarge', 413, 'payload_too_large'],
    ['unsupportedMediaType', 415, 'unsupported_media_type'],
    ['internal', 500, 'internal_error'],
  ] as const)('%s defaults to status %i and code %s', (name, status, code) => {
    const e = AppError[name]('m');

    expect(e).toBeInstanceOf(AppError);
    expect(e.statusCode).toBe(status);
    expect(e.code).toBe(code);
    expect(e.toJSON()).toEqual({ error: 'm', code });
  });

  it('lets an explicit code win over the default', () => {
    const e = AppError.notFound('Listing not found', 'listing_not_found');

    expect(e.statusCode).toBe(404);
    expect(e.toJSON()).toEqual({ error: 'Listing not found', code: 'listing_not_found' });
  });

  it('lets an explicit code win on 413/415', () => {
    const e = AppError.unsupportedMediaType('m', 'unsupported_image_type');

    expect(e.statusCode).toBe(415);
    expect(e.toJSON()).toEqual({ error: 'm', code: 'unsupported_image_type' });
  });
});
