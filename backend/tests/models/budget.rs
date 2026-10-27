use backend::validation::budget::parse_budget_amount;
use serde_json::json;

#[test]
fn parses_and_rounds_a_budget_amount() {
    assert_eq!(
        parse_budget_amount(Some(&json!("1500.559"))).unwrap(),
        1500.56
    );
}

#[test]
fn rejects_invalid_budget_amounts() {
    assert_eq!(
        parse_budget_amount(None).unwrap_err(),
        "Budget is required."
    );
    assert_eq!(
        parse_budget_amount(Some(&json!(-1))).unwrap_err(),
        "Budget must not be negative."
    );
    assert_eq!(
        parse_budget_amount(Some(&json!(2_000_000))).unwrap_err(),
        "Budget must be at most 1000000."
    );
}
