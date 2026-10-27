use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::models::{Location, LocationDraft};

#[derive(Debug, FromRow)]
struct LocationRow {
    id: Uuid,
    address: String,
    city: String,
    postal_code: String,
    country: String,
    latitude: f64,
    longitude: f64,
}

impl From<LocationRow> for Location {
    fn from(row: LocationRow) -> Self {
        Self {
            id: row.id,
            address: row.address,
            city: row.city,
            postal_code: row.postal_code,
            country: row.country,
            latitude: row.latitude,
            longitude: row.longitude,
        }
    }
}

#[derive(Clone)]
pub struct LocationRepository {
    pool: PgPool,
}

impl LocationRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list(&self) -> Result<Vec<Location>, sqlx::Error> {
        Ok(sqlx::query_as::<_, LocationRow>(
            "SELECT id, address, city, postal_code, country,
                    latitude::double precision AS latitude,
                    longitude::double precision AS longitude
             FROM locations ORDER BY created_at DESC, id",
        )
        .persistent(false)
        .fetch_all(&self.pool)
        .await?
        .into_iter()
        .map(Into::into)
        .collect())
    }

    pub async fn get(&self, id: Uuid) -> Result<Option<Location>, sqlx::Error> {
        sqlx::query_as::<_, LocationRow>(
            "SELECT id, address, city, postal_code, country,
                    latitude::double precision AS latitude,
                    longitude::double precision AS longitude
             FROM locations WHERE id = $1",
        )
        .persistent(false)
        .bind(id)
        .fetch_optional(&self.pool)
        .await
        .map(|row| row.map(Into::into))
    }

    pub async fn create(&self, draft: &LocationDraft) -> Result<Location, sqlx::Error> {
        let id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO locations (id, address, city, postal_code, country, latitude, longitude)
             VALUES ($1, $2, $3, $4, $5, $6::numeric, $7::numeric)",
        )
        .persistent(false)
        .bind(id)
        .bind(&draft.address)
        .bind(&draft.city)
        .bind(&draft.postal_code)
        .bind(&draft.country)
        .bind(draft.latitude)
        .bind(draft.longitude)
        .execute(&self.pool)
        .await?;
        self.get(id).await?.ok_or(sqlx::Error::RowNotFound)
    }

    pub async fn update(
        &self,
        id: Uuid,
        draft: &LocationDraft,
    ) -> Result<Option<Location>, sqlx::Error> {
        let result = sqlx::query(
            "UPDATE locations SET address = $1, city = $2, postal_code = $3, country = $4,
             latitude = $5::numeric, longitude = $6::numeric, updated_at = NOW() WHERE id = $7",
        )
        .persistent(false)
        .bind(&draft.address)
        .bind(&draft.city)
        .bind(&draft.postal_code)
        .bind(&draft.country)
        .bind(draft.latitude)
        .bind(draft.longitude)
        .bind(id)
        .execute(&self.pool)
        .await?;
        if result.rows_affected() == 0 {
            return Ok(None);
        }
        self.get(id).await
    }

    pub async fn delete(&self, id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query("DELETE FROM locations WHERE id = $1")
            .persistent(false)
            .bind(id)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected() == 1)
    }
}
