use uuid::Uuid;

use super::{AmenityDraft, HousingImageDraft, LocationDraft};

#[derive(Debug, Clone, PartialEq)]
pub struct HousingDraft {
    pub id: Option<Uuid>,
    pub location: LocationDraft,
    pub name: String,
    pub rent: f64,
    pub utilities: f64,
    pub internet: f64,
    pub bedrooms: i32,
    pub bathrooms: i32,
    pub size_m2: f64,
    pub description: Option<String>,
    pub images: Vec<HousingImageDraft>,
    pub amenities: Vec<AmenityDraft>,
    pub housing_type: String,
}
