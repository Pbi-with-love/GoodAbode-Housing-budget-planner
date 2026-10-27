use std::sync::Arc;

use axum::{
    Json,
    extract::{Request, State},
    http::{HeaderMap, StatusCode, header::AUTHORIZATION},
};
use serde::Deserialize;
use utoipa::ToSchema;

use crate::{
    error::{AppError, AppResult},
    models::User,
    state::AppState,
};

#[derive(Debug, Deserialize, ToSchema)]
pub struct RegistrationRequest {
    pub name: String,
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

pub(crate) fn bearer_token(headers: &HeaderMap) -> AppResult<&str> {
    headers
        .get(AUTHORIZATION)
        .and_then(|header| header.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .filter(|token| !token.is_empty())
        .ok_or_else(|| AppError::bad_request("A bearer token is required."))
}

#[utoipa::path(
    post,
    path = "/api/auth/register",
    tag = "Authentication",
    request_body = RegistrationRequest,
    responses(
        (status = 201, description = "Account created and session issued", body = crate::services::session::AuthSession),
        (status = 400, description = "Invalid registration details or email already registered")
    )
)]
pub async fn register(
    State(state): State<Arc<AppState>>,
    Json(body): Json<RegistrationRequest>,
) -> AppResult<(StatusCode, Json<crate::services::session::AuthSession>)> {
    let session = state
        .session
        .register(body.name, body.email, body.password)
        .await?;
    Ok((StatusCode::CREATED, Json(session)))
}

#[utoipa::path(
    post,
    path = "/api/auth/login",
    tag = "Authentication",
    request_body = LoginRequest,
    responses(
        (status = 200, description = "Credentials accepted and session issued", body = crate::services::session::AuthSession),
        (status = 400, description = "Invalid credentials")
    )
)]
pub async fn login(
    State(state): State<Arc<AppState>>,
    Json(body): Json<LoginRequest>,
) -> AppResult<Json<crate::services::session::AuthSession>> {
    Ok(Json(state.session.login(body.email, body.password).await?))
}

#[utoipa::path(
    post,
    path = "/api/auth/logout",
    tag = "Authentication",
    security(("bearer_auth" = [])),
    responses(
        (status = 204, description = "Session revoked"),
        (status = 400, description = "Bearer token is missing or malformed"),
        (status = 404, description = "Session was not found or has expired")
    )
)]
pub async fn logout(State(state): State<Arc<AppState>>, request: Request) -> AppResult<StatusCode> {
    let token = bearer_token(request.headers())?;
    if state.session.logout(token).await? {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(AppError::not_found("Session was not found or has expired."))
    }
}

#[utoipa::path(
    get,
    path = "/api/session",
    tag = "Authentication",
    security(("bearer_auth" = [])),
    responses(
        (status = 200, description = "Authenticated user", body = User),
        (status = 400, description = "Bearer token is missing or malformed"),
        (status = 404, description = "Session was not found or has expired")
    )
)]
pub async fn get_session(
    State(state): State<Arc<AppState>>,
    request: Request,
) -> AppResult<Json<User>> {
    Ok(Json(
        state
            .session
            .authenticate(bearer_token(request.headers())?)
            .await?,
    ))
}
