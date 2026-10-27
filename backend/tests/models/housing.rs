use backend::{
    models::{
        Amenity, BudgetStatus, HousingImage, HousingOption, Location, housing_summary::summarize,
    },
    validation::housing::{parse_create, parse_update},
};
use serde_json::json;
use uuid::Uuid;

const HOUSING_ID: &str = "22222222-2222-2222-2222-222222222222";

fn valid_payload() -> serde_json::Value {
    json!({
        "name": "Kaleva apartment",
        "location": {
            "address": "Kalevantie 1",
            "city": "Tampere",
            "postal_code": "33100",
            "country": "Finland",
            "latitude": 61.4978,
            "longitude": 23.7610
        },
        "rent": 850,
        "utilities": 60.5,
        "internet": "19.99",
        "bedrooms": 2,
        "bathrooms": 1,
        "size_m2": 54.5,
        "description": "Bright apartment near the city centre.",
        "images": ["https://example.com/home.jpg"],
        "amenities": ["sauna", "balcony"],
        "housing_type": "studio"
    })
}

fn option() -> HousingOption {
    HousingOption {
        id: Uuid::parse_str(HOUSING_ID).unwrap(),
        location: Location {
            id: Uuid::new_v4(),
            address: "Kalevantie 1".into(),
            city: "Tampere".into(),
            postal_code: "33100".into(),
            country: "Finland".into(),
            latitude: 61.4978,
            longitude: 23.761,
        },
        name: "Kaleva apartment".into(),
        rent: 850.0,
        utilities: 60.5,
        internet: 19.99,
        bedrooms: 2,
        bathrooms: 1,
        size_m2: 54.5,
        description: Some("Bright apartment near the city centre.".into()),
        housing_type: "studio".into(),
        images: vec![HousingImage {
            id: Uuid::new_v4(),
            housing_id: Uuid::parse_str(HOUSING_ID).unwrap(),
            image_url: "https://example.com/home.jpg".into(),
            display_order: 0,
        }],
        amenities: vec![
            Amenity {
                id: Uuid::new_v4(),
                name: "sauna".into(),
            },
            Amenity {
                id: Uuid::new_v4(),
                name: "balcony".into(),
            },
        ],
    }
}

#[test]
fn validates_a_complete_real_estate_create_request() {
    let draft = parse_create(&valid_payload()).unwrap();
    assert_eq!(draft.name, "Kaleva apartment");
    assert_eq!(draft.rent, 850.0);
    assert_eq!(draft.internet, 19.99);
    assert_eq!(draft.bedrooms, 2);
    assert_eq!(draft.size_m2, 54.5);
    assert_eq!(draft.housing_type, "studio");
    assert_eq!(draft.images.len(), 1);
    assert_eq!(
        draft
            .amenities
            .iter()
            .map(|amenity| amenity.name.as_str())
            .collect::<Vec<_>>(),
        vec!["sauna", "balcony"]
    );
    assert!(draft.id.is_none());
}

#[test]
fn validates_update_requires_a_housing_id() {
    let mut payload = valid_payload();
    payload["id"] = json!(HOUSING_ID);
    assert_eq!(
        parse_update(&payload).unwrap().id,
        Some(Uuid::parse_str(HOUSING_ID).unwrap())
    );
    assert!(parse_update(&valid_payload()).is_err());
}

#[test]
fn rejects_a_housing_type_not_supported_by_the_database() {
    let mut payload = valid_payload();
    payload["housing_type"] = json!("private-apartment");
    assert_eq!(
        parse_create(&payload).unwrap_err(),
        "Housing type must be one of: studio, private_apartment, shared_apartment, family_apartment."
    );
}

#[test]
fn rejects_invalid_real_estate_fields() {
    let mut payload = valid_payload();
    payload["location"]["latitude"] = json!(100);
    assert_eq!(
        parse_create(&payload).unwrap_err(),
        "Latitude is outside the valid range."
    );

    let mut payload = valid_payload();
    payload["bedrooms"] = json!(-1);
    assert_eq!(
        parse_create(&payload).unwrap_err(),
        "Bedrooms must be a non-negative integer."
    );
}

#[test]
fn calculates_total_and_budget_status() {
    let summary = summarize(Some(1000.0), option());
    assert_eq!(summary.total, 930.49);
    assert_eq!(summary.status, BudgetStatus::Within);
    assert_eq!(summary.remaining, Some(69.51));
    assert_eq!(summary.over_by, None);
}
