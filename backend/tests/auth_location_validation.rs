use backend::validation::{
    location::parse_create,
    session::{validate_credentials, validate_registration},
};
use serde_json::json;

#[test]
fn normalizes_registration_name_and_email() {
    let (name, email, password) = validate_registration(
        "  Ada Lovelace  ".to_string(),
        " ADA@example.com ".to_string(),
        "a-secure-password".to_string(),
    )
    .unwrap();

    assert_eq!(name, "Ada Lovelace");
    assert_eq!(email, "ada@example.com");
    assert_eq!(password, "a-secure-password");
}

#[test]
fn rejects_invalid_registration_and_login_credentials() {
    assert!(
        validate_registration(
            " ".to_string(),
            "ada@example.com".to_string(),
            "a-secure-password".to_string(),
        )
        .is_err()
    );
    assert!(
        validate_registration(
            "Ada".to_string(),
            "not-an-email".to_string(),
            "a-secure-password".to_string(),
        )
        .is_err()
    );
    assert!(validate_credentials("ada@example.com".to_string(), "short".to_string()).is_err());
}

#[test]
fn validates_location_payload_and_coordinate_ranges() {
    let location = parse_create(&json!({
        "address": "1 Main Street",
        "city": "Tampere",
        "postal_code": "33100",
        "country": "Finland",
        "latitude": 61.4978,
        "longitude": 23.761
    }))
    .unwrap();

    assert_eq!(location.city, "Tampere");
    assert_eq!(location.latitude, 61.4978);

    let invalid = json!({
        "address": "1 Main Street",
        "city": "Tampere",
        "postal_code": "33100",
        "country": "Finland",
        "latitude": 91,
        "longitude": 23.761
    });
    assert_eq!(
        parse_create(&invalid).unwrap_err(),
        "Latitude is outside the valid range."
    );
}
