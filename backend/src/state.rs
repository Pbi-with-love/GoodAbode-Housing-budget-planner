use sqlx::PgPool;

use crate::{
    repositories::{
        budget::BudgetRepository, housing::HousingRepository, session::SessionRepository,
    },
    services::{budget::BudgetService, housing::HousingService, session::SessionService},
};

#[derive(Clone)]
pub struct AppState {
    pub(crate) budget: BudgetService,
    pub(crate) housing: HousingService,
    pub(crate) session: SessionService,
}

impl AppState {
    pub fn new(pool: PgPool) -> Self {
        let budget_repository = BudgetRepository::new(pool.clone());
        let housing_repository = HousingRepository::new(pool.clone());
        let budget_service = BudgetService::new(budget_repository);
        let session_service = SessionService::new(SessionRepository::new(pool));

        Self {
            budget: budget_service.clone(),
            housing: HousingService::new(budget_service, housing_repository),
            session: session_service,
        }
    }
}
