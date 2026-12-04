use sqlx::{Connection, PgConnection, PgPool};
use tessery_db::{MIGRATOR, latest_migration, migrate, revert};
use uuid::Uuid;

async fn fresh_db() -> (PgPool, String) {
    let admin_url = std::env::var("TESSERY_TEST_DATABASE_URL")
        .unwrap_or_else(|_| "postgres://tessery:tessery@127.0.0.1:15432/tessery".to_owned());
    let name = format!(
        "tessery_test_{}_{}",
        time::OffsetDateTime::now_utc().unix_timestamp(),
        &Uuid::new_v4().simple().to_string()[..12]
    );
    let mut admin = PgConnection::connect(&admin_url).await.unwrap();
    sqlx::raw_sql(sqlx::AssertSqlSafe(format!("CREATE DATABASE {name}"))).execute(&mut admin).await.unwrap();
    let base = admin_url.rsplit_once('/').unwrap().0;
    (PgPool::connect(&format!("{base}/{name}")).await.unwrap(), name)
}

async fn tables(db: &PgPool) -> Vec<String> {
    sqlx::query_scalar(
        "SELECT table_name::text FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> '_sqlx_migrations' ORDER BY 1",
    )
    .fetch_all(db)
    .await
    .unwrap()
}

#[test]
fn every_migration_can_be_reverted() {
    let ups: Vec<i64> = MIGRATOR.iter().filter(|m| m.migration_type.is_up_migration()).map(|m| m.version).collect();
    let downs: Vec<i64> = MIGRATOR.iter().filter(|m| m.migration_type.is_down_migration()).map(|m| m.version).collect();
    assert_eq!(ups, downs, "every migration needs a .down.sql next to its .up.sql");
}

#[tokio::test]
async fn migrations_go_down_and_up_again() {
    let (db, _) = fresh_db().await;
    migrate(&db).await.unwrap();
    let all = tables(&db).await;

    revert(&db, 0).await.unwrap();
    assert!(tables(&db).await.is_empty());
    let types: i64 = sqlx::query_scalar("SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typtype = 'e'")
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(types, 0);

    migrate(&db).await.unwrap();
    assert_eq!(tables(&db).await, all);
}

#[tokio::test]
async fn reverting_keeps_releases_that_were_running() {
    let (db, _) = fresh_db().await;
    migrate(&db).await.unwrap();
    let user: Uuid = sqlx::query_scalar("INSERT INTO users (email, name) VALUES ('a@example.com', 'A') RETURNING id")
        .fetch_one(&db)
        .await
        .unwrap();
    let org: Uuid = sqlx::query_scalar(
        "INSERT INTO organizations (slug, name, created_by) VALUES ('acme', 'Acme', $1) RETURNING id",
    )
    .bind(user)
    .fetch_one(&db)
    .await
    .unwrap();
    let project: Uuid = sqlx::query_scalar(
        "INSERT INTO projects (org_id, slug, name, doc) VALUES ($1, 'shop', 'Shop', '{}') RETURNING id",
    )
    .bind(org)
    .fetch_one(&db)
    .await
    .unwrap();
    let checkpoint: Uuid = sqlx::query_scalar(
        "INSERT INTO checkpoints (project_id, seq, name, version, commit_sha, file_count) VALUES ($1, 1, 'first', 1, 'abc', 1) RETURNING id",
    )
    .bind(project)
    .fetch_one(&db)
    .await
    .unwrap();
    for (env, status) in [("dev", "deploying"), ("prod", "released")] {
        sqlx::query(
            "INSERT INTO releases (project_id, env_key, checkpoint_id, status) VALUES ($1, $2, $3, $4::release_status)",
        )
        .bind(project)
        .bind(env)
        .bind(checkpoint)
        .bind(status)
        .execute(&db)
        .await
        .unwrap();
    }

    revert(&db, 3).await.unwrap();
    let statuses: Vec<(String, String)> =
        sqlx::query_as("SELECT env_key, status::text FROM releases ORDER BY env_key").fetch_all(&db).await.unwrap();
    assert_eq!(statuses, [("dev".into(), "cancelled".into()), ("prod".into(), "released".into())]);

    migrate(&db).await.unwrap();
    let applied: i64 = sqlx::query_scalar("SELECT max(version) FROM _sqlx_migrations").fetch_one(&db).await.unwrap();
    assert_eq!(applied, latest_migration());
}
