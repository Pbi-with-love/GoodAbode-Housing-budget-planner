import { AppError } from '../../../src/shared/errors.js';
import { parseDistanceQuery } from '../../../src/modules/destination/destination.schema.js';

const HOUSING_ID = '33333333-3333-3333-3333-333333333333';

function messageFor(query: Record<string, unknown>): string {
  try {
    parseDistanceQuery(query);
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return (error as AppError).message;
  }
  throw new Error('Expected the query to be rejected.');
}

describe('parseDistanceQuery()', () => {
  it('accepts coordinate strings and numeric values', () => {
    expect(parseDistanceQuery({ latitude: '61.4978', longitude: 23.761 })).toEqual({
      latitude: 61.4978,
      longitude: 23.761,
    });
  });

  it('accepts a housing origin and trims the destination filter', () => {
    expect(
      parseDistanceQuery({
        housing_id: HOUSING_ID,
        destination: '  tamk-main  ',
      }),
    ).toEqual({
      housing_id: HOUSING_ID,
      destination: 'tamk-main',
    });
  });

  it('treats blank values as absent', () => {
    expect(
      parseDistanceQuery({ latitude: '61.5', longitude: '23.8', destination: '  ' }),
    ).toEqual({ latitude: 61.5, longitude: 23.8 });
  });

  it('rejects a request without an origin', () => {
    expect(messageFor({})).toBe('Provide housing_id or both latitude and longitude.');
  });

  it('rejects mixed origins', () => {
    expect(
      messageFor({ latitude: '61.5', longitude: '23.8', housing_id: HOUSING_ID }),
    ).toBe('Provide either housing_id or latitude and longitude, not both.');
  });

  it('rejects half a coordinate pair', () => {
    expect(messageFor({ latitude: '61.5' })).toBe(
      'Longitude is required when latitude is provided.',
    );
    expect(messageFor({ longitude: '23.8' })).toBe(
      'Latitude is required when longitude is provided.',
    );
  });

  it('rejects invalid coordinates and out-of-range values', () => {
    expect(messageFor({ latitude: 'north', longitude: '23.8' })).toBe(
      'Latitude must be a number.',
    );
    expect(messageFor({ latitude: '91', longitude: '23.8' })).toBe(
      'Latitude is outside the valid range.',
    );
    expect(messageFor({ latitude: '61.5', longitude: '181' })).toBe(
      'Longitude is outside the valid range.',
    );
    expect(messageFor({ latitude: 'NaN', longitude: '23.8' })).toBe(
      'Latitude must be a number.',
    );
  });

  it('rejects a malformed housing id', () => {
    expect(messageFor({ housing_id: 'not-a-uuid' })).toBe(
      'Housing ID must be a valid UUID.',
    );
  });
});
