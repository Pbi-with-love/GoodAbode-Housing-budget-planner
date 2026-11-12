import { openApiDocument } from '../../../src/openapi.js';

const paths = openApiDocument.paths as Record<string, any>;

it.each(['publish', 'mark-rented', 'archive'])('documents POST /api/listings/{id}/%s', (a) => {
  const op = paths[`/api/listings/{id}/${a}`].post;
  expect(op.security).toEqual([{ bearer_auth: [] }]);
  expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(['200', '400', '401', '403', '404', '409']));
  expect(JSON.stringify(op.responses['200'])).toContain('#/components/schemas/HousingSummary');
});

it('publish documents listing_has_no_images', () => {
  expect(JSON.stringify(paths['/api/listings/{id}/publish'].post.responses['409'])).toContain('listing_has_no_images');
});
