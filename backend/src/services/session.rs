use uuid::Uuid;

use crate::{error::AppResult, repositories::session::SessionRepository};

#[derive(Clone)]
pub struct SessionService {
    repository: SessionRepository,
}

impl SessionService {
    pub fn new(repository: SessionRepository) -> Self {
        Self { repository }
    }

    /// The user that owns the budget for this deployment.
    pub async fn user_id(&self) -> AppResult<Uuid> {
        Ok(self.repository.ensure_demo_user().await?)
    }
}
