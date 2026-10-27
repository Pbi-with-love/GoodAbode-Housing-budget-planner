use serde::Serialize;
use utoipa::ToSchema;
use uuid::Uuid;

use super::{Amenity, HousingImage, Location};

#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
pub struct HousingOption {
    pub id: Uuid,
    pub location: Location,
    pub name: String,
    pub rent: f64,
    pub utilities: f64,
    pub internet: f64,
    pub bedrooms: i32,
    pub bathrooms: i32,
    pub size_m2: f64,
    pub description: Option<String>,
    pub images: Vec<HousingImage>,
    pub amenities: Vec<Amenity>,
    pub housing_type: String,
}

impl HousingOption {
    pub fn total(&self) -> f64 {
        round_to_cents(self.rent + self.utilities + self.internet)
    }
}

fn round_to_cents(amount: f64) -> f64 {
    (amount * 100.0).round() / 100.0
}
