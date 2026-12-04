DROP TABLE alert_rules;
DROP TABLE metric_samples;

ALTER TABLE instance_settings DROP COLUMN metrics_retention_days;
