import { openApiDocument } from '../../../src/openapi.js';

const paths = openApiDocument.paths as Record<string, any>;
const keys = (op: any) => Object.keys(op.responses);

it('documents GET /api/users/{id}', () => {
  const op = paths['/api/users/{id}'].get;
  expect(op.security).toBeUndefined();
  expect(keys(op)).toEqual(expect.arrayContaining(['200', '400', '404']));
  expect(JSON.stringify(op.responses['200'])).toContain('#/components/schemas/PublicUser');
});

it('documents GET /api/users/{id}/listings', () => {
  const op = paths['/api/users/{id}/listings'].get;
  expect(op.security).toEqual([{ bearer_auth: [] }, {}]);
  expect(keys(op)).toEqual(expect.arrayContaining(['200', '400', '401', '404']));
  expect(JSON.stringify(op.responses['200'])).toContain('#/components/schemas/ListingPage');
  expect(op.parameters.map((p: any) => p.name)).toEqual(expect.arrayContaining(['page', 'page_size']));
});

it('documents GET /api/me/listings', () => {
  const op = paths['/api/me/listings'].get;
  expect(op.security).toEqual([{ bearer_auth: [] }]);
  expect(keys(op)).toEqual(expect.arrayContaining(['200', '400', '401', '403']));
  expect(JSON.stringify(op.responses['200'])).toContain('#/components/schemas/ListingPage');
  expect(op.parameters.find((p: any) => p.name === 'status').schema.enum).toEqual(['draft', 'published', 'rented', 'archived']);
});
