use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier};
use password_hash::{SaltString, rand_core::OsRng};
use rand_core::RngCore;
use serde::Serialize;
use sha2::{Digest, Sha256};
use utoipa::ToSchema;

use crate::{
    error::{AppError, AppResult},
    models::User,
    repositories::session::SessionRepository,
    validation::session::{validate_credentials, validate_registration},
};

#[derive(Debug, Serialize, ToSchema)]
pub struct AuthSession {
    pub user: User,
    pub access_token: String,
    pub token_type: &'static str,
    pub expires_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Clone)]
pub struct SessionService {
    repository: SessionRepository,
}

impl SessionService {
    pub fn new(repository: SessionRepository) -> Self {
        Self { repository }
    }

    pub async fn register(
        &self,
        name: String,
        email: String,
        password: String,
    ) -> AppResult<AuthSession> {
        let (name, email, password) =
            validate_registration(name, email, password).map_err(AppError::bad_request)?;
        let password_hash = Self::hash_password(password).await?;
        let user = match self
            .repository
            .create_user(&name, &email, &password_hash)
            .await
        {
            Ok(user) => user,
            Err(sqlx::Error::Database(error)) if error.code().as_deref() == Some("23505") => {
                return Err(AppError::bad_request(
                    "An account with this email already exists.",
                ));
            }
            Err(error) => return Err(error.into()),
        };
        self.issue_session(user).await
    }

    pub async fn login(&self, email: String, password: String) -> AppResult<AuthSession> {
        let (email, password) =
            validate_credentials(email, password).map_err(AppError::bad_request)?;
        let credentials = self
            .repository
            .user_credentials(&email)
            .await?
            .ok_or_else(|| AppError::bad_request("Email or password is incorrect."))?;
        let password_hash = credentials.password_hash.clone();
        let password = password.to_owned();
        tokio::task::spawn_blocking(move || {
            let parsed_hash = PasswordHash::new(&password_hash)
                .map_err(|_| AppError::bad_request("Email or password is incorrect."))?;
            Argon2::default()
                .verify_password(password.as_bytes(), &parsed_hash)
                .map_err(|_| AppError::bad_request("Email or password is incorrect."))
        })
        .await
        .map_err(|_| AppError::internal("Password verification failed."))??;
        self.issue_session(credentials.into_user()).await
    }

    pub async fn authenticate(&self, token: &str) -> AppResult<User> {
        let token_hash = Self::hash_token(token);
        self.repository
            .user_for_token(&token_hash)
            .await?
            .ok_or_else(|| AppError::not_found("Session was not found or has expired."))
    }

    pub async fn logout(&self, token: &str) -> AppResult<bool> {
        Ok(self
            .repository
            .delete_session(&Self::hash_token(token))
            .await?)
    }

    async fn issue_session(&self, user: User) -> AppResult<AuthSession> {
        let mut token_bytes = [0_u8; 64];
        rand_core::OsRng
            .try_fill_bytes(&mut token_bytes)
            .map_err(|_| AppError::internal("Unable to generate a session token."))?;
        let token: String = token_bytes
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        let expires_at = self
            .repository
            .create_session(user.id, &Self::hash_token(&token))
            .await?;
        Ok(AuthSession {
            user,
            access_token: token,
            token_type: "Bearer",
            expires_at,
        })
    }

    async fn hash_password(password: String) -> AppResult<String> {
        tokio::task::spawn_blocking(move || {
            let salt = SaltString::generate(&mut OsRng);
            Argon2::default()
                .hash_password(password.as_bytes(), &salt)
                .map(|hash| hash.to_string())
                .map_err(|_| AppError::internal("Unable to secure password."))
        })
        .await
        .map_err(|_| AppError::internal("Password hashing failed."))?
    }

    fn hash_token(token: &str) -> String {
        format!("{:x}", Sha256::digest(token.as_bytes()))
    }
}
