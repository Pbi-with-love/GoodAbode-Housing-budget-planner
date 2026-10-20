use std::sync::Arc;

use axum::{
    Json,
    extract::{Query, State},
    http::StatusCode,
};
use serde::Deserialize;
use serde_json::Value;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::HousingSummary,
    state::AppState,
};

#[derive(Debug, Deserialize, ToSchema)]
pub struct HousingQuery {
    pub id: Option<Uuid>,
    pub user_id: Option<Uuid>,
}

#[derive(serde::Serialize, ToSchema)]
pub struct HousingResponse {
    pub options: Vec<HousingSummary>,
}

#[utoipa::path(
    get,
    path = "/api/housing-option",
    tag = "Housing",
    params(
        ("id" = Option<Uuid>, Query, description = "Optional housing option UUID"),
        ("user_id" = Option<Uuid>, Query, description = "Optional user UUID for budget status")
    ),
    responses(
        (status = 200, description = "Housing option summaries", body = HousingResponse),
        (status = 404, description = "Housing option was not found")
    )
)]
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

#[utoipa::path(
    post,
    path = "/api/housing-option",
    tag = "Housing",
    params(("user_id" = Option<Uuid>, Query, description = "Optional user UUID for budget status")),
    request_body(content = serde_json::Value, description = "Housing option with nested location, costs, features, images, and amenities"),
    responses(
        (status = 201, description = "Housing option created", body = HousingResponse),
        (status = 400, description = "Invalid housing option")
    )
)]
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

#[utoipa::path(
    put,
    path = "/api/housing-option",
    tag = "Housing",
    params(("user_id" = Option<Uuid>, Query, description = "Optional user UUID for budget status")),
    request_body(content = serde_json::Value, description = "Complete housing option payload including its id"),
    responses(
        (status = 200, description = "Housing option updated", body = HousingResponse),
        (status = 400, description = "Invalid housing option"),
        (status = 404, description = "Housing option was not found")
    )
)]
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

#[utoipa::path(
    delete,
    path = "/api/housing-option",
    tag = "Housing",
    params(("id" = Uuid, Query, description = "Housing option UUID")),
    responses(
        (status = 204, description = "Housing option deleted"),
        (status = 400, description = "Housing ID is required"),
        (status = 404, description = "Housing option was not found")
    )
)]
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
