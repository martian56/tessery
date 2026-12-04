DROP INDEX project_remotes_github_repo_idx;
ALTER TABLE project_remotes
    DROP COLUMN github_repo,
    DROP COLUMN github_installation,
    DROP COLUMN linked_by,
    DROP COLUMN last_import_at,
    DROP COLUMN last_import_error;

ALTER TABLE instance_settings
    DROP COLUMN github_app,
    DROP COLUMN github_app_key,
    DROP COLUMN github_webhook_secret;
