use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::models::{Budget, BudgetDraft};

#[derive(Debug, FromRow)]
struct BudgetRow {
    id: Uuid,
    user_id: Uuid,
    amount: f64,
}

impl From<BudgetRow> for Budget {
    fn from(row: BudgetRow) -> Self {
        Self {
            id: row.id,
            user_id: row.user_id,
            amount: row.amount,
        }
    }
}

#[derive(Clone)]
pub struct BudgetRepository {
    pool: PgPool,
}

impl BudgetRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn get(&self, user_id: Uuid) -> Result<Option<Budget>, sqlx::Error> {
        sqlx::query_as::<_, BudgetRow>(
            "SELECT id, user_id, amount::double precision AS amount
             FROM monthly_budgets WHERE user_id = $1",
        )
        .persistent(false)
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await
        .map(|row| row.map(Into::into))
    }

    pub async fn upsert(&self, draft: &BudgetDraft) -> Result<Budget, sqlx::Error> {
        sqlx::query_as::<_, BudgetRow>(
            "INSERT INTO monthly_budgets (id, user_id, amount)
             VALUES ($1, $2, $3::numeric)
             ON CONFLICT (user_id) DO UPDATE SET amount = EXCLUDED.amount, updated_at = NOW()
             RETURNING id, user_id, amount::double precision AS amount",
        )
        .persistent(false)
        .bind(Uuid::new_v4())
        .bind(draft.user_id)
        .bind(draft.amount)
        .fetch_one(&self.pool)
        .await
        .map(Into::into)
    }

    pub async fn delete(&self, user_id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query("DELETE FROM monthly_budgets WHERE user_id = $1")
            .persistent(false)
            .bind(user_id)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected() == 1)
    }
}
