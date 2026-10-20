use serde::Deserialize;

#[derive(Debug, Deserialize)]
pub struct Credentials {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct Registration {
    pub name: String,
    pub email: String,
    pub password: String,
}

pub fn validate_credentials(email: String, password: String) -> Result<(String, String), String> {
    let email = validate_email(email)?;
    validate_password(&password)?;
    Ok((email, password))
}

pub fn validate_registration(
    name: String,
    email: String,
    password: String,
) -> Result<(String, String, String), String> {
    let name = name.trim().to_string();
    if name.is_empty() || name.len() > 100 {
        return Err("Name must contain between 1 and 100 characters.".to_string());
    }
    let email = validate_email(email)?;
    validate_password(&password)?;
    Ok((name, email, password))
}

fn validate_email(email: String) -> Result<String, String> {
    let email = email.trim().to_ascii_lowercase();
    if email.len() > 254 || !email.contains('@') || email.starts_with('@') || email.ends_with('@') {
        return Err("Email address is invalid.".to_string());
    }
    Ok(email)
}

fn validate_password(password: &str) -> Result<(), String> {
    if !(8..=128).contains(&password.len()) {
        return Err("Password must contain between 8 and 128 characters.".to_string());
    }
    Ok(())
}
