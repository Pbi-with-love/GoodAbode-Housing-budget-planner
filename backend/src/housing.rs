//! Housing option: validation, recurring monthly cost and in-memory storage.
//!
//! This follows the same shape as `budget.rs`: parsing and validation are pure
//! functions so they can be unit tested without a server, and an accepted option
//! is held for the lifetime of the process.

use std::sync::Mutex;

use serde::Serialize;
use serde_json::Value;

use crate::budget::MAX_MONTHLY_BUDGET;

/// A housing option and the recurring costs that belong to it.
#[derive(Debug, Clone, PartialEq)]
pub struct HousingOption {
    pub name: String,
    pub rent: f64,
    pub utilities: f64,
    pub internet: f64,
}

impl HousingOption {
    /// Issue #5 — the total recurring monthly cost, rounded to cents.
    pub fn total(&self) -> f64 {
        round_to_cents(self.rent + self.utilities + self.internet)
    }
}

/// Issue #6 — how an option's total compares with the monthly budget.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BudgetStatus {
    /// No monthly budget has been set, so the comparison cannot be made.
    NoBudget,
    /// The total is strictly below the budget.
    Within,
    /// The total has reached or passed the budget.
    Over,
}

/// The API view of an option: the stored fields plus the values the UI must not
/// calculate for itself.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct HousingSummary {
    pub name: String,
    pub rent: f64,
    pub utilities: f64,
    pub internet: f64,
    /// Issue #5 — the recurring monthly total.
    pub total: f64,
    /// Issue #6 — the comparison against the monthly budget.
    pub status: BudgetStatus,
    /// What is left of the budget; only present when the status is `within`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remaining: Option<f64>,
    /// How far the budget is exceeded; only present when the status is `over`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub over_by: Option<f64>,
}

/// Issue #6 — an option counts as over budget as soon as its total reaches the
/// budget, so spending the whole budget is not "within" it.
pub fn status_for(budget: Option<f64>, total: f64) -> BudgetStatus {
    match budget {
        None => BudgetStatus::NoBudget,
        Some(budget) if total < budget => BudgetStatus::Within,
        Some(_) => BudgetStatus::Over,
    }
}

/// Builds the API view of an option, including the calculated cost and status.
pub fn summarize(budget: Option<f64>, option: &HousingOption) -> HousingSummary {
    let total = option.total();
    let status = status_for(budget, total);

    let (remaining, over_by) = match (status, budget) {
        (BudgetStatus::Within, Some(budget)) => (Some(round_to_cents(budget - total)), None),
        (BudgetStatus::Over, Some(budget)) => (None, Some(round_to_cents(total - budget))),
        _ => (None, None),
    };

    HousingSummary {
        name: option.name.clone(),
        rent: option.rent,
        utilities: option.utilities,
        internet: option.internet,
        total,
        status,
        remaining,
        over_by,
    }
}

/// Holds a single housing option for the lifetime of the process (not persisted).
#[derive(Default)]
pub struct HousingState {
    option: Mutex<Option<HousingOption>>,
}

impl HousingState {
    pub fn new() -> Self {
        Self::default()
    }

    /// Stores the option, replacing any previous one.
    pub fn set(&self, option: HousingOption) -> HousingOption {
        let mut guard = self
            .option
            .lock()
            .expect("housing option mutex should never be poisoned");
        *guard = Some(option.clone());
        option
    }

    pub fn get(&self) -> Option<HousingOption> {
        self.option
            .lock()
            .expect("housing option mutex should never be poisoned")
            .clone()
    }

    /// Removes the option; returns whether there was one to remove.
    pub fn clear(&self) -> bool {
        self.option
            .lock()
            .expect("housing option mutex should never be poisoned")
            .take()
            .is_some()
    }
}

/// A submitted value that is either absent or a usable number.
enum Raw {
    Missing,
    Value(f64),
}

/// Reads a money value from JSON. A missing field, `null` and a blank string all
/// mean "not provided"; anything else must be a finite number or a numeric string.
fn parse_raw(value: Option<&Value>, label: &str) -> Result<Raw, String> {
    let not_a_number = || format!("{label} must be a number.");

    match value {
        None | Some(Value::Null) => Ok(Raw::Missing),
        Some(Value::Number(number)) => number
            .as_f64()
            .filter(|amount| amount.is_finite())
            .map(Raw::Value)
            .ok_or_else(not_a_number),
        Some(Value::String(text)) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                return Ok(Raw::Missing);
            }
            trimmed
                .parse::<f64>()
                .ok()
                .filter(|amount| amount.is_finite())
                .map(Raw::Value)
                .ok_or_else(not_a_number)
        }
        Some(_) => Err(not_a_number()),
    }
}

/// Rent is the one cost an option cannot be without, so it must be present and
/// greater than zero.
fn parse_rent(value: Option<&Value>) -> Result<f64, String> {
    match parse_raw(value, "Rent")? {
        Raw::Missing => Err("Rent is required.".to_string()),
        Raw::Value(rent) if rent <= 0.0 => Err("Rent must be greater than 0.".to_string()),
        Raw::Value(rent) if rent > MAX_MONTHLY_BUDGET => {
            Err(format!("Rent must be at most {MAX_MONTHLY_BUDGET:.0}."))
        }
        Raw::Value(rent) => Ok(round_to_cents(rent)),
    }
}

/// Utilities and internet are optional; leaving one out means it costs nothing.
fn parse_optional_cost(value: Option<&Value>, label: &str) -> Result<f64, String> {
    match parse_raw(value, label)? {
        Raw::Missing => Ok(0.0),
        Raw::Value(cost) if cost < 0.0 => Err(format!("{label} must not be negative.")),
        Raw::Value(cost) if cost > MAX_MONTHLY_BUDGET => {
            Err(format!("{label} must be at most {MAX_MONTHLY_BUDGET:.0}."))
        }
        Raw::Value(cost) => Ok(round_to_cents(cost)),
    }
}

fn parse_name(value: Option<&Value>) -> Result<String, String> {
    match value {
        None | Some(Value::Null) => Err("Name is required.".to_string()),
        Some(Value::String(text)) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                Err("Name is required.".to_string())
            } else {
                Ok(trimmed.to_string())
            }
        }
        Some(_) => Err("Name must be text.".to_string()),
    }
}

/// Issue #4 — validates a submitted housing option.
pub fn parse_option(body: &Value) -> Result<HousingOption, String> {
    Ok(HousingOption {
        name: parse_name(body.get("name"))?,
        rent: parse_rent(body.get("rent"))?,
        utilities: parse_optional_cost(body.get("utilities"), "Utilities")?,
        internet: parse_optional_cost(body.get("internet"), "Internet")?,
    })
}

/// Rounds to whole cents so totals do not carry binary floating point noise.
fn round_to_cents(amount: f64) -> f64 {
    (amount * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn option(rent: f64, utilities: f64, internet: f64) -> HousingOption {
        HousingOption {
            name: "Kaleva studio".to_string(),
            rent,
            utilities,
            internet,
        }
    }

    #[test]
    fn accepts_a_valid_option_and_trims_the_name() {
        assert_eq!(
            parse_option(&json!({
                "name": "  Kaleva studio  ",
                "rent": "650",
                "utilities": 60.5,
                "internet": "19.99"
            })),
            Ok(option(650.0, 60.5, 19.99))
        );
    }

    #[test]
    fn optional_costs_default_to_zero_and_zero_is_allowed() {
        let expected = Ok(HousingOption {
            name: "Studio".to_string(),
            rent: 650.0,
            utilities: 0.0,
            internet: 0.0,
        });

        // Left out entirely, or given explicitly: only negative values are rejected.
        assert_eq!(
            parse_option(&json!({ "name": "Studio", "rent": 650 })),
            expected
        );
        assert_eq!(
            parse_option(&json!({ "name": "Studio", "rent": 650, "utilities": 0 })),
            expected
        );
    }

    #[test]
    fn rejects_an_invalid_option() {
        let cases = [
            (json!({ "rent": 650 }), "Name is required."),
            (json!({ "name": "   ", "rent": 650 }), "Name is required."),
            (json!({ "name": 42, "rent": 650 }), "Name must be text."),
            (json!({ "name": "Studio" }), "Rent is required."),
            (
                json!({ "name": "Studio", "rent": "abc" }),
                "Rent must be a number.",
            ),
            (
                json!({ "name": "Studio", "rent": "nan" }),
                "Rent must be a number.",
            ),
            (
                json!({ "name": "Studio", "rent": 0 }),
                "Rent must be greater than 0.",
            ),
            (
                json!({ "name": "Studio", "rent": -5 }),
                "Rent must be greater than 0.",
            ),
            (
                json!({ "name": "Studio", "rent": 650, "utilities": -1 }),
                "Utilities must not be negative.",
            ),
            (
                json!({ "name": "Studio", "rent": 2_000_000 }),
                "Rent must be at most 1000000.",
            ),
        ];

        for (body, expected) in cases {
            assert_eq!(parse_option(&body), Err(expected.to_string()));
        }
    }

    #[test]
    fn calculates_the_recurring_monthly_total() {
        // Issue #5: the sum of the recurring costs, rounded to cents.
        assert_eq!(option(650.0, 60.5, 19.99).total(), 730.49);
        assert_eq!(option(10.559, 0.0, 0.0).total(), 10.56);
        // 0.1 + 0.2 + 0.3 is 0.6000000000000001 in binary floating point.
        assert_eq!(option(0.1, 0.2, 0.3).total(), 0.6);
    }

    #[test]
    fn compares_the_total_with_the_budget() {
        // Issue #6: reaching the budget exactly counts as over.
        assert_eq!(status_for(None, 650.0), BudgetStatus::NoBudget);
        assert_eq!(status_for(Some(700.0), 650.0), BudgetStatus::Within);
        assert_eq!(status_for(Some(650.0), 650.0), BudgetStatus::Over);
        assert_eq!(status_for(Some(500.0), 650.0), BudgetStatus::Over);
    }

    #[test]
    fn reports_what_is_left_and_what_is_exceeded() {
        let within = summarize(Some(700.0), &option(650.0, 0.0, 0.0));
        assert_eq!(within.remaining, Some(50.0));
        assert_eq!(within.over_by, None);

        let over = summarize(Some(500.0), &option(650.0, 0.0, 0.0));
        assert_eq!(over.remaining, None);
        assert_eq!(over.over_by, Some(150.0));

        let without_budget = summarize(None, &option(650.0, 0.0, 0.0));
        assert_eq!(without_budget.remaining, None);
        assert_eq!(without_budget.over_by, None);
    }

    #[test]
    fn stores_replaces_and_clears_the_option() {
        let state = HousingState::new();
        assert_eq!(state.get(), None);

        state.set(option(650.0, 0.0, 0.0));
        state.set(option(900.0, 0.0, 0.0));
        assert_eq!(state.get(), Some(option(900.0, 0.0, 0.0)));

        assert!(state.clear());
        assert_eq!(state.get(), None);
        assert!(!state.clear());
    }
}
