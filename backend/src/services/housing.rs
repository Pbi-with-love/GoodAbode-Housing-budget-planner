use serde_json::Value;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    models::{HousingOption, HousingSummary},
    repositories::housing::HousingRepository,
    services::budget::BudgetService,
    validation::housing::{parse_create, parse_update},
};

#[derive(Clone)]
pub struct HousingService {
    budget_service: BudgetService,
    repository: HousingRepository,
}

impl HousingService {
    pub fn new(budget_service: BudgetService, repository: HousingRepository) -> Self {
        Self {
            budget_service,
            repository,
        }
    }

    pub async fn list(&self, user_id: Option<Uuid>) -> AppResult<Vec<HousingSummary>> {
        let budget = self.get_budget(user_id).await?;
        let options = self.repository.list().await?;
        Ok(options
            .into_iter()
            .map(|option| summarize(budget, option))
            .collect())
    }

    pub async fn get(&self, id: Uuid, user_id: Option<Uuid>) -> AppResult<HousingSummary> {
        let option = self
            .repository
            .get(id)
            .await?
            .ok_or_else(|| AppError::not_found("Housing option was not found."))?;
        Ok(summarize(self.get_budget(user_id).await?, option))
    }

    pub async fn create(&self, body: &Value, user_id: Option<Uuid>) -> AppResult<HousingSummary> {
        let draft = parse_create(body).map_err(AppError::bad_request)?;
        let option = self.repository.create(&draft).await?;
        Ok(summarize(self.get_budget(user_id).await?, option))
    }

    pub async fn update(&self, body: &Value, user_id: Option<Uuid>) -> AppResult<HousingSummary> {
        let draft = parse_update(body).map_err(AppError::bad_request)?;
        let option = self
            .repository
            .update(&draft)
            .await?
            .ok_or_else(|| AppError::not_found("Housing option was not found."))?;
        Ok(summarize(self.get_budget(user_id).await?, option))
    }

    pub async fn delete(&self, id: Uuid) -> AppResult<bool> {
        Ok(self.repository.delete(id).await?)
    }

    async fn get_budget(&self, user_id: Option<Uuid>) -> AppResult<Option<f64>> {
        match user_id {
            Some(user_id) => self.budget_service.amount_for(user_id).await,
            None => Ok(None),
        }
    }
}

fn summarize(budget: Option<f64>, option: HousingOption) -> HousingSummary {
    crate::models::housing_summary::summarize(budget, option)
}
