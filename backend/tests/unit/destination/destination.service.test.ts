import { DestinationService } from '../../../src/modules/destination/destination.service.js';

const CITY_CENTRE = { latitude: 61.4934627, longitude: 23.77895 };

describe('DestinationService', () => {
  const service = new DestinationService();

  it('lists a unique fixed catalogue with the frontend ids', () => {
    const destinations = service.list();

    expect(destinations).toHaveLength(4);
    const ids = destinations.map((destination) => destination.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('tamk-main');
    expect(ids).toContain('tuni-city-centre');
    expect(ids).toContain('tuni-hervanta');
    expect(ids).toContain('tamk-mediapolis');
  });

  it('looks up ids without case or surrounding whitespace', () => {
    expect(service.get('  TAMK-MAIN  ')?.id).toBe('tamk-main');
    expect(service.get('unknown-campus')).toBeUndefined();
  });

  it('returns all estimates nearest first', () => {
    const estimates = service.estimates(CITY_CENTRE);

    expect(estimates).toHaveLength(4);
    const distances = estimates.map((estimate) => estimate.distance_km);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });

  it('filters to one destination', () => {
    const destination = service.get('tamk-main')!;
    const estimates = service.estimates(CITY_CENTRE, destination);

    expect(estimates).toHaveLength(1);
    expect(estimates[0]!.destination.id).toBe('tamk-main');
  });

  it('returns copies so callers cannot mutate the catalogue', () => {
    const first = service.list()[0]!;
    first.campus = 'Changed';

    expect(service.get(first.id)?.campus).not.toBe('Changed');
  });
});
