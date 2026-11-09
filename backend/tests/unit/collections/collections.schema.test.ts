import { describe, expect, it } from 'vitest';
import {
  AddCollectionItemInput,
  CreateCollectionInput,
  RenameCollectionInput,
} from '../../../src/modules/collections/collections.schema.js';

describe('collections schemas', () => {
  const housingId = '550e8400-e29b-41d4-a716-446655440000';

  describe('CreateCollectionInput', () => {
    it('accepts and trims a name', () => {
      const result = CreateCollectionInput.safeParse({ name: '  Near TAMK  ' });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.name).toBe('Near TAMK');
    });

    it('rejects an empty name', () => {
      expect(CreateCollectionInput.safeParse({ name: '   ' }).success).toBe(false);
    });

    it('rejects a name over 100 characters', () => {
      expect(CreateCollectionInput.safeParse({ name: 'x'.repeat(101) }).success).toBe(false);
    });
  });

  describe('RenameCollectionInput', () => {
    it('uses the same name validation', () => {
      expect(RenameCollectionInput.safeParse({ name: 'New name' }).success).toBe(true);
      expect(RenameCollectionInput.safeParse({ name: '' }).success).toBe(false);
    });
  });

  describe('AddCollectionItemInput', () => {
    it('accepts a valid housing_id', () => {
      expect(AddCollectionItemInput.safeParse({ housing_id: housingId }).success).toBe(true);
    });

    it('rejects a non-UUID housing_id', () => {
      expect(AddCollectionItemInput.safeParse({ housing_id: 'nope' }).success).toBe(false);
    });
  });
});
