use serde_json::Value;

use crate::models::MAX_MONTHLY_BUDGET;

pub fn parse_budget_amount(value: Option<&Value>) -> Result<f64, String> {
    parse_amount(value)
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
