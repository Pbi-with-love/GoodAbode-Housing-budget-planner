import { openApiDocument } from '../../../src/openapi.js';

describe('openApiDocument HousingSummary', () => {
  it('exposes budget_status next to the lifecycle status', () => {
    const schema = openApiDocument.components?.schemas?.HousingSummary as {
      properties: Record<string, { enum?: string[] }>;
    };
    expect(schema.properties.budget_status?.enum).toEqual(['no_budget', 'within', 'over']);
    expect(schema.properties.status?.enum).toEqual(['draft', 'published', 'rented', 'archived']);
  });

  it('documents PublicUser and the listing lifecycle fields', () => {
    const schemas = openApiDocument.components?.schemas as Record<string, any>;
    expect(Object.keys(schemas.PublicUser.properties).sort()).toEqual(['avatar_url', 'id', 'listing_count', 'name']);
    const s = schemas.HousingSummary;
    expect(s.properties.status.enum).toEqual(['draft', 'published', 'rented', 'archived']);
    expect(s.properties.budget_status.enum).toEqual(['no_budget', 'within', 'over']);
    expect(JSON.stringify(s.properties.owner)).toContain('#/components/schemas/PublicUser');
    expect(JSON.stringify(s.properties.owner)).toContain('"nullable":true');
    for (const k of ['deposit', 'available_from', 'published_at']) expect(s.properties[k].nullable).toBe(true);
    expect(s.required).toEqual(
      expect.arrayContaining(['owner', 'status', 'deposit', 'available_from', 'published_at', 'created_at', 'updated_at']),
    );
  });
});
