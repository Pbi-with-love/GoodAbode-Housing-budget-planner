use std::sync::Arc;

use axum::{
    Json,
    extract::{Query, State},
};
use serde::Deserialize;
use serde_json::Value;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::Budget,
    state::AppState,
};

#[derive(Debug, Deserialize, ToSchema)]
pub struct BudgetQuery {
    pub user_id: Uuid,
}

#[derive(serde::Serialize, ToSchema)]
pub struct BudgetResponse {
    pub budget: Option<Budget>,
}

#[utoipa::path(
    get,
    path = "/api/budget",
    tag = "Budget",
    params(("user_id" = Uuid, Query, description = "User UUID")),
    responses((status = 200, description = "The user's budget or null", body = BudgetResponse))
)]
pub async fn get_monthly_budget(
    State(state): State<Arc<AppState>>,
    Query(query): Query<BudgetQuery>,
) -> AppResult<Json<BudgetResponse>> {
    Ok(Json(BudgetResponse {
        budget: state.budget.get(query.user_id).await?,
    }))
}

#[utoipa::path(
    put,
    path = "/api/budget",
    tag = "Budget",
    request_body(content = serde_json::Value, description = "Object containing user_id and amount", example = json!({ "user_id": "11111111-1111-1111-1111-111111111111", "amount": 1500 })),
    responses(
        (status = 200, description = "Budget created or updated", body = crate::models::Budget),
        (status = 400, description = "Invalid budget request")
    )
)]
pub async fn upsert_monthly_budget(
    State(state): State<Arc<AppState>>,
    Json(body): Json<Value>,
) -> AppResult<Json<Budget>> {
    Ok(Json(state.budget.upsert(&body).await?))
}

#[utoipa::path(
    delete,
    path = "/api/budget",
    tag = "Budget",
    request_body(content = serde_json::Value, description = "Object containing user_id", example = json!({ "user_id": "11111111-1111-1111-1111-111111111111" })),
    responses(
        (status = 204, description = "Budget deleted"),
        (status = 404, description = "Budget was not found")
    )
)]
pub async fn delete_monthly_budget(
    State(state): State<Arc<AppState>>,
    Json(body): Json<Value>,
) -> AppResult<axum::http::StatusCode> {
    if state.budget.delete(&body).await? {
        Ok(axum::http::StatusCode::NO_CONTENT)
    } else {
        Err(AppError::not_found("Budget was not found for this user."))
    }
}
