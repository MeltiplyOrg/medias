-- meltiply-release-phase: expand

CREATE INDEX IF NOT EXISTS idx_asset_objects_org_resident_bytes
    ON asset_objects(org_id) INCLUDE (bytes, reserved_bytes)
    WHERE status <> 'deleted';

CREATE INDEX IF NOT EXISTS idx_distributions_org_publish_budget_updated
    ON distributions(org_id, updated_at, id)
    WHERE status IN (
        'queued', 'processing', 'awaiting_provider', 'delivered',
        'published', 'failed', 'needs_reconciliation'
    );
