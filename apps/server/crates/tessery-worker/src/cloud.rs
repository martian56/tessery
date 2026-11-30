use crate::deploy::Log;
use crate::jobs::Ctx;
use anyhow::{Context, Result, anyhow};
use serde_json::{Map, Value};
use tessery_core::terraform::{credential_vars, exports, output_secret, secret_vars};
use tessery_db::delivery as db;
use tessery_db::types::ReleaseStatus;
use uuid::Uuid;

const PLUGINS_VOLUME: &str = "tessery-terraform:/terraform";

/// Where Terraform keeps state: the instance object storage the API stores assets in.
struct StateStore {
    s3: tessery_cloud::S3,
    bucket: String,
    runner_endpoint: String,
}

fn state_store() -> Result<StateStore> {
    let var = |k: &str| std::env::var(k).ok().map(|v| v.trim().to_owned()).filter(|v| !v.is_empty());
    let endpoint = var("TESSERY_S3_ENDPOINT").ok_or_else(|| {
        anyhow!("cloud environments keep their Terraform state in Tessery's object storage; set TESSERY_S3_ENDPOINT on the worker")
    })?;
    let runner_endpoint = var("TESSERY_RUNNER_S3_ENDPOINT").unwrap_or_else(|| {
        endpoint.replace("://127.0.0.1", "://host.docker.internal").replace("://localhost", "://host.docker.internal")
    });
    Ok(StateStore {
        s3: tessery_cloud::S3 {
            endpoint: endpoint.trim_end_matches('/').to_owned(),
            region: var("TESSERY_S3_REGION").unwrap_or_else(|| "us-east-1".into()),
            access_key: var("TESSERY_S3_ACCESS_KEY").unwrap_or_default(),
            secret: var("TESSERY_S3_SECRET_KEY").unwrap_or_default(),
        },
        bucket: var("TESSERY_S3_BUCKET").unwrap_or_else(|| "tessery".into()),
        runner_endpoint,
    })
}

fn backend(store: &StateStore) -> String {
    let q = |v: &str| serde_json::to_string(v).expect("strings serialize");
    format!(
        "bucket = {}\nregion = {}\naccess_key = {}\nsecret_key = {}\nendpoints = {{ s3 = {} }}\nuse_path_style = true\n\
         skip_credentials_validation = true\nskip_region_validation = true\nskip_requesting_account_id = true\n\
         skip_metadata_api_check = true\nskip_s3_checksum = true\n",
        q(&store.bucket),
        q(&store.s3.region),
        q(&store.s3.access_key),
        q(&store.s3.secret),
        q(&store.runner_endpoint),
    )
}

/// Extra `docker create` arguments for a runner that runs Terraform.
pub(crate) fn runner_args(project: Uuid) -> Vec<String> {
    let mut args = vec!["-e".into(), format!("TESSERY_PROJECT={project}"), "-v".into(), PLUGINS_VOLUME.into()];
    if let Ok(network) = std::env::var("TESSERY_RUNNER_NETWORK")
        && !network.trim().is_empty()
    {
        args.extend(["--network".into(), network.trim().to_owned()]);
    }
    args
}

/// The files a Terraform run needs: credentials and variables to export, and where the state lives.
pub(crate) async fn files(ctx: &Ctx, project: Uuid, env: &str, plan: &Value) -> Result<Vec<(String, Vec<u8>)>> {
    let key = ctx.secret_key.as_ref().ok_or_else(|| anyhow!("TESSERY_SECRET_KEY is not set on the worker"))?;
    let org = tessery_db::servers::org_of_project(&ctx.db, project).await?;
    let connected = tessery_db::integrations::list(&ctx.db, org).await?;
    let mut vars = Vec::new();
    for dir in plan["infra"].as_array().into_iter().flatten().filter_map(Value::as_str) {
        let provider = dir.rsplit('/').next().unwrap_or(dir);
        let name = tessery_cloud::provider(provider).map_or(provider, |p| p.name);
        let account = connected.iter().find(|i| i.provider == provider).ok_or_else(|| {
            anyhow!(
                "{env} places nodes on {name}; connect a {name} account under Integrations so Tessery can create them"
            )
        })?;
        let (_, cipher) = tessery_db::integrations::secret(&ctx.db, org, account.id).await?;
        let fields: Map<String, Value> =
            serde_json::from_slice(&key.decrypt(&cipher)?).context("reading the connected account")?;
        vars.extend(credential_vars(provider, &fields));
    }
    let mut secrets = Vec::new();
    for s in db::secrets(&ctx.db, project, env).await? {
        secrets.push((s.name, String::from_utf8(key.decrypt(&s.cipher)?).context("a stored secret is not UTF-8")?));
    }
    let mut all = secret_vars(&secrets);
    all.extend(vars);

    let store = state_store()?;
    store.s3.ensure_bucket(&store.bucket).await.map_err(|e| anyhow!("preparing the Terraform state bucket: {e}"))?;
    Ok(vec![
        (".tessery/terraform.env".into(), exports(&all).into_bytes()),
        (".tessery/backend.hcl".into(), backend(&store).into_bytes()),
    ])
}

/// Holds the environment's Terraform lock until the returned transaction is dropped.
pub(crate) async fn lock(
    ctx: &Ctx,
    project: Uuid,
    env: &str,
    log: &Log,
) -> Result<sqlx::Transaction<'static, sqlx::Postgres>> {
    let mut tx = ctx.db.begin().await?;
    log.line(format!("Waiting for any other Terraform run on {env} to finish"));
    db::lock_terraform(&mut tx, project, env).await?;
    Ok(tx)
}

/// Saves what Terraform outputs, such as connection strings, as environment secrets.
pub(crate) async fn save_outputs(ctx: &Ctx, project: Uuid, env: &str, outputs: &[Value], log: &Log) -> Result<()> {
    let key = ctx.secret_key.as_ref().ok_or_else(|| anyhow!("TESSERY_SECRET_KEY is not set on the worker"))?;
    let mut saved = Vec::new();
    for o in outputs {
        let (Some(name), Some(value)) = (o["name"].as_str(), o.get("value")) else { continue };
        let Some(secret) = output_secret(name) else {
            log.line(format!("Output {name} has no valid secret name, so it isn't saved"));
            continue;
        };
        let text = value.as_str().map_or_else(|| value.to_string(), str::to_owned);
        db::put_secret(&ctx.db, project, env, &secret, &key.encrypt(text.as_bytes()), true, None).await?;
        saved.push(secret);
    }
    if !saved.is_empty() {
        log.line(format!("Saved as secrets of {env}: {}", saved.join(", ")));
    }
    Ok(())
}

/// Runs `terraform plan` for a release that waits for approval, so the approver sees what applying would change.
pub async fn plan(ctx: &Ctx, release_id: Uuid) -> Result<()> {
    let release = db::get_release(&ctx.db, release_id).await?;
    if release.status != ReleaseStatus::Pending {
        return Ok(());
    }
    let log = Log::start(ctx.db.clone(), Some(release_id));
    log.line(format!("::step::Planning checkpoint {} for {}", release.checkpoint_seq, release.env_key));
    match crate::deploy::run(ctx, &release, &log, crate::deploy::Action::Plan).await {
        Ok(_) => log.line("::step::The plan is saved. Approving the release applies exactly this plan."),
        Err(e) => log.line(format!("::error::{e:#}")),
    }
    log.close().await;
    Ok(())
}
