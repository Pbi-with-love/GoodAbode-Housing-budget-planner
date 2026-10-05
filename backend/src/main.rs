//! Backend HTTP API entry point.

use std::sync::Arc;

use sqlx::postgres::PgPoolOptions;

use backend::{config::Config, routes::app, state::AppState};

#[tokio::main]
async fn main() {
    let config = Config::from_env().expect("failed to load backend configuration");
    let pool = PgPoolOptions::new()
        .max_connections(config.database_max_connections)
        .connect(&config.database_url)
        .await
        .expect("failed to connect to PostgreSQL");

    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .expect("failed to run database migrations");

    let listener = tokio::net::TcpListener::bind(&config.bind_address)
        .await
        .expect("failed to bind the API address");

    println!("Backend listening on http://{}", config.bind_address);

    axum::serve(listener, app(Arc::new(AppState::new(pool))))
        .await
        .expect("server error");
}
