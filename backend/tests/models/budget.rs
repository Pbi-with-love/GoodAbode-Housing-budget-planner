use backend::{
    models::BudgetDraft,
    validation::budget::{parse_budget, parse_user_id},
};
use serde_json::json;
use uuid::Uuid;

const USER_ID: &str = "11111111-1111-1111-1111-111111111111";

#[test]
fn accepts_a_user_scoped_budget() {
    let budget = parse_budget(&json!({ "user_id": USER_ID, "amount": "1500.559" })).unwrap();
    assert_eq!(
        budget,
        BudgetDraft {
            user_id: Uuid::parse_str(USER_ID).unwrap(),
            amount: 1500.56
        }
    );
}

#[test]
fn rejects_invalid_budget_requests() {
    assert_eq!(
        parse_budget(&json!({ "amount": 1500 })).unwrap_err(),
        "User ID is required."
    );
    assert_eq!(
        parse_budget(&json!({ "user_id": USER_ID, "amount": -1 })).unwrap_err(),
        "Budget must not be negative."
    );
    assert_eq!(
        parse_budget(&json!({ "user_id": USER_ID, "amount": 2_000_000 })).unwrap_err(),
        "Budget must be at most 1000000."
    );
}

#[test]
fn parses_a_user_id_for_reads_and_deletes() {
    assert_eq!(
        parse_user_id(Some(&json!(USER_ID))).unwrap(),
        Uuid::parse_str(USER_ID).unwrap()
    );
    assert!(parse_user_id(Some(&json!("not-a-uuid"))).is_err());
}
