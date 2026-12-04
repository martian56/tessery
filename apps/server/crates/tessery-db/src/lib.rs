pub mod assets;
pub mod audit;
pub mod backups;
pub mod bindings;
pub mod delivery;
pub mod error;
pub mod github;
pub mod integrations;
pub mod metrics;
pub mod notifications;
pub mod orgs;
pub mod projects;
pub mod roles;
pub mod servers;
pub mod settings;
pub mod teams;
pub mod telemetry;
pub mod tokens;
pub mod tokens_password;
pub mod two_factor;
pub mod types;
pub mod updates;
pub mod users;

pub use error::{DbError, DbResult};
pub use sqlx::{PgPool, Postgres, Transaction};

use sqlx::postgres::PgPoolOptions;
use std::time::Duration;

pub static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!("./migrations");

pub async fn connect(url: &str, max_connections: u32) -> Result<PgPool, sqlx::Error> {
    PgPoolOptions::new().max_connections(max_connections).acquire_timeout(Duration::from_secs(5)).connect(url).await
}

pub async fn migrate(pool: &PgPool) -> Result<(), sqlx::migrate::MigrateError> {
    MIGRATOR.run(pool).await
}

/// Reverts every applied migration newer than `target`, newest first.
pub async fn revert(pool: &PgPool, target: i64) -> Result<(), sqlx::migrate::MigrateError> {
    MIGRATOR.undo(pool, target).await
}

/// The newest migration this build knows.
pub fn latest_migration() -> i64 {
    MIGRATOR.iter().map(|m| m.version).max().unwrap_or(0)
}
