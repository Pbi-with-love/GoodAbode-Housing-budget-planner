use std::sync::Arc;

use axum::{
    Json,
    extract::{Query, State},
};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::Budget,
    state::AppState,
};

#[derive(Debug, Deserialize)]
pub struct BudgetQuery {
    pub user_id: Uuid,
}

#[derive(serde::Serialize)]
pub struct BudgetResponse {
    pub budget: Option<Budget>,
}

pub async fn get_monthly_budget(
    State(state): State<Arc<AppState>>,
    Query(query): Query<BudgetQuery>,
) -> AppResult<Json<BudgetResponse>> {
    Ok(Json(BudgetResponse {
        budget: state.budget.get(query.user_id).await?,
    }))
}

pub async fn upsert_monthly_budget(
    State(state): State<Arc<AppState>>,
    Json(body): Json<Value>,
) -> AppResult<Json<Budget>> {
    Ok(Json(state.budget.upsert(&body).await?))
}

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
