//! Backend HTTP API.

mod budget;
mod housing;

use std::sync::Arc;

use axum::{
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use serde::Serialize;
use serde_json::{json, Value};

use budget::{parse_and_validate, BudgetState};
use housing::{parse_option, summarize, HousingState, HousingSummary};

const BIND_ADDRESS: &str = "127.0.0.1:3000";

/// Everything the API holds in memory for the lifetime of the process.
struct AppState {
    budget: BudgetState,
    housing: HousingState,
}

impl AppState {
    fn new() -> Self {
        Self {
            budget: BudgetState::new(),
            housing: HousingState::new(),
        }
    }
}

#[derive(Serialize)]
struct SetBudgetResponse {
    amount: f64,
    message: String,
}

/// The current housing option, or `null` when the user has not added one.
#[derive(Serialize)]
struct HousingResponse {
    option: Option<HousingSummary>,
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

    fn not_found(message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::NOT_FOUND,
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
    State(state): State<Arc<AppState>>,
    Json(body): Json<Value>,
) -> Result<Json<SetBudgetResponse>, ApiError> {
    let amount = parse_and_validate(body.get("amount")).map_err(ApiError::bad_request)?;
    let amount = state.budget.set(amount);

    Ok(Json(SetBudgetResponse {
        amount,
        message: format!("Monthly budget set to {amount:.2} for this session."),
    }))
}

/// `GET /api/budget` — the budget set for this session, or `null`.
async fn get_monthly_budget(State(state): State<Arc<AppState>>) -> Json<Value> {
    Json(json!({ "amount": state.budget.get() }))
}

/// `POST /api/housing-option` — add the housing option, replacing any previous
/// one (issue #4). The response carries the calculated cost and status.
async fn set_housing_option(
    State(state): State<Arc<AppState>>,
    Json(body): Json<Value>,
) -> Result<(StatusCode, Json<HousingResponse>), ApiError> {
    let option = parse_option(&body).map_err(ApiError::bad_request)?;
    let option = state.housing.set(option);

    Ok((
        StatusCode::CREATED,
        Json(HousingResponse {
            option: Some(summarize(state.budget.get(), &option)),
        }),
    ))
}

/// `GET /api/housing-option` — the current option with its monthly total and
/// budget status (issues #5 and #6).
async fn get_housing_option(State(state): State<Arc<AppState>>) -> Json<HousingResponse> {
    Json(HousingResponse {
        option: state
            .housing
            .get()
            .map(|option| summarize(state.budget.get(), &option)),
    })
}

/// `DELETE /api/housing-option` — remove the option.
async fn delete_housing_option(
    State(state): State<Arc<AppState>>,
) -> Result<StatusCode, ApiError> {
    if state.housing.clear() {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(ApiError::not_found("There is no housing option to remove."))
    }
}

fn app(state: Arc<AppState>) -> Router {
    Router::new()
        .route(
            "/api/budget",
            get(get_monthly_budget).put(set_monthly_budget),
        )
        .route(
            "/api/housing-option",
            get(get_housing_option)
                .post(set_housing_option)
                .delete(delete_housing_option),
        )
        .with_state(state)
}

#[tokio::main]
async fn main() {
    let listener = tokio::net::TcpListener::bind(BIND_ADDRESS)
        .await
        .expect("failed to bind the API address");

    println!("Backend listening on http://{BIND_ADDRESS}");

    axum::serve(listener, app(Arc::new(AppState::new())))
        .await
        .expect("server error");
}
