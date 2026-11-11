import { describe, expect, it } from 'vitest';
import { openApiDocument } from '../../../src/openapi.js';

describe('amenities openapi', () => {
  it('documents GET /api/amenities', () => {
    expect(openApiDocument.paths?.['/api/amenities']?.get).toBeDefined();
  });

  it.each([
    ['/api/amenities', 'post'],
    ['/api/amenities/{id}', 'patch'],
    ['/api/amenities/{id}', 'delete'],
  ] as const)('documents %s %s with security', (path, method) => {
    const op = openApiDocument.paths?.[path]?.[method];
    expect(op).toBeDefined();
    expect(op?.security?.length).toBeGreaterThan(0);
  });
});
