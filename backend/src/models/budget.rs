pub const MAX_MONTHLY_BUDGET: f64 = 1_000_000.0;

use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum BudgetStatus {
    NoBudget,
    Within,
    Over,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, ToSchema)]
pub struct Budget {
    pub id: Uuid,
    pub user_id: Uuid,
    pub amount: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct BudgetDraft {
    pub user_id: Uuid,
    pub amount: f64,
}
