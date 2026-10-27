use std::sync::Arc;

use crate::{
    error::{AppError, AppResult},
    handlers::session::bearer_token,
    models::Budget,
    state::AppState,
};
use axum::{Json, extract::State, http::HeaderMap};
use serde_json::Value;
use utoipa::ToSchema;

#[derive(serde::Serialize, ToSchema)]
pub struct BudgetResponse {
    pub budget: Option<Budget>,
}

#[utoipa::path(
    get,
    path = "/api/budget",
    tag = "Budget",
    security(("bearer_auth" = [])),
    responses(
        (status = 200, description = "The authenticated user's budget or null", body = BudgetResponse),
        (status = 400, description = "Bearer token is missing or malformed"),
        (status = 404, description = "Session was not found or has expired")
    )
)]
pub async fn get_monthly_budget(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> AppResult<Json<BudgetResponse>> {
    let user = state.session.authenticate(bearer_token(&headers)?).await?;
    Ok(Json(BudgetResponse {
        budget: state.budget.get(user.id).await?,
    }))
}

#[utoipa::path(
    put,
    path = "/api/budget",
    tag = "Budget",
    security(("bearer_auth" = [])),
    request_body(content = serde_json::Value, description = "Object containing the monthly amount", example = json!({ "amount": 1500 })),
    responses(
        (status = 200, description = "Budget created or updated", body = crate::models::Budget),
        (status = 400, description = "Invalid amount or bearer token"),
        (status = 404, description = "Session was not found or has expired")
    )
)]
pub async fn upsert_monthly_budget(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> AppResult<Json<Budget>> {
    let user = state.session.authenticate(bearer_token(&headers)?).await?;
    Ok(Json(
        state.budget.upsert(user.id, body.get("amount")).await?,
    ))
}

#[utoipa::path(
    delete,
    path = "/api/budget",
    tag = "Budget",
    security(("bearer_auth" = [])),
    responses(
        (status = 204, description = "Budget deleted"),
        (status = 400, description = "Bearer token is missing or malformed"),
        (status = 404, description = "Session was not found or has expired")
    )
)]
pub async fn delete_monthly_budget(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> AppResult<axum::http::StatusCode> {
    let user = state.session.authenticate(bearer_token(&headers)?).await?;
    if state.budget.delete(user.id).await? {
        Ok(axum::http::StatusCode::NO_CONTENT)
    } else {
        Err(AppError::not_found("Budget was not found for this user."))
    }
}
