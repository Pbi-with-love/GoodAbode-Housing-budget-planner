use sqlx::PgPool;

use crate::{
    repositories::{budget::BudgetRepository, housing::HousingRepository},
    services::{budget::BudgetService, housing::HousingService},
};

#[derive(Clone)]
pub struct AppState {
    pub(crate) budget: BudgetService,
    pub(crate) housing: HousingService,
}

impl AppState {
    pub fn new(pool: PgPool) -> Self {
        let budget_repository = BudgetRepository::new(pool.clone());
        let housing_repository = HousingRepository::new(pool);
        let budget_service = BudgetService::new(budget_repository);

        Self {
            budget: budget_service.clone(),
            housing: HousingService::new(budget_service, housing_repository),
        }
    }
}
