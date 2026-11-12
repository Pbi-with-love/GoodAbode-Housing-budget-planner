import { openApiDocument } from '../../../src/openapi.js';

const paths = openApiDocument.paths as Record<string, any>;
const schemas = (openApiDocument.components as any).schemas;

it('registers ListingImage and uses it in HousingSummary', () => {
  expect(Object.keys(schemas.ListingImage.properties)).toEqual(['id', 'urls', 'width', 'height', 'display_order']);
  expect(JSON.stringify(schemas.HousingSummary.properties.images)).toContain('#/components/schemas/ListingImage');
});

it('HousingInput has no images', () => {
  expect(Object.keys(schemas.HousingInput.properties)).not.toContain('images');
});

it.each([
  ['post', '/api/listings/{id}/images', ['201', '400', '401', '403', '404', '409', '413', '415']],
  ['delete', '/api/listings/{id}/images/{imageId}', ['204', '400', '401', '403', '404']],
  ['put', '/api/listings/{id}/images/order', ['200', '400', '401', '403', '404']],
])('%s %s', (method, path, codes) => {
  const op = paths[path][method];
  expect(op.security).toEqual([{ bearer_auth: [] }]);
  expect(Object.keys(op.responses).sort()).toEqual([...codes].sort());
});

it('upload takes multipart file; reorder takes image_ids', () => {
  expect(paths['/api/listings/{id}/images'].post.requestBody.content['multipart/form-data']).toBeDefined();
  expect(JSON.stringify(paths['/api/listings/{id}/images/order'].put.requestBody)).toContain('image_ids');
});
