use serde_json::Value;
use uuid::Uuid;

use crate::models::{
    AmenityDraft, HousingDraft, HousingImageDraft, LocationDraft, MAX_MONTHLY_BUDGET,
};

pub fn parse_create(body: &Value) -> Result<HousingDraft, String> {
    parse_draft(body, None)
}

pub fn parse_update(body: &Value) -> Result<HousingDraft, String> {
    let id = parse_uuid(body.get("id"), "Housing ID")?;
    parse_draft(body, Some(id))
}

fn parse_draft(body: &Value, id: Option<Uuid>) -> Result<HousingDraft, String> {
    let location = body
        .get("location")
        .ok_or_else(|| "Location is required.".to_string())?;

    Ok(HousingDraft {
        id,
        location: LocationDraft {
            address: parse_text(location.get("address"), "Address")?,
            city: parse_text(location.get("city"), "City")?,
            postal_code: parse_text(location.get("postal_code"), "Postal code")?,
            country: parse_text(location.get("country"), "Country")?,
            latitude: parse_coordinate(location.get("latitude"), "Latitude", -90.0, 90.0)?,
            longitude: parse_coordinate(location.get("longitude"), "Longitude", -180.0, 180.0)?,
        },
        name: parse_text(body.get("name"), "Name")?,
        rent: parse_cost(body.get("rent"), "Rent", true)?,
        utilities: parse_cost(body.get("utilities"), "Utilities", false)?,
        internet: parse_cost(body.get("internet"), "Internet", false)?,
        bedrooms: parse_integer(body.get("bedrooms"), "Bedrooms")?,
        bathrooms: parse_integer(body.get("bathrooms"), "Bathrooms")?,
        size_m2: parse_positive_number(body.get("size_m2"), "Size")?,
        description: parse_optional_text(body.get("description"))?,
        images: parse_string_array(body.get("images"), "Images")?
            .into_iter()
            .enumerate()
            .map(|(display_order, image_url)| HousingImageDraft {
                image_url,
                display_order: display_order as i32,
            })
            .collect(),
        amenities: parse_string_array(body.get("amenities"), "Amenities")?
            .into_iter()
            .map(|name| AmenityDraft { name })
            .collect(),
        housing_type: parse_housing_type(body.get("housing_type"))?,
    })
}

fn parse_uuid(value: Option<&Value>, label: &str) -> Result<Uuid, String> {
    let text = value
        .and_then(Value::as_str)
        .ok_or_else(|| format!("{label} is required."))?;
    Uuid::parse_str(text.trim()).map_err(|_| format!("{label} must be a valid UUID."))
}

fn parse_text(value: Option<&Value>, label: &str) -> Result<String, String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_string)
        .ok_or_else(|| format!("{label} is required."))
}

const HOUSING_TYPES: [&str; 4] = [
    "studio",
    "private_apartment",
    "shared_apartment",
    "family_apartment",
];

fn parse_housing_type(value: Option<&Value>) -> Result<String, String> {
    let text = parse_text(value, "Housing type")?;
    if HOUSING_TYPES.contains(&text.as_str()) {
        Ok(text)
    } else {
        Err("Housing type must be one of: studio, private_apartment, shared_apartment, family_apartment.".to_string())
    }
}

fn parse_optional_text(value: Option<&Value>) -> Result<Option<String>, String> {
    match value {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(text)) => {
            Ok(Some(text.trim().to_string()).filter(|text| !text.is_empty()))
        }
        Some(_) => Err("Description must be text.".to_string()),
    }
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

fn parse_cost(value: Option<&Value>, label: &str, required: bool) -> Result<f64, String> {
    if value.is_none() && !required {
        return Ok(0.0);
    }
    let number = parse_number(value, label)?;
    if number < 0.0 || (required && number == 0.0) {
        return Err(format!("{label} must be greater than 0."));
    }
    if number > MAX_MONTHLY_BUDGET {
        return Err(format!("{label} must be at most {MAX_MONTHLY_BUDGET:.0}."));
    }
    Ok(round_to_cents(number))
}

fn parse_positive_number(value: Option<&Value>, label: &str) -> Result<f64, String> {
    let number = parse_number(value, label)?;
    if number <= 0.0 {
        return Err(format!("{label} must be greater than 0."));
    }
    Ok(round_to_cents(number))
}

fn parse_coordinate(value: Option<&Value>, label: &str, min: f64, max: f64) -> Result<f64, String> {
    let number = parse_number(value, label)?;
    if !(min..=max).contains(&number) {
        return Err(format!("{label} is outside the valid range."));
    }
    Ok(number)
}

fn parse_integer(value: Option<&Value>, label: &str) -> Result<i32, String> {
    let number = parse_number(value, label)?;
    if number < 0.0 || number.fract() != 0.0 || number > i32::MAX as f64 {
        return Err(format!("{label} must be a non-negative integer."));
    }
    Ok(number as i32)
}

fn parse_string_array(value: Option<&Value>, label: &str) -> Result<Vec<String>, String> {
    let Some(value) = value else {
        return Ok(Vec::new());
    };
    let values = value
        .as_array()
        .ok_or_else(|| format!("{label} must be an array."))?;
    values
        .iter()
        .map(|value| parse_text(Some(value), &format!("{label} item")))
        .collect()
}

fn round_to_cents(amount: f64) -> f64 {
    (amount * 100.0).round() / 100.0
}
