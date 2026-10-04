use std::sync::Arc;

use axum::{
    Json,
    extract::{Query, State},
    http::StatusCode,
};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::HousingSummary,
    state::AppState,
};

#[derive(Debug, Deserialize)]
pub struct HousingQuery {
    pub id: Option<Uuid>,
    pub user_id: Option<Uuid>,
}

#[derive(serde::Serialize)]
pub struct HousingResponse {
    pub options: Vec<HousingSummary>,
}

pub async fn get_housing_option(
    State(state): State<Arc<AppState>>,
    Query(query): Query<HousingQuery>,
) -> AppResult<Json<HousingResponse>> {
    let options = match query.id {
        Some(id) => vec![state.housing.get(id, query.user_id).await?],
        None => state.housing.list(query.user_id).await?,
    };
    Ok(Json(HousingResponse { options }))
}

pub async fn create_housing_option(
    State(state): State<Arc<AppState>>,
    Query(query): Query<HousingQuery>,
    Json(body): Json<Value>,
) -> AppResult<(StatusCode, Json<HousingResponse>)> {
    let option = state.housing.create(&body, query.user_id).await?;
    Ok((
        StatusCode::CREATED,
        Json(HousingResponse {
            options: vec![option],
        }),
    ))
}

pub async fn update_housing_option(
    State(state): State<Arc<AppState>>,
    Query(query): Query<HousingQuery>,
    Json(body): Json<Value>,
) -> AppResult<Json<HousingResponse>> {
    let option = state.housing.update(&body, query.user_id).await?;
    Ok(Json(HousingResponse {
        options: vec![option],
    }))
}

pub async fn delete_housing_option(
    State(state): State<Arc<AppState>>,
    Query(query): Query<HousingQuery>,
) -> AppResult<StatusCode> {
    let id = query
        .id
        .ok_or_else(|| AppError::bad_request("Housing ID is required."))?;
    if state.housing.delete(id).await? {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(AppError::not_found("Housing option was not found."))
    }
}
