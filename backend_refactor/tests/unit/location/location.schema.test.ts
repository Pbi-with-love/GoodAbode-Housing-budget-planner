import { CreateLocationInput } from '../../../src/modules/location/location.schema.js';

const validInput = {
  address: 'Street 1',
  city: 'Tampere',
  postal_code: '33100',
  country: 'Finland',
  latitude: 61.4978,
  longitude: 23.761,
};

describe('CreateLocationInput', () => {
  it('parses valid input successfully', () => {
    const result = CreateLocationInput.safeParse(validInput);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual(validInput);
    }
  });

  it('trims whitespace from text fields', () => {
    const result = CreateLocationInput.safeParse({
      ...validInput,
      address: '  Street 1  ',
      city: '  Tampere  ',
      postal_code: ' 33100 ',
      country: ' Finland ',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.address).toBe('Street 1');
      expect(result.data.city).toBe('Tampere');
      expect(result.data.postal_code).toBe('33100');
      expect(result.data.country).toBe('Finland');
    }
  });

  it('coerces string coordinates to numbers', () => {
    const result = CreateLocationInput.safeParse({
      ...validInput,
      latitude: '61.4978',
      longitude: '23.7610',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.latitude).toBe(61.4978);
      expect(result.data.longitude).toBe(23.761);
    }
  });

  it('rejects missing address', () => {
    const { address: _, ...rest } = validInput;
    const result = CreateLocationInput.safeParse(rest);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Address is required.');
    }
  });

  it('rejects empty city', () => {
    const result = CreateLocationInput.safeParse({ ...validInput, city: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('City is required.');
    }
  });

  it('rejects latitude 91', () => {
    const result = CreateLocationInput.safeParse({ ...validInput, latitude: 91 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Latitude is outside the valid range.');
    }
  });

  it('rejects latitude -91', () => {
    const result = CreateLocationInput.safeParse({ ...validInput, latitude: -91 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Latitude is outside the valid range.');
    }
  });

  it('rejects longitude 181', () => {
    const result = CreateLocationInput.safeParse({ ...validInput, longitude: 181 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Longitude is outside the valid range.');
    }
  });

  it('rejects longitude -181', () => {
    const result = CreateLocationInput.safeParse({ ...validInput, longitude: -181 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Longitude is outside the valid range.');
    }
  });

  it('accepts latitude 90 (boundary)', () => {
    const result = CreateLocationInput.safeParse({ ...validInput, latitude: 90 });
    expect(result.success).toBe(true);
  });

  it('accepts latitude -90 (boundary)', () => {
    const result = CreateLocationInput.safeParse({ ...validInput, latitude: -90 });
    expect(result.success).toBe(true);
  });

  it('accepts longitude 180 (boundary)', () => {
    const result = CreateLocationInput.safeParse({ ...validInput, longitude: 180 });
    expect(result.success).toBe(true);
  });

  it('accepts longitude -180 (boundary)', () => {
    const result = CreateLocationInput.safeParse({ ...validInput, longitude: -180 });
    expect(result.success).toBe(true);
  });
});
