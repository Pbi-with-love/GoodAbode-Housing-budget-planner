use serde_json::Value;
use uuid::Uuid;

use crate::models::LocationDraft;

pub fn parse_create(body: &Value) -> Result<LocationDraft, String> {
    parse_location(body)
}

pub fn parse_update(body: &Value) -> Result<LocationDraft, String> {
    parse_location(body)
}

fn parse_location(body: &Value) -> Result<LocationDraft, String> {
    let latitude = parse_number(body.get("latitude"), "Latitude")?;
    let longitude = parse_number(body.get("longitude"), "Longitude")?;
    if !(-90.0..=90.0).contains(&latitude) {
        return Err("Latitude is outside the valid range.".to_string());
    }
    if !(-180.0..=180.0).contains(&longitude) {
        return Err("Longitude is outside the valid range.".to_string());
    }
    Ok(LocationDraft {
        address: parse_text(body.get("address"), "Address")?,
        city: parse_text(body.get("city"), "City")?,
        postal_code: parse_text(body.get("postal_code"), "Postal code")?,
        country: parse_text(body.get("country"), "Country")?,
        latitude,
        longitude,
    })
}

fn parse_text(value: Option<&Value>, label: &str) -> Result<String, String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_string)
        .ok_or_else(|| format!("{label} is required."))
}

fn parse_number(value: Option<&Value>, label: &str) -> Result<f64, String> {
    let value = value.ok_or_else(|| format!("{label} is required."))?;
    let number = match value {
        Value::Number(number) => number.as_f64(),
        Value::String(text) => text.trim().parse().ok(),
        _ => None,
    }
    .ok_or_else(|| format!("{label} must be a number."))?;
    if number.is_finite() {
        Ok(number)
    } else {
        Err(format!("{label} must be a number."))
    }
}

pub fn parse_id(value: &str) -> Result<Uuid, String> {
    Uuid::parse_str(value).map_err(|_| "Location ID must be a valid UUID.".to_string())
}
