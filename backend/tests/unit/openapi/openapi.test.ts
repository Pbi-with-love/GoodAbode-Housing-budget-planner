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

describe('openApiDocument /api/housing-option', () => {
  const path = openApiDocument.paths['/api/housing-option'] as Record<string, any>;

  it('has no user_id parameter', () => {
    for (const m of ['get', 'post', 'put']) {
      expect((path[m].parameters ?? []).some((p: { name: string }) => p.name === 'user_id')).toBe(false);
    }
  });

  it('GET allows optional bearer auth and documents 401', () => {
    expect(path.get.security).toEqual([{ bearer_auth: [] }, {}]);
    expect(path.get.responses['401']).toBeDefined();
  });
});

describe('openApiDocument /api/account/avatar', () => {
  const put = (openApiDocument.paths['/api/account/avatar'] as Record<string, any>)?.put;

  it('documents a multipart binary file and the error responses', () => {
    expect(put.requestBody.content['multipart/form-data'].schema.properties.file).toMatchObject({ type: 'string', format: 'binary' });
    expect(Object.keys(put.responses)).toEqual(['200', '400', '401', '404', '413', '415']);
  });
});

describe('openApiDocument location writes', () => {
  it('are admin-only and document 401/403', () => {
    const ops = [
      (openApiDocument.paths['/api/locations'] as any).post,
      (openApiDocument.paths['/api/locations/{id}'] as any).put,
      (openApiDocument.paths['/api/locations/{id}'] as any).delete,
    ];
    for (const op of ops) {
      expect(op.security).toEqual([{ bearer_auth: [] }]);
      expect(op.responses['401']).toBeDefined();
      expect(op.responses['403']).toBeDefined();
    }
  });
});

describe('openApiDocument housing writes', () => {
  it('require bearer auth and document 401/403', () => {
    const path = openApiDocument.paths['/api/housing-option'] as Record<string, any>;
    for (const m of ['post', 'put', 'delete']) {
      expect(path[m].security).toEqual([{ bearer_auth: [] }]);
      expect(path[m].responses['401']).toBeDefined();
      expect(path[m].responses['403']).toBeDefined();
    }
  });
});
