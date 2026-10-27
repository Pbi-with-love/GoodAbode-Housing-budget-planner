import crypto from 'node:crypto';
import type postgres from 'postgres';
import type { Budget } from './budget.model.js';

interface BudgetRow {
  id: string;
  user_id: string;
  amount: string | number;
}

function toBudget(row: BudgetRow): Budget {
  return {
    id: row.id,
    user_id: row.user_id,
    amount: typeof row.amount === 'string' ? parseFloat(row.amount) : row.amount,
  };
}

export class BudgetRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async get(userId: string): Promise<Budget | undefined> {
    const rows = await this.sql<BudgetRow[]>`
      SELECT id, user_id, amount
      FROM monthly_budgets
      WHERE user_id = ${userId}
    `;
    const row = rows[0];
    return row ? toBudget(row) : undefined;
  }

  async upsert(userId: string, amount: number): Promise<Budget> {
    const rows = await this.sql<BudgetRow[]>`
      INSERT INTO monthly_budgets (id, user_id, amount)
      VALUES (${crypto.randomUUID()}, ${userId}, ${amount}::numeric)
      ON CONFLICT (user_id) DO UPDATE
        SET amount = ${amount}::numeric, updated_at = NOW()
      RETURNING id, user_id, amount
    `;
    return toBudget(rows[0]!);
  }

  async delete(userId: string): Promise<boolean> {
    const result = await this.sql`
      DELETE FROM monthly_budgets WHERE user_id = ${userId}
    `;
    return result.count > 0;
  }
}
