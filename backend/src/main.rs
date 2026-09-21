//! Backend HTTP API.

mod budget;

use std::sync::Arc;

use axum::{
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::put,
    Json, Router,
};
use serde::Serialize;
use serde_json::{json, Value};

use budget::{parse_and_validate, BudgetState};

const BIND_ADDRESS: &str = "127.0.0.1:3000";

#[derive(Serialize)]
struct SetBudgetResponse {
    amount: f64,
    message: String,
}

struct ApiError {
    status: StatusCode,
    message: String,
}

impl ApiError {
    fn bad_request(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            message: message.into(),
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.status, Json(json!({ "error": self.message }))).into_response()
    }
}

/// `PUT /api/budget` — validate and set the monthly budget.
async fn set_monthly_budget(
    State(state): State<Arc<BudgetState>>,
    Json(body): Json<Value>,
) -> Result<Json<SetBudgetResponse>, ApiError> {
    let amount = parse_and_validate(body.get("amount")).map_err(ApiError::bad_request)?;
    let amount = state.set(amount);

    Ok(Json(SetBudgetResponse {
        amount,
        message: format!("Monthly budget set to {amount:.2} for this session."),
    }))
}

fn app(state: Arc<BudgetState>) -> Router {
    Router::new()
        .route("/api/budget", put(set_monthly_budget))
        .with_state(state)
}

#[tokio::main]
async fn main() {
    let listener = tokio::net::TcpListener::bind(BIND_ADDRESS)
        .await
        .expect("failed to bind the API address");

    println!("Backend listening on http://{BIND_ADDRESS}");

    axum::serve(listener, app(Arc::new(BudgetState::new())))
        .await
        .expect("server error");
}
