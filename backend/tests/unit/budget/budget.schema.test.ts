import { UpsertBudgetInput } from '../../../src/modules/budget/budget.schema.js';

describe('UpsertBudgetInput', () => {
  it('parses a valid number', () => {
    const result = UpsertBudgetInput.parse({ amount: 1500 });
    expect(result).toEqual({ amount: 1500 });
  });

  it('parses a numeric string and rounds to cents', () => {
    const result = UpsertBudgetInput.parse({ amount: '1500.559' });
    expect(result).toEqual({ amount: 1500.56 });
  });

  it('rejects missing amount', () => {
    const result = UpsertBudgetInput.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Budget is required.');
    }
  });

  it('rejects a negative amount', () => {
    const result = UpsertBudgetInput.safeParse({ amount: -100 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Budget must not be negative.');
    }
  });

  it('rejects amount over max', () => {
    const result = UpsertBudgetInput.safeParse({ amount: 1000001 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Budget must be at most 1000000.');
    }
  });

  it('rejects a non-numeric string', () => {
    const result = UpsertBudgetInput.safeParse({ amount: 'abc' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Budget must be a number.');
    }
  });

  it('rounds to cents', () => {
    const result = UpsertBudgetInput.parse({ amount: 99.999 });
    expect(result).toEqual({ amount: 100 });
  });

  it('accepts zero', () => {
    const result = UpsertBudgetInput.parse({ amount: 0 });
    expect(result).toEqual({ amount: 0 });
  });

  it('accepts the max boundary', () => {
    const result = UpsertBudgetInput.parse({ amount: 1000000 });
    expect(result).toEqual({ amount: 1000000 });
  });
});
