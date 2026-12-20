-- Which releases this instance updates to: only stable ones, or pre-releases too.
ALTER TABLE instance_settings
    ADD COLUMN update_channel text NOT NULL DEFAULT 'stable' CHECK (update_channel IN ('stable', 'prerelease'));
