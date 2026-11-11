import { openApiDocument } from '../../../src/openapi.js';

describe('openApiDocument HousingSummary', () => {
  it('exposes budget_status and no status', () => {
    const schema = openApiDocument.components?.schemas?.HousingSummary as {
      properties: Record<string, { enum?: string[] }>;
    };
    expect(schema.properties.budget_status?.enum).toEqual(['no_budget', 'within', 'over']);
    expect('status' in schema.properties).toBe(false);
  });
});
