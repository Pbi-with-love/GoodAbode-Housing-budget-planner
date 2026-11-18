import { z } from 'zod';
import { roundToCents } from '../../shared/utils.js';
import { MAX_MONTHLY_BUDGET } from './budget.model.js';

export const UpsertBudgetInput = z.object({
  amount: z.preprocess(
    (val) => {
      if (val === undefined || val === null) return undefined;
      if (typeof val === 'number') return val;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed === '') return undefined;
        const parsed = Number(trimmed);
        return Number.isNaN(parsed) ? trimmed : parsed;
      }
      return val;
    },
    z
      .number({
        required_error: 'Budget is required.',
        invalid_type_error: 'Budget must be a number.',
      })
      .refine((n) => Number.isFinite(n), { message: 'Budget must be a number.' })
      .refine((n) => n >= 0, { message: 'Budget must not be negative.' })
      .refine((n) => n <= MAX_MONTHLY_BUDGET, {
        message: `Budget must be at most ${MAX_MONTHLY_BUDGET}.`,
      })
      .transform((n) => roundToCents(n))
      .refine((n) => n > 0, { message: 'Budget must be greater than €0. Use Remove budget if you do not want to set one.' }),
  ),
});

export type UpsertBudgetInputType = z.infer<typeof UpsertBudgetInput>;
