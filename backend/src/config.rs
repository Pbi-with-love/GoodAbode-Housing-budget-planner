use std::{env, num::ParseIntError};

use thiserror::Error;

#[derive(Debug, Clone)]
pub struct Config {
    pub database_url: String,
    pub database_migration_url: Option<String>,
    pub database_max_connections: u32,
    pub bind_address: String,
}

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("DATABASE_URL is required")]
    MissingDatabaseUrl,
    #[error("DATABASE_MAX_CONNECTIONS must be a positive integer: {0}")]
    InvalidMaxConnections(#[from] ParseIntError),
}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        dotenvy::dotenv().ok();

        let database_url = env::var("DATABASE_URL").map_err(|_| ConfigError::MissingDatabaseUrl)?;
        let database_migration_url = env::var("DATABASE_MIGRATION_URL")
            .ok()
            .filter(|url| !url.trim().is_empty());
        let database_max_connections = env::var("DATABASE_MAX_CONNECTIONS")
            .unwrap_or_else(|_| "5".to_string())
            .parse()?;
        let bind_address = env::var("BIND_ADDRESS").unwrap_or_else(|_| "127.0.0.1:3000".into());

        Ok(Self {
            database_url,
            database_migration_url,
            database_max_connections,
            bind_address,
        })
    }
}
