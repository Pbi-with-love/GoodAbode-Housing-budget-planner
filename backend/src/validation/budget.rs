use serde_json::Value;
use uuid::Uuid;

use crate::models::{BudgetDraft, MAX_MONTHLY_BUDGET};

pub fn parse_budget(body: &Value) -> Result<BudgetDraft, String> {
    let user_id = parse_user_id(body.get("user_id"))?;
    let amount = parse_amount(body.get("amount"))?;
    Ok(BudgetDraft { user_id, amount })
}

pub fn parse_user_id(value: Option<&Value>) -> Result<Uuid, String> {
    let text = value
        .and_then(Value::as_str)
        .ok_or_else(|| "User ID is required.".to_string())?;
    Uuid::parse_str(text.trim()).map_err(|_| "User ID must be a valid UUID.".to_string())
}

fn parse_amount(value: Option<&Value>) -> Result<f64, String> {
    let value = value.ok_or_else(|| "Budget is required.".to_string())?;
    let raw = match value {
        Value::Number(number) => number.as_f64(),
        Value::String(text) if !text.trim().is_empty() => text.trim().parse().ok(),
        _ => None,
    }
    .ok_or_else(|| "Budget must be a number.".to_string())?;

    if !raw.is_finite() {
        return Err("Budget must be a number.".to_string());
    }
    if raw < 0.0 {
        return Err("Budget must not be negative.".to_string());
    }
    if raw > MAX_MONTHLY_BUDGET {
        return Err(format!("Budget must be at most {MAX_MONTHLY_BUDGET:.0}."));
    }

    Ok(round_to_cents(raw))
}

fn round_to_cents(amount: f64) -> f64 {
    (amount * 100.0).round() / 100.0
}
