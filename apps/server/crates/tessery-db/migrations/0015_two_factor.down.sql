ALTER TABLE organizations DROP COLUMN require_two_factor;

DROP TABLE recovery_codes;

ALTER TABLE users
    DROP COLUMN totp_secret,
    DROP COLUMN two_factor_enabled_at,
    DROP COLUMN totp_last_step;
