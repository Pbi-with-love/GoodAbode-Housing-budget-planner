use serde_json::Value;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::{Budget, BudgetDraft},
    repositories::budget::BudgetRepository,
    validation::budget::parse_budget_amount,
};

#[derive(Clone)]
pub struct BudgetService {
    repository: BudgetRepository,
}

impl BudgetService {
    pub fn new(repository: BudgetRepository) -> Self {
        Self { repository }
    }

    pub async fn get(&self, user_id: Uuid) -> AppResult<Option<Budget>> {
        Ok(self.repository.get(user_id).await?)
    }

    pub async fn amount_for(&self, user_id: Uuid) -> AppResult<Option<f64>> {
        Ok(self.get(user_id).await?.map(|budget| budget.amount))
    }

    pub async fn upsert(&self, user_id: Uuid, amount: Option<&Value>) -> AppResult<Budget> {
        let amount = parse_budget_amount(amount).map_err(AppError::bad_request)?;
        let draft = BudgetDraft { user_id, amount };
        Ok(self.repository.upsert(&draft).await?)
    }

    pub async fn delete(&self, user_id: Uuid) -> AppResult<bool> {
        Ok(self.repository.delete(user_id).await?)
    }
}
