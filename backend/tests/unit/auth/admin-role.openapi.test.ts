import { openApiDocument } from '../../../src/openapi.js';

describe('PATCH /api/admin/users/{id}/role openapi', () => {
  const op = openApiDocument.paths?.['/api/admin/users/{id}/role']?.patch;

  it('is documented under the Admin tag with all responses', () => {
    expect(op).toBeDefined();
    expect(op!.tags).toEqual(['Admin']);
    expect(Object.keys(op!.responses)).toEqual(expect.arrayContaining(['200', '400', '401', '403', '404']));
  });
});
