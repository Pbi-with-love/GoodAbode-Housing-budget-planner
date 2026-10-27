use sqlx::{FromRow, PgPool, Postgres, Transaction, postgres::PgArguments, query::QueryAs};
use uuid::Uuid;

use crate::models::{Amenity, HousingDraft, HousingImage, HousingOption, Location};

#[derive(Debug, FromRow)]
struct HousingRow {
    id: Uuid,
    location_id: Uuid,
    name: String,
    rent: f64,
    utilities: f64,
    internet: f64,
    bedrooms: i32,
    bathrooms: i32,
    size_m2: f64,
    description: Option<String>,
    housing_type: String,
    address: String,
    city: String,
    postal_code: String,
    country: String,
    latitude: f64,
    longitude: f64,
}

#[derive(Debug, FromRow)]
struct AmenityRow {
    id: Uuid,
    name: String,
}

#[derive(Debug, FromRow)]
struct HousingImageRow {
    id: Uuid,
    housing_id: Uuid,
    image_url: String,
    display_order: i32,
}

impl HousingRow {
    fn into_option(self, images: Vec<HousingImage>, amenities: Vec<Amenity>) -> HousingOption {
        HousingOption {
            id: self.id,
            location: Location {
                id: self.location_id,
                address: self.address,
                city: self.city,
                postal_code: self.postal_code,
                country: self.country,
                latitude: self.latitude,
                longitude: self.longitude,
            },
            name: self.name,
            rent: self.rent,
            utilities: self.utilities,
            internet: self.internet,
            bedrooms: self.bedrooms,
            bathrooms: self.bathrooms,
            size_m2: self.size_m2,
            description: self.description,
            housing_type: self.housing_type,
            images,
            amenities,
        }
    }
}

#[derive(Clone)]
pub struct HousingRepository {
    pool: PgPool,
}

impl HousingRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub async fn list(&self) -> Result<Vec<HousingOption>, sqlx::Error> {
        let rows = self
            .base_query()
            .bind(Option::<Uuid>::None)
            .fetch_all(&self.pool)
            .await?;
        self.load_options(rows).await
    }

    pub async fn get(&self, id: Uuid) -> Result<Option<HousingOption>, sqlx::Error> {
        let row = self
            .base_query()
            .bind(id)
            .fetch_optional(&self.pool)
            .await?;
        match row {
            Some(row) => Ok(Some(self.load_option(row).await?)),
            None => Ok(None),
        }
    }

    pub async fn create(&self, draft: &HousingDraft) -> Result<HousingOption, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let housing_id = Uuid::new_v4();
        let location_id = self
            .insert_location(&mut transaction, &draft.location)
            .await?;
        self.insert_housing(&mut transaction, housing_id, location_id, draft)
            .await?;
        self.replace_related(&mut transaction, housing_id, draft)
            .await?;
        transaction.commit().await?;
        self.get(housing_id).await?.ok_or(sqlx::Error::RowNotFound)
    }

    pub async fn update(&self, draft: &HousingDraft) -> Result<Option<HousingOption>, sqlx::Error> {
        let housing_id = draft
            .id
            .expect("validated housing updates always have an id");
        let mut transaction = self.pool.begin().await?;
        let location_id = sqlx::query_scalar::<_, Uuid>(
            "SELECT location_id FROM housing_options WHERE id = $1 FOR UPDATE",
        )
        .persistent(false)
        .bind(housing_id)
        .fetch_optional(&mut *transaction)
        .await?;
        let Some(location_id) = location_id else {
            return Ok(None);
        };

        sqlx::query(
            "UPDATE locations SET address = $1, city = $2, postal_code = $3,
             country = $4, latitude = $5::numeric, longitude = $6::numeric,
             updated_at = NOW() WHERE id = $7",
        )
        .persistent(false)
        .bind(&draft.location.address)
        .bind(&draft.location.city)
        .bind(&draft.location.postal_code)
        .bind(&draft.location.country)
        .bind(draft.location.latitude)
        .bind(draft.location.longitude)
        .bind(location_id)
        .execute(&mut *transaction)
        .await?;

        sqlx::query(
            "UPDATE housing_options SET name = $1, rent = $2::numeric, utilities = $3::numeric,
             internet = $4::numeric, bedrooms = $5, bathrooms = $6, size_m2 = $7::numeric,
             description = $8, housing_type = $9, updated_at = NOW() WHERE id = $10",
        )
        .persistent(false)
        .bind(&draft.name)
        .bind(draft.rent)
        .bind(draft.utilities)
        .bind(draft.internet)
        .bind(draft.bedrooms)
        .bind(draft.bathrooms)
        .bind(draft.size_m2)
        .bind(&draft.description)
        .bind(&draft.housing_type)
        .bind(housing_id)
        .execute(&mut *transaction)
        .await?;

        self.replace_related(&mut transaction, housing_id, draft)
            .await?;
        transaction.commit().await?;
        self.get(housing_id).await
    }

    pub async fn delete(&self, id: Uuid) -> Result<bool, sqlx::Error> {
        let result = sqlx::query("DELETE FROM housing_options WHERE id = $1")
            .persistent(false)
            .bind(id)
            .execute(&self.pool)
            .await?;
        Ok(result.rows_affected() == 1)
    }

    fn base_query(&self) -> QueryAs<'_, Postgres, HousingRow, PgArguments> {
        sqlx::query_as(
            "SELECT h.id, h.location_id, h.name, h.rent::double precision AS rent,
                    h.utilities::double precision AS utilities,
                    h.internet::double precision AS internet, h.bedrooms, h.bathrooms,
                    h.size_m2::double precision AS size_m2, h.description, h.housing_type,
                    l.address, l.city, l.postal_code, l.country,
                    l.latitude::double precision AS latitude,
                    l.longitude::double precision AS longitude
             FROM housing_options h
             JOIN locations l ON l.id = h.location_id
             WHERE ($1::uuid IS NULL OR h.id = $1)
             ORDER BY h.created_at DESC",
        )
        .persistent(false)
    }

    async fn load_options(&self, rows: Vec<HousingRow>) -> Result<Vec<HousingOption>, sqlx::Error> {
        let mut options = Vec::with_capacity(rows.len());
        for row in rows {
            options.push(self.load_option(row).await?);
        }
        Ok(options)
    }

    async fn load_option(&self, row: HousingRow) -> Result<HousingOption, sqlx::Error> {
        let images = sqlx::query_as::<_, HousingImageRow>(
            "SELECT id, housing_id, image_url, display_order
             FROM housing_images WHERE housing_id = $1 ORDER BY display_order, id",
        )
        .persistent(false)
        .bind(row.id)
        .fetch_all(&self.pool)
        .await?
        .into_iter()
        .map(|image| HousingImage {
            id: image.id,
            housing_id: image.housing_id,
            image_url: image.image_url,
            display_order: image.display_order,
        })
        .collect();
        let amenities = sqlx::query_as::<_, AmenityRow>(
            "SELECT a.id, a.name FROM amenities a
             JOIN housing_amenities ha ON ha.amenity_id = a.id
             WHERE ha.housing_id = $1 ORDER BY a.name",
        )
        .persistent(false)
        .bind(row.id)
        .fetch_all(&self.pool)
        .await?
        .into_iter()
        .map(|row| Amenity {
            id: row.id,
            name: row.name,
        })
        .collect();
        Ok(row.into_option(images, amenities))
    }

    async fn insert_location(
        &self,
        transaction: &mut Transaction<'_, Postgres>,
        location: &crate::models::LocationDraft,
    ) -> Result<Uuid, sqlx::Error> {
        let id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO locations (id, address, city, postal_code, country, latitude, longitude)
             VALUES ($1, $2, $3, $4, $5, $6::numeric, $7::numeric)",
        )
        .persistent(false)
        .bind(id)
        .bind(&location.address)
        .bind(&location.city)
        .bind(&location.postal_code)
        .bind(&location.country)
        .bind(location.latitude)
        .bind(location.longitude)
        .execute(&mut **transaction)
        .await?;
        Ok(id)
    }

    async fn insert_housing(
        &self,
        transaction: &mut Transaction<'_, Postgres>,
        housing_id: Uuid,
        location_id: Uuid,
        draft: &HousingDraft,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            "INSERT INTO housing_options
             (id, location_id, name, rent, utilities, internet, bedrooms, bathrooms, size_m2, description, housing_type)
             VALUES ($1, $2, $3, $4::numeric, $5::numeric, $6::numeric, $7, $8, $9::numeric, $10, $11)",
        )
        .persistent(false)
        .bind(housing_id)
        .bind(location_id)
        .bind(&draft.name)
        .bind(draft.rent)
        .bind(draft.utilities)
        .bind(draft.internet)
        .bind(draft.bedrooms)
        .bind(draft.bathrooms)
        .bind(draft.size_m2)
        .bind(&draft.description)
        .bind(&draft.housing_type)
        .execute(&mut **transaction)
        .await?;
        Ok(())
    }

    async fn replace_related(
        &self,
        transaction: &mut Transaction<'_, Postgres>,
        housing_id: Uuid,
        draft: &HousingDraft,
    ) -> Result<(), sqlx::Error> {
        sqlx::query("DELETE FROM housing_images WHERE housing_id = $1")
            .persistent(false)
            .bind(housing_id)
            .execute(&mut **transaction)
            .await?;
        for image in &draft.images {
            sqlx::query(
                "INSERT INTO housing_images (id, housing_id, image_url, display_order)
                 VALUES ($1, $2, $3, $4)",
            )
            .persistent(false)
            .bind(Uuid::new_v4())
            .bind(housing_id)
            .bind(&image.image_url)
            .bind(image.display_order)
            .execute(&mut **transaction)
            .await?;
        }

        sqlx::query("DELETE FROM housing_amenities WHERE housing_id = $1")
            .persistent(false)
            .bind(housing_id)
            .execute(&mut **transaction)
            .await?;
        for amenity in &draft.amenities {
            let amenity_id = sqlx::query_scalar::<_, Uuid>(
                "INSERT INTO amenities (id, name) VALUES ($1, $2)
                 ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id",
            )
            .persistent(false)
            .bind(Uuid::new_v4())
            .bind(&amenity.name)
            .fetch_one(&mut **transaction)
            .await?;
            sqlx::query("INSERT INTO housing_amenities (housing_id, amenity_id) VALUES ($1, $2)")
                .persistent(false)
                .bind(housing_id)
                .bind(amenity_id)
                .execute(&mut **transaction)
                .await?;
        }
        Ok(())
    }
}
