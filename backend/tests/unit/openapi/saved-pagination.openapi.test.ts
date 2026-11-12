import { openApiDocument } from '../../../src/openapi.js';

const paths = openApiDocument.paths as Record<string, any>;

describe.each(['/api/favorites', '/api/collections/{id}/items'])('GET %s', (path) => {
  const op = paths[path].get;

  it('takes page and page_size query params', () => {
    const queryNames = op.parameters.filter((p: any) => p.in === 'query').map((p: any) => p.name);
    expect(queryNames).toEqual(expect.arrayContaining(['page', 'page_size']));
  });

  it('returns a ListingPage and documents 400', () => {
    expect(op.responses[200].content['application/json'].schema.$ref).toBe('#/components/schemas/ListingPage');
    expect(op.responses[400]).toBeDefined();
  });
});

describe.each(['/api/favorites', '/api/collections/{id}/items'])('POST %s', (path) => {
  it('documents 404', () => {
    expect(paths[path].post.responses[404]).toBeDefined();
  });
});

it('keeps GET /api/listings', () => {
  expect(paths['/api/listings'].get).toBeDefined();
});
