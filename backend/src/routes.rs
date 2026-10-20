use std::sync::Arc;

use axum::{
    Router,
    routing::{get, post},
};
use utoipa::OpenApi;
use utoipa_swagger_ui::SwaggerUi;

use crate::{
    handlers::{
        budget::{delete_monthly_budget, get_monthly_budget, upsert_monthly_budget},
        housing::{
            create_housing_option, delete_housing_option, get_housing_option, update_housing_option,
        },
        location::{
            create_location, delete_location, get_location, list_locations, update_location,
        },
        session::{get_session, login, logout, register},
    },
    state::AppState,
};

#[derive(OpenApi)]
#[openapi(
    info(
        title = "Housing Budget API",
        version = "1.0.0",
        description = "API for housing, locations, budgets, and user sessions"
    ),
    paths(
        crate::handlers::session::register,
        crate::handlers::session::login,
        crate::handlers::session::logout,
        crate::handlers::session::get_session,
        crate::handlers::location::list_locations,
        crate::handlers::location::get_location,
        crate::handlers::location::create_location,
        crate::handlers::location::update_location,
        crate::handlers::location::delete_location,
        crate::handlers::budget::get_monthly_budget,
        crate::handlers::budget::upsert_monthly_budget,
        crate::handlers::budget::delete_monthly_budget,
        crate::handlers::housing::get_housing_option,
        crate::handlers::housing::create_housing_option,
        crate::handlers::housing::update_housing_option,
        crate::handlers::housing::delete_housing_option
    ),
    components(schemas(
        crate::models::User,
        crate::services::session::AuthSession,
        crate::handlers::session::RegistrationRequest,
        crate::handlers::session::LoginRequest,
        crate::models::Location,
        crate::handlers::location::LocationRequest,
        crate::models::Budget,
        crate::models::BudgetStatus,
        crate::handlers::budget::BudgetQuery,
        crate::handlers::budget::BudgetResponse,
        crate::models::HousingOption,
        crate::models::HousingSummary,
        crate::models::Amenity,
        crate::models::HousingImage,
        crate::handlers::housing::HousingQuery,
        crate::handlers::housing::HousingResponse
    )),
    modifiers(&SecurityAddon),
    tags(
        (name = "Authentication", description = "Account registration and bearer-token sessions"),
        (name = "Locations", description = "Create, read, update, and delete locations"),
        (name = "Budget", description = "Read, update, and delete monthly user budgets"),
        (name = "Housing", description = "Manage housing options and their summaries")
    )
)]
pub struct ApiDoc;

struct SecurityAddon;

impl utoipa::Modify for SecurityAddon {
    fn modify(&self, openapi: &mut utoipa::openapi::OpenApi) {
        if let Some(components) = openapi.components.as_mut() {
            components.add_security_scheme(
                "bearer_auth",
                utoipa::openapi::security::SecurityScheme::Http(
                    utoipa::openapi::security::Http::new(
                        utoipa::openapi::security::HttpAuthScheme::Bearer,
                    ),
                ),
            );
        }
    }
}

pub fn app(state: Arc<AppState>) -> Router {
    Router::new()
        .merge(SwaggerUi::new("/swagger-ui").url("/api-doc/openapi.json", ApiDoc::openapi()))
        .route("/api/auth/register", post(register))
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/session", get(get_session))
        .route("/api/locations", get(list_locations).post(create_location))
        .route(
            "/api/locations/{id}",
            get(get_location)
                .put(update_location)
                .delete(delete_location),
        )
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
