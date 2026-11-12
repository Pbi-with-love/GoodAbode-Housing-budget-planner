import request from 'supertest';

// The destination and coordinate-distance routes do not touch the database, so
// a syntactically valid but unreachable URL is enough to build the app.
process.env.DATABASE_URL ??= 'postgres://backend:backend@127.0.0.1:1/backend';

const { app } = await import('../../src/app.js');

describe('destination routes', () => {
  it('serves the campus catalogue', async () => {
    const response = await request(app).get('/api/destinations');

    expect(response.status).toBe(200);
    expect(response.body.destinations).toHaveLength(4);
    expect(response.body.destinations[0]).toMatchObject({
      id: 'tuni-city-centre',
      institution: 'Tampere University',
    });
  });

  it('computes the distance to one destination', async () => {
    const response = await request(app)
      .get('/api/distance')
      .query({
        latitude: '61.4934627',
        longitude: '23.77895',
        destination: 'tamk-main',
      });

    expect(response.status).toBe(200);
    expect(response.body.origin).toEqual({
      latitude: 61.4934627,
      longitude: 23.77895,
    });
    expect(response.body.distances).toHaveLength(1);
    expect(response.body.distances[0]).toMatchObject({
      distance_km: 1.96,
      walking_minutes: 25,
      cycling_minutes: 8,
      transit_minutes: 11,
    });
    expect(response.body.distances[0].destination.id).toBe('tamk-main');
  });

  it('returns every destination nearest first', async () => {
    const response = await request(app)
      .get('/api/distance')
      .query({ latitude: '61.4934627', longitude: '23.77895' });

    expect(response.status).toBe(200);
    const distances = response.body.distances as { distance_km: number }[];
    expect(distances).toHaveLength(4);
    expect(distances.map((item) => item.distance_km)).toEqual(
      distances.map((item) => item.distance_km).sort((a, b) => a - b),
    );
  });

  it('returns JSON errors for invalid queries', async () => {
    const missingOrigin = await request(app).get('/api/distance');
    expect(missingOrigin.status).toBe(400);
    expect(missingOrigin.body).toEqual({
      error: 'Provide housing_id or both latitude and longitude.',
      code: 'bad_request',
    });

    const unknownDestination = await request(app)
      .get('/api/distance')
      .query({ latitude: '61.5', longitude: '23.8', destination: 'mars' });
    expect(unknownDestination.status).toBe(404);
    expect(unknownDestination.body).toEqual({
      error: 'Destination was not found.',
      code: 'not_found',
    });
  });

  it('rejects an unknown housing destination before querying the database', async () => {
    const response = await request(app)
      .get('/api/housing-option')
      .query({ destination: 'mars' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: 'Destination was not found.',
      code: 'not_found',
    });
  });

  it('rejects malformed housing ids before querying the database', async () => {
    const response = await request(app)
      .get('/api/housing-option')
      .query({ id: 'not-a-uuid' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'Housing ID must be a valid UUID.',
      code: 'bad_request',
    });
  });

  it('returns a coded 400 for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Invalid JSON', code: 'invalid_json' });
  });

  it('returns a coded 404 for unknown routes', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Not found', code: 'not_found' });
  });
});
