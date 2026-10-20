use serde_json::Value;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::Location,
    repositories::location::LocationRepository,
    validation::location::{parse_create, parse_update},
};

#[derive(Clone)]
pub struct LocationService {
    repository: LocationRepository,
}

impl LocationService {
    pub fn new(repository: LocationRepository) -> Self {
        Self { repository }
    }

    pub async fn list(&self) -> AppResult<Vec<Location>> {
        Ok(self.repository.list().await?)
    }

    pub async fn get(&self, id: Uuid) -> AppResult<Location> {
        self.repository
            .get(id)
            .await?
            .ok_or_else(|| AppError::not_found("Location was not found."))
    }

    pub async fn create(&self, body: &Value) -> AppResult<Location> {
        let draft = parse_create(body).map_err(AppError::bad_request)?;
        Ok(self.repository.create(&draft).await?)
    }

    pub async fn update(&self, id: Uuid, body: &Value) -> AppResult<Location> {
        let draft = parse_update(body).map_err(AppError::bad_request)?;
        self.repository
            .update(id, &draft)
            .await?
            .ok_or_else(|| AppError::not_found("Location was not found."))
    }

    pub async fn delete(&self, id: Uuid) -> AppResult<bool> {
        match self.repository.delete(id).await {
            Ok(deleted) => Ok(deleted),
            Err(sqlx::Error::Database(error)) if error.code().as_deref() == Some("23503") => {
                Err(AppError::bad_request(
                    "Location is referenced by a housing option and cannot be deleted.",
                ))
            }
            Err(error) => Err(error.into()),
        }
    }
}
