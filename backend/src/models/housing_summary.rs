use serde::Serialize;
use utoipa::ToSchema;

use super::{BudgetStatus, HousingOption};

#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
pub struct HousingSummary {
    #[serde(flatten)]
    pub option: HousingOption,
    pub total: f64,
    pub status: BudgetStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remaining: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub over_by: Option<f64>,
}

pub fn status_for(budget: Option<f64>, total: f64) -> BudgetStatus {
    match budget {
        None => BudgetStatus::NoBudget,
        Some(budget) if total < budget => BudgetStatus::Within,
        Some(_) => BudgetStatus::Over,
    }
}

pub fn summarize(budget: Option<f64>, option: HousingOption) -> HousingSummary {
    let total = option.total();
    let status = status_for(budget, total);
    let (remaining, over_by) = match (status, budget) {
        (BudgetStatus::Within, Some(budget)) => (Some(round_to_cents(budget - total)), None),
        (BudgetStatus::Over, Some(budget)) => (None, Some(round_to_cents(total - budget))),
        _ => (None, None),
    };

    HousingSummary {
        option,
        total,
        status,
        remaining,
        over_by,
    }
}

fn round_to_cents(amount: f64) -> f64 {
    (amount * 100.0).round() / 100.0
}
