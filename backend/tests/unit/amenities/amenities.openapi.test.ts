import { describe, expect, it, vi } from 'vitest';
import { openApiDocument } from '../../../src/openapi.js';

describe('amenities openapi', () => {
  it('documents GET /api/amenities', () => {
    expect(openApiDocument.paths?.['/api/amenities']?.get).toBeDefined();
  });
});
