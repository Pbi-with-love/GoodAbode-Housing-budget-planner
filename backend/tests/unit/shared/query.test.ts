import { AppError } from '../../../src/shared/errors.js';
import { optionalTextQuery, optionalUuidQuery, requiredUuid } from '../../../src/shared/query.js';

const ID = '44444444-4444-4444-4444-444444444444';

describe('optionalUuidQuery()', () => {
  it('returns the id for a valid UUID', () => {
    expect(optionalUuidQuery(ID, 'Housing ID')).toBe(ID);
  });

  it('treats missing, null and blank values as absent', () => {
    expect(optionalUuidQuery(undefined, 'Housing ID')).toBeUndefined();
    expect(optionalUuidQuery(null, 'Housing ID')).toBeUndefined();
    expect(optionalUuidQuery('', 'Housing ID')).toBeUndefined();
  });

  it('rejects a malformed UUID as a 400', () => {
    try {
      optionalUuidQuery('not-a-uuid', 'Housing ID');
      throw new Error('Expected a validation error.');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).statusCode).toBe(400);
      expect((error as AppError).message).toBe('Housing ID must be a valid UUID.');
    }
  });
});

describe('optionalTextQuery()', () => {
  it('trims a value and treats blank values as absent', () => {
    expect(optionalTextQuery('  tamk-main  ', 'Destination')).toBe('tamk-main');
    expect(optionalTextQuery('   ', 'Destination')).toBeUndefined();
    expect(optionalTextQuery(undefined, 'Destination')).toBeUndefined();
  });

  it('rejects non-string values', () => {
    try {
      optionalTextQuery(['tamk-main'], 'Destination');
      throw new Error('Expected a validation error.');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).message).toBe('Destination must be a string.');
    }
  });
});

describe('requiredUuid()', () => {
  it('requires a value', () => {
    try {
      requiredUuid(undefined, 'Location ID');
      throw new Error('Expected a validation error.');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).message).toBe('Location ID is required.');
    }
  });

  it('rejects a malformed UUID', () => {
    try {
      requiredUuid('bad', 'Location ID');
      throw new Error('Expected a validation error.');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).message).toBe('Location ID must be a valid UUID.');
    }
  });

  it('returns a valid UUID', () => {
    expect(requiredUuid(ID, 'Location ID')).toBe(ID);
  });
});
