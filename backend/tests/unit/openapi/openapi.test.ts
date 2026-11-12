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

  it('marks every v1 operation deprecated and names the v2 successor', () => {
    for (const m of ['get', 'post', 'put', 'delete']) {
      expect(path[m].deprecated, m).toBe(true);
      expect(path[m].description, m).toContain('/api/listings');
    }
    const paths = openApiDocument.paths as Record<string, Record<string, any>>;
    expect(paths['/api/listings']!.get.deprecated).toBeUndefined();
    for (const m of ['get', 'patch', 'delete']) expect(paths['/api/listings/{id}']![m].deprecated, m).toBeUndefined();
  });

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

describe('openApiDocument listings paths', () => {
  const paths = openApiDocument.paths as Record<string, Record<string, any>>;
  const schemas = openApiDocument.components?.schemas as Record<string, any>;
  const ops = {
    post: paths['/api/listings']?.post,
    get: paths['/api/listings/{id}']?.get,
    patch: paths['/api/listings/{id}']?.patch,
    delete: paths['/api/listings/{id}']?.delete,
  };

  it('defines the four operations', () => {
    for (const op of Object.values(ops)) expect(op).toBeDefined();
  });

  it.each(['post', 'patch', 'delete'] as const)('%s needs a bearer token and a role', (m) => {
    expect(ops[m].security).toEqual([{ bearer_auth: [] }]);
    expect(ops[m].responses[401]).toBeDefined();
    expect(ops[m].responses[403]).toBeDefined();
  });

  it('get and patch document 404', () => {
    expect(ops.get.responses[404]).toBeDefined();
    expect(ops.patch.responses[404]).toBeDefined();
  });

  it.each([['get', 200], ['post', 201], ['patch', 200]] as const)('%s returns a bare HousingSummary', (m, code) => {
    const json = JSON.stringify(ops[m].responses[code].content['application/json'].schema);
    expect(json).toContain('#/components/schemas/HousingSummary');
    expect(json).not.toContain('"options"');
  });

  it('ListingInput and ListingPatch', () => {
    const props = Object.keys(schemas.ListingInput.properties);
    expect(props).toEqual(expect.arrayContaining(['deposit', 'available_from']));
    expect(props).not.toContain('images');
    expect(props).not.toContain('amenities');
    expect(schemas.ListingPatch.required).toBeUndefined();
  });

  it('documents amenity_ids and the amenities filter', () => {
    const a = schemas.ListingInput.properties.amenity_ids;
    expect(a.type).toBe('array');
    expect(a.items.format).toBe('uuid');
    expect(a.maxItems).toBe(100);
    expect(schemas.ListingInput.required).not.toContain('amenity_ids');
    expect(schemas.ListingPatch.properties.amenity_ids).toBeDefined();
    const param = paths['/api/listings']!.get.parameters.find((x: any) => x.name === 'amenities');
    expect(param).toMatchObject({ in: 'query', schema: { type: 'string' } });
    expect(param.required).not.toBe(true);
    expect(ops.post.responses[400].description).toContain('unknown_amenity');
    expect(ops.patch.responses[400].description).toContain('unknown_amenity');
  });

  it('/api/distance allows optional auth and documents 401', () => {
    const get = paths['/api/distance']!.get;
    expect(get.responses[401]).toBeDefined();
    expect(get.security).toContainEqual({});
  });
});

describe('openApiDocument GET /api/listings', () => {
  const path = openApiDocument.paths['/api/listings'] as Record<string, any>;

  it('documents params, responses and optional auth', () => {
    const get = path.get;
    expect(get.security).toContainEqual({});
    const params = get.parameters as { name: string; schema: { enum?: string[] } }[];
    expect(params.map((p) => p.name)).toEqual(expect.arrayContaining(['page', 'page_size', 'sort']));
    expect(params.find((p) => p.name === 'sort')!.schema.enum).toEqual(['newest', 'price_asc', 'price_desc', 'size_desc', 'commute']);
    for (const code of ['200', '400', '401', '404']) expect(get.responses[code]).toBeDefined();
    expect(path.post).toBeDefined();
  });

  it('documents the search filters', () => {
    const params = path.get.parameters as { name: string; in: string; required?: boolean; schema: { type?: string } }[];
    const types: Record<string, string> = {
      city: 'string', housing_type: 'string', available_by: 'string', bbox: 'string', bedrooms_min: 'integer',
      destination: 'string', max_commute_min: 'integer', within_budget: 'boolean',
      min_rent: 'number', max_rent: 'number', max_total: 'number', min_size_m2: 'number',
    };
    for (const [name, type] of Object.entries(types)) {
      const p = params.find((x) => x.name === name)!;
      expect(p, name).toBeDefined();
      expect(p.in).toBe('query');
      expect(p.required).not.toBe(true);
      expect(p.schema.type).toBe(type);
    }
  });

  it('returns a ListingPage of HousingSummary', () => {
    expect(path.get.responses['200'].content['application/json'].schema.$ref).toBe('#/components/schemas/ListingPage');
    const page = (openApiDocument.components?.schemas as Record<string, any>).ListingPage;
    expect(page.properties.items.items.$ref).toBe('#/components/schemas/HousingSummary');
    expect(page.required).toEqual(expect.arrayContaining(['items', 'page', 'page_size', 'total']));
  });
});
