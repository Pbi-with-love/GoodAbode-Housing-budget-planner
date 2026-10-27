//! Backend HTTP API entry point.

use std::{str::FromStr, sync::Arc};

use sqlx::{
    Connection,
    postgres::{PgConnectOptions, PgPoolOptions},
};

use backend::{config::Config, routes::app, state::AppState};

#[tokio::main]
async fn main() {
    let config = Config::from_env().expect("failed to load backend configuration");
    // Transaction pooling may assign a different database session between
    // transactions. Disable SQLx's cache for app queries and migrate via a
    // direct or session-mode connection when DATABASE_URL is transaction pooled.
    let connect_options = PgConnectOptions::from_str(&config.database_url)
        .expect("invalid DATABASE_URL")
        .statement_cache_capacity(0);
    let migration_url = config
        .database_migration_url
        .as_deref()
        .unwrap_or(&config.database_url);
    let mut migration_options = PgConnectOptions::from_str(migration_url)
        .expect("invalid DATABASE_MIGRATION_URL or DATABASE_URL");
    if config.database_migration_url.is_none()
        && migration_options
            .get_host()
            .ends_with(".pooler.supabase.com")
        && migration_options.get_port() == 6543
    {
        // Supavisor's 6543 endpoint is transaction-pooled; use its session
        // endpoint for migrations, preserving the rest of the connection URL.
        migration_options = migration_options.port(5432);
    }
    let mut migration_connection = sqlx::PgConnection::connect_with(&migration_options)
        .await
        .expect("failed to connect for database migrations");
    sqlx::migrate!("./migrations")
        .run(&mut migration_connection)
        .await
        .expect("failed to run database migrations");

    let pool = PgPoolOptions::new()
        .max_connections(config.database_max_connections)
        .connect_with(connect_options)
        .await
        .expect("failed to connect to PostgreSQL");

    let listener = tokio::net::TcpListener::bind(&config.bind_address)
        .await
        .expect("failed to bind the API address");

    println!("Backend listening on http://{}", config.bind_address);

    axum::serve(listener, app(Arc::new(AppState::new(pool))))
        .await
        .expect("server error");
}
