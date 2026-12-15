import { UNGROUNDED, groundToolArgs } from '../../../src/modules/assistant/chat/filter-grounding.js';

const REAL_ARGS = {
  max_rent: 600, max_total: 600, near: ['transport', 'grocery', 'hospital', 'kindergarten'],
  destination: 'tuni-city-centre', bedrooms_min: 1, available_by: '2026-05-22',
  housing_type: ['studio', 'private_apartment', 'shared_apartment'],
};

describe('groundToolArgs', () => {
  it('regression: keeps only the prices of the real failing turn', () => {
    const g = groundToolArgs('filter_listings', REAL_ARGS, ['list all house < 600e?']);
    expect(g.args).toEqual({ max_rent: 600, max_total: 600 });
    expect(g.dropped).toHaveLength(10);
    expect(g.dropped.every((d) => d.reason === UNGROUNDED)).toBe(true);
    expect(g.dropped.map((d) => d.field).sort()).toEqual(
      ['available_by', 'bedrooms_min', 'destination', ...Array(4).fill('near'), ...Array(3).fill('housing_type')].sort(),
    );
    expect(g.dropped.filter((d) => d.field === 'near').map((d) => d.value)).toEqual(['transport', 'grocery', 'hospital', 'kindergarten']);
  });

  it('drops max_commute_min the user never gave', () => {
    const g = groundToolArgs('filter_listings', { destination: 'tuni-hervanta', max_commute_min: 1 }, ['homes in Hervanta']);
    expect(g.args).toEqual({ destination: 'tuni-hervanta' });
    expect(g.dropped).toHaveLength(1);
  });

  it('keeps grounded args untouched', () => {
    const args = { housing_type: ['studio'], destination: 'tuni-hervanta', max_rent: 500, amenities: ['sauna'], max_commute_min: 20 };
    const g = groundToolArgs('filter_listings', args, ['studio in Hervanta, rent under 500, sauna, max 20 min commute']);
    expect(g.args).toBe(args);
    expect(g.dropped).toEqual([]);
  });

  it.each([
    [{ housing_type: ['private_apartment'] }, 'Private apartment > 1000 eur?'],
    [{ housing_type: ['shared_apartment'] }, 'a shared-flat'],
    [{ near: ['transport'] }, 'near a Tram stop'],
    [{ near: ['grocery'] }, 'close to shops'],
    [{ destination: 'tamk-mediapolis' }, 'Mediapolis'],
  ])('tolerant enum matching %j', (args, text) => {
    const g = groundToolArgs('filter_listings', args, [text]);
    expect(g.args).toBe(args);
    expect(g.dropped).toEqual([]);
  });

  it('unknown words mean no filter', () => {
    const g = groundToolArgs('filter_listings', { housing_type: ['studio'] }, ['studo']);
    expect(g.args).toEqual({});
    expect(g.dropped).toHaveLength(1);
  });

  it('dates need the month or the date', () => {
    for (const text of ['from September', 'syyskuussa']) {
      const args = { available_by: '2027-09-01' };
      expect(groundToolArgs('filter_listings', args, [text]).args).toBe(args);
    }
    const g = groundToolArgs('filter_listings', { available_by: '2026-05-22' }, ['list all house']);
    expect(g.args).toEqual({});
    expect(g.dropped).toHaveLength(1);
  });

  it('earlier user messages count, assistant messages do not', () => {
    const args = { max_rent: 600 };
    expect(groundToolArgs('filter_listings', args, ['under 600', 'and in Hervanta']).args).toBe(args);
    const g = groundToolArgs('filter_listings', { max_rent: 700 }, ['cheaper']);
    expect(g.args).toEqual({});
    expect(g.dropped).toHaveLength(1);
  });

  it('grounds search filters, leaves the query', () => {
    const g = groundToolArgs('search', { query: 'cheap studio', filters: { max_rent: 400, housing_type: ['studio'] } }, ['cheap studio']);
    expect(g.args).toEqual({ query: 'cheap studio', filters: { housing_type: ['studio'] } });
    expect(g.dropped).toHaveLength(1);
  });

  it('other tools pass through', () => {
    const args = { listing_ids: ['x'] };
    const g = groundToolArgs('get_listings', args, ['hi']);
    expect(g.args).toBe(args);
    expect(g.dropped).toEqual([]);
  });
});
