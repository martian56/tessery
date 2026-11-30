use serde_json::{Map, Value};

/// The Terraform variables a connected cloud account fills in, named as the generated `variables.tf` declares them.
pub fn credential_vars(provider: &str, fields: &Map<String, Value>) -> Vec<(String, String)> {
    let get = |k: &str| fields.get(k).and_then(Value::as_str).filter(|v| !v.is_empty()).map(str::to_owned);
    let pairs: &[(&str, &str)] = match provider {
        "digitalocean" => {
            &[("token", "do_token"), ("spacesAccessId", "spaces_access_id"), ("spacesSecretKey", "spaces_secret_key")]
        }
        "hetzner" => &[("token", "hcloud_token")],
        "aws" => &[("accessKeyId", "aws_access_key"), ("secretAccessKey", "aws_secret_key")],
        "gcp" => &[("serviceAccount", "credentials")],
        "azure" => &[
            ("tenantId", "tenant_id"),
            ("clientId", "client_id"),
            ("clientSecret", "client_secret"),
            ("subscriptionId", "subscription_id"),
        ],
        _ => &[],
    };
    let mut out: Vec<(String, String)> =
        pairs.iter().filter_map(|(field, var)| get(field).map(|v| (format!("TF_VAR_{var}"), v))).collect();
    if provider == "gcp"
        && let Some(project) = get("serviceAccount")
            .and_then(|json| serde_json::from_str::<Value>(&json).ok())
            .and_then(|v| v["project_id"].as_str().map(str::to_owned))
    {
        out.push(("TF_VAR_project".into(), project));
    }
    out
}

/// Every environment secret is also offered to Terraform under its lowercase name, so `SSH_PUBLIC_KEY` fills
/// `var.ssh_public_key`. Terraform ignores the ones no configuration declares.
pub fn secret_vars(secrets: &[(String, String)]) -> Vec<(String, String)> {
    secrets.iter().map(|(name, value)| (format!("TF_VAR_{}", name.to_ascii_lowercase()), value.clone())).collect()
}

/// The environment secret a Terraform output is saved as: `orders_db_uri` becomes `ORDERS_DB_URI`.
pub fn output_secret(name: &str) -> Option<String> {
    let upper: String = name.chars().map(|c| if c == '-' { '_' } else { c.to_ascii_uppercase() }).collect();
    let valid = upper.len() <= 128
        && upper.chars().next().is_some_and(|c| c.is_ascii_uppercase() || c == '_')
        && upper.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_');
    valid.then_some(upper)
}

/// Shell lines that export each pair, quoted so values with spaces, quotes or newlines survive.
pub fn exports(vars: &[(String, String)]) -> String {
    vars.iter().map(|(k, v)| format!("export {k}='{}'\n", v.replace('\'', "'\\''"))).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn fields(v: Value) -> Map<String, Value> {
        v.as_object().cloned().unwrap()
    }

    #[test]
    fn maps_each_provider_to_its_variables() {
        let vars = credential_vars("digitalocean", &fields(json!({ "token": "dop_v1_x", "spacesAccessId": "" })));
        assert_eq!(vars, vec![("TF_VAR_do_token".to_owned(), "dop_v1_x".to_owned())]);
        let vars = credential_vars(
            "aws",
            &fields(json!({ "accessKeyId": "AKIA", "secretAccessKey": "s", "region": "eu-west-1" })),
        );
        assert_eq!(
            vars.iter().map(|(k, _)| k.as_str()).collect::<Vec<_>>(),
            ["TF_VAR_aws_access_key", "TF_VAR_aws_secret_key"]
        );
        assert_eq!(credential_vars("vultr", &fields(json!({ "token": "x" }))), vec![]);
    }

    #[test]
    fn takes_the_gcp_project_from_the_service_account() {
        let key = json!({ "type": "service_account", "project_id": "shop-prod" }).to_string();
        let vars = credential_vars("gcp", &fields(json!({ "serviceAccount": key })));
        assert!(vars.contains(&("TF_VAR_project".to_owned(), "shop-prod".to_owned())));
        assert!(vars.iter().any(|(k, v)| k == "TF_VAR_credentials" && v.contains("service_account")));
    }

    #[test]
    fn offers_secrets_under_their_lowercase_name() {
        let vars = secret_vars(&[("SSH_PUBLIC_KEY".into(), "ssh-ed25519 AAAA".into())]);
        assert_eq!(vars, vec![("TF_VAR_ssh_public_key".to_owned(), "ssh-ed25519 AAAA".to_owned())]);
    }

    #[test]
    fn names_output_secrets_like_other_secrets() {
        assert_eq!(output_secret("orders_db_uri").as_deref(), Some("ORDERS_DB_URI"));
        assert_eq!(output_secret("api-url").as_deref(), Some("API_URL"));
        assert_eq!(output_secret("9lives"), None);
        assert_eq!(output_secret("bad.name"), None);
    }

    #[test]
    fn quotes_values_for_the_shell() {
        assert_eq!(exports(&[("A".into(), "it's\nfine".into())]), "export A='it'\\''s\nfine'\n");
    }
}
