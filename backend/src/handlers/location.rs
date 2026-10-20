use std::sync::Arc;

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use serde_json::Value;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::Location,
    state::AppState,
};

#[derive(Debug, ToSchema)]
pub struct LocationRequest {
    pub address: String,
    pub city: String,
    pub postal_code: String,
    pub country: String,
    pub latitude: f64,
    pub longitude: f64,
}

#[utoipa::path(
    get,
    path = "/api/locations",
    tag = "Locations",
    responses((status = 200, description = "Locations ordered newest first", body = [Location]))
)]
pub async fn list_locations(State(state): State<Arc<AppState>>) -> AppResult<Json<Vec<Location>>> {
    Ok(Json(state.location.list().await?))
}

#[utoipa::path(
    get,
    path = "/api/locations/{id}",
    tag = "Locations",
    params(("id" = Uuid, Path, description = "Location UUID")),
    responses(
        (status = 200, description = "Location found", body = Location),
        (status = 404, description = "Location was not found")
    )
)]
pub async fn get_location(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Location>> {
    Ok(Json(state.location.get(id).await?))
}

#[utoipa::path(
    post,
    path = "/api/locations",
    tag = "Locations",
    request_body = LocationRequest,
    responses(
        (status = 201, description = "Location created", body = Location),
        (status = 400, description = "Invalid location details")
    )
)]
pub async fn create_location(
    State(state): State<Arc<AppState>>,
    Json(body): Json<Value>,
) -> AppResult<(StatusCode, Json<Location>)> {
    Ok((
        StatusCode::CREATED,
        Json(state.location.create(&body).await?),
    ))
}

#[utoipa::path(
    put,
    path = "/api/locations/{id}",
    tag = "Locations",
    params(("id" = Uuid, Path, description = "Location UUID")),
    request_body = LocationRequest,
    responses(
        (status = 200, description = "Location updated", body = Location),
        (status = 400, description = "Invalid location details"),
        (status = 404, description = "Location was not found")
    )
)]
pub async fn update_location(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
    Json(body): Json<Value>,
) -> AppResult<Json<Location>> {
    Ok(Json(state.location.update(id, &body).await?))
}

#[utoipa::path(
    delete,
    path = "/api/locations/{id}",
    tag = "Locations",
    params(("id" = Uuid, Path, description = "Location UUID")),
    responses(
        (status = 204, description = "Location deleted"),
        (status = 400, description = "Location is referenced by housing"),
        (status = 404, description = "Location was not found")
    )
)]
pub async fn delete_location(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> AppResult<StatusCode> {
    if state.location.delete(id).await? {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(AppError::not_found("Location was not found."))
    }
}
