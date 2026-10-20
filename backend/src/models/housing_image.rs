use serde::Serialize;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
pub struct HousingImage {
    pub id: Uuid,
    pub housing_id: Uuid,
    pub image_url: String,
    pub display_order: i32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct HousingImageDraft {
    pub image_url: String,
    pub display_order: i32,
}
