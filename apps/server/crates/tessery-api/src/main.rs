use anyhow::Context;
use std::net::SocketAddr;
use tessery_api::config::Config;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    if std::env::args().nth(1).as_deref() == Some("rotate-key") {
        return tessery_api::rotate::run_command().await;
    }
    if std::env::args().nth(1).as_deref() == Some("migrate-down") {
        return migrate_down().await;
    }
    let config = Config::from_env()?;
    init_tracing(config.log_json);
    let bind = config.bind;
    let state = tessery_api::connect(config).await?;
    tokio::spawn(tessery_api::metrics::run(state.clone()));
    let listener = tokio::net::TcpListener::bind(bind).await.with_context(|| format!("binding {bind}"))?;
    tracing::info!(%bind, "tessery-server listening");
    axum::serve(listener, tessery_api::app(state).into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    tracing::info!("tessery-server stopped");
    Ok(())
}

async fn migrate_down() -> anyhow::Result<()> {
    let target: i64 = std::env::args()
        .nth(2)
        .and_then(|v| v.parse().ok())
        .context("usage: tessery-server migrate-down <migration>, for example: migrate-down 19")?;
    let url = std::env::var("TESSERY_DATABASE_URL").context("TESSERY_DATABASE_URL is not set")?;
    let db = tessery_db::connect(&url, 1).await.context("connecting to Postgres")?;
    let applied: i64 = sqlx::query_scalar("SELECT COALESCE(max(version), 0) FROM _sqlx_migrations WHERE success")
        .fetch_one(&db)
        .await
        .context("reading the applied migrations")?;
    if applied <= target {
        println!("The database is at migration {applied}, nothing to revert.");
        return Ok(());
    }
    tessery_db::revert(&db, target).await.context("reverting migrations")?;
    println!("Reverted the migrations after {target}, the database is at migration {target} now.");
    Ok(())
}

fn init_tracing(json: bool) {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info,tower_http=info,sqlx=warn"));
    if json {
        tracing_subscriber::fmt().with_env_filter(filter).json().init();
    } else {
        tracing_subscriber::fmt().with_env_filter(filter).init();
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut s) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            s.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! { _ = ctrl_c => {}, _ = terminate => {} }
}
