//! Monthly budget validation and in-memory storage.

use std::sync::Mutex;

/// Largest accepted monthly budget.
pub const MAX_MONTHLY_BUDGET: f64 = 1_000_000.0;

/// Holds the monthly budget for the lifetime of the process (not persisted).
#[derive(Default)]
pub struct BudgetState {
    monthly_budget: Mutex<Option<f64>>,
}

impl BudgetState {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set(&self, amount: f64) -> f64 {
        let mut guard = self
            .monthly_budget
            .lock()
            .expect("budget mutex should never be poisoned");
        *guard = Some(amount);
        guard.unwrap_or(amount)
    }

    /// The budget set for this session, if any. Used to show the budget status.
    pub fn get(&self) -> Option<f64> {
        *self
            .monthly_budget
            .lock()
            .expect("budget mutex should never be poisoned")
    }
}

/// Parses a JSON number or string and returns the amount rounded to cents.
pub fn parse_and_validate(amount: Option<&serde_json::Value>) -> Result<f64, String> {
    let value = amount.ok_or_else(|| "Budget is required.".to_string())?;

    let raw = match value {
        serde_json::Value::Number(number) => number
            .as_f64()
            .ok_or_else(|| "Budget must be a number.".to_string())?,
        serde_json::Value::String(text) if !text.trim().is_empty() => text
            .trim()
            .parse::<f64>()
            .map_err(|_| "Budget must be a number.".to_string())?,
        serde_json::Value::String(_) => return Err("Budget is required.".to_string()),
        _ => return Err("Budget must be a number.".to_string()),
    };

    if !raw.is_finite() {
        return Err("Budget must be a number.".to_string());
    }
    if raw <= 0.0 {
        return Err("Budget must be greater than 0.".to_string());
    }
    if raw > MAX_MONTHLY_BUDGET {
        return Err(format!("Budget must be at most {MAX_MONTHLY_BUDGET:.0}."));
    }

    Ok((raw * 100.0).round() / 100.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn amount(value: serde_json::Value) -> Result<f64, String> {
        parse_and_validate(Some(&value))
    }

    #[test]
    fn accepts_a_string_amount() {
        assert_eq!(amount(json!("1500")), Ok(1500.0));
    }

    #[test]
    fn accepts_a_numeric_amount() {
        assert_eq!(amount(json!(99.5)), Ok(99.5));
    }

    #[test]
    fn rounds_to_cents() {
        assert_eq!(amount(json!("10.559")), Ok(10.56));
    }

    #[test]
    fn rejects_a_missing_amount() {
        assert_eq!(
            parse_and_validate(None),
            Err("Budget is required.".to_string())
        );
    }

    #[test]
    fn rejects_an_empty_string() {
        assert_eq!(
            amount(json!("")),
            Err("Budget is required.".to_string())
        );
        assert_eq!(
            amount(json!("   ")),
            Err("Budget is required.".to_string())
        );
    }

    #[test]
    fn rejects_a_non_numeric_string() {
        assert_eq!(
            amount(json!("abc")),
            Err("Budget must be a number.".to_string())
        );
    }

    #[test]
    fn rejects_non_finite_values() {
        for value in ["inf", "-inf", "nan"] {
            assert_eq!(
                amount(json!(value)),
                Err("Budget must be a number.".to_string())
            );
        }
    }

    #[test]
    fn rejects_zero_and_negative_amounts() {
        for value in [json!(0), json!(0.0), json!("0"), json!(-5)] {
            assert_eq!(
                amount(value),
                Err("Budget must be greater than 0.".to_string())
            );
        }
    }

    #[test]
    fn rejects_amounts_above_the_maximum() {
        assert_eq!(
            amount(json!(2_000_000)),
            Err("Budget must be at most 1000000.".to_string())
        );
    }

    #[test]
    fn rejects_values_that_are_not_numbers_or_strings() {
        for value in [json!(true), json!(null), json!([1]), json!({ "amount": 1 })] {
            assert_eq!(
                amount(value),
                Err("Budget must be a number.".to_string())
            );
        }
    }
}
