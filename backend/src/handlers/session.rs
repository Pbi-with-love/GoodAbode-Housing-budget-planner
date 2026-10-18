use std::sync::Arc;

use axum::{Json, extract::State};
use serde::Serialize;
use uuid::Uuid;

use crate::{error::AppResult, state::AppState};

#[derive(Serialize)]
pub struct SessionResponse {
    pub user_id: Uuid,
}

/// The frontend calls this once on load and sends `user_id` with every budget
/// request. Replaced by a real login flow later.
pub async fn get_session(State(state): State<Arc<AppState>>) -> AppResult<Json<SessionResponse>> {
    Ok(Json(SessionResponse {
        user_id: state.session.user_id().await?,
    }))
}
