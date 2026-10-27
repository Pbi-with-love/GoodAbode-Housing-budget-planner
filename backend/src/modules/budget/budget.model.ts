export interface Budget {
  id: string;
  user_id: string;
  amount: number;
}

export type BudgetStatus = 'no_budget' | 'within' | 'over';

export const MAX_MONTHLY_BUDGET = 1_000_000;
