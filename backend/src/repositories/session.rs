use sqlx::PgPool;
use uuid::Uuid;

/// Temporary stand-in for authentication. The schema already has a `users`
/// table, but there is no registration or login yet, so the app needs one
/// stable account to scope budgets to. This inserts that single row on demand
/// and never changes the schema.
const DEMO_USER_ID: Uuid = Uuid::from_u128(0x0000_0000_0000_4000_8000_0000_0000_0001);
const DEMO_USER_NAME: &str = "Demo user";
const DEMO_USER_EMAIL: &str = "demo@goodcode.local";

#[derive(Clone)]
pub struct SessionRepository {
    pool: PgPool,
}

impl SessionRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Returns the demo user's id, creating the row the first time it is asked
    /// for. Concurrent callers are safe: the insert is a no-op once the row
    /// exists and the statement still returns the id.
    pub async fn ensure_demo_user(&self) -> Result<Uuid, sqlx::Error> {
        sqlx::query_scalar::<_, Uuid>(
            "INSERT INTO users (id, name, email, password_hash)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (id) DO UPDATE SET updated_at = users.updated_at
             RETURNING id",
        )
        .bind(DEMO_USER_ID)
        .bind(DEMO_USER_NAME)
        .bind(DEMO_USER_EMAIL)
        .bind("")
        .fetch_one(&self.pool)
        .await
    }
}
