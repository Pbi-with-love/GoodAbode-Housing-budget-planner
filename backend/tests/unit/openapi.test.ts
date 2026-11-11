import { openApiDocument } from '../../src/openapi.js';

describe('OpenAPI Error schema', () => {
  it('documents a required string code next to error', () => {
    const schema = openApiDocument.components!.schemas!.Error as {
      properties: Record<string, { type: string }>;
      required: string[];
    };

    expect(schema.properties.error).toEqual({ type: 'string' });
    expect(schema.properties.code).toEqual({ type: 'string' });
    expect(schema.required).toEqual(expect.arrayContaining(['error', 'code']));
  });
});
