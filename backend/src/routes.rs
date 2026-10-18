use std::sync::Arc;

use axum::{Router, routing::get};

use crate::{
    handlers::{
        budget::{delete_monthly_budget, get_monthly_budget, upsert_monthly_budget},
        housing::{
            create_housing_option, delete_housing_option, get_housing_option, update_housing_option,
        },
        session::get_session,
    },
    state::AppState,
};

pub fn app(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/api/session", get(get_session))
        .route(
            "/api/budget",
            get(get_monthly_budget)
                .put(upsert_monthly_budget)
                .delete(delete_monthly_budget),
        )
        .route(
            "/api/housing-option",
            get(get_housing_option)
                .post(create_housing_option)
                .put(update_housing_option)
                .delete(delete_housing_option),
        )
        .with_state(state)
}
