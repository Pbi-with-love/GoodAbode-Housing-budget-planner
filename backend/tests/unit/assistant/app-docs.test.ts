import { buildAppDocs } from '../../../src/modules/assistant/embedding/app-docs.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';
import { BUDGET_WEIGHT, PROXIMITY_WEIGHT } from '../../../src/modules/housing/housing.recommendation.js';

const amenities = [
  { id: '1', key: 'sauna', name: 'Sauna', category: 'building', icon: null },
  { id: '2', key: 'balcony', name: 'Balcony', category: 'outdoor', icon: null },
] as const;
const doc = (source: string) => buildAppDocs([...amenities]).find((c) => c.source === source)!;

describe('buildAppDocs', () => {
  it('describes every campus', () => {
    const text = doc('app:campuses').text;
    for (const d of new DestinationService().list()) expect(text).toContain(d.display_name);
    expect(text).toContain('estimate');
  });

  it('lists the amenity catalogue', () => {
    const text = doc('app:amenities').text;
    expect(text).toContain('Sauna');
    expect(text).toContain('Balcony');
  });

  it('explains the score with the real weights', () => {
    const text = doc('app:recommendation-score').text;
    expect(text).toContain(String(PROXIMITY_WEIGHT));
    expect(text).toContain(String(BUDGET_WEIGHT));
  });

  it('has stable keys', () => {
    const chunks = buildAppDocs([...amenities]);
    expect(chunks.map((c) => c.source)).toEqual([
      'app:campuses',
      'app:amenities',
      'app:nearby-places',
      'app:recommendation-score',
    ]);
    expect(chunks.every((c) => c.chunk_index === 0 && c.url === null)).toBe(true);
  });
});
