-- medias-release-phase: expand
CREATE TABLE activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    inserted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    trace_id TEXT NOT NULL,
    request_id TEXT,
    span_id TEXT,
    parent_span_id TEXT,
    category TEXT NOT NULL,
    action TEXT NOT NULL,
    status TEXT NOT NULL,
    source TEXT NOT NULL,
    service TEXT NOT NULL,
    http_method TEXT,
    http_status SMALLINT,
    route TEXT,
    platform TEXT,
    brand_profile_id UUID REFERENCES brand_profiles(id) ON DELETE SET NULL,
    platform_account_id UUID REFERENCES platform_accounts(id) ON DELETE SET NULL,
    api_key_id UUID REFERENCES member_api_keys(id) ON DELETE SET NULL,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    post_id UUID,
    distribution_id UUID,
    asset_id UUID,
    duration_ms INTEGER,
    attempt SMALLINT NOT NULL DEFAULT 1,
    error_code TEXT,
    error_message TEXT,
    retryable BOOLEAN,
    summary TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT activity_logs_trace_id_check
        CHECK (length(trace_id) BETWEEN 8 AND 128
               AND trace_id !~ '[[:space:]]'
               AND trace_id !~ '[[:cntrl:]]'),
    CONSTRAINT activity_logs_request_id_check
        CHECK (request_id IS NULL OR (
            length(request_id) BETWEEN 1 AND 128
            AND request_id !~ '[[:cntrl:]]'
        )),
    CONSTRAINT activity_logs_span_id_check
        CHECK (span_id IS NULL OR (
            length(span_id) BETWEEN 1 AND 64
            AND span_id !~ '[[:cntrl:]]'
        )),
    CONSTRAINT activity_logs_parent_span_id_check
        CHECK (parent_span_id IS NULL OR (
            length(parent_span_id) BETWEEN 1 AND 64
            AND parent_span_id !~ '[[:cntrl:]]'
        )),
    CONSTRAINT activity_logs_category_check
        CHECK (category IN (
            'api_request', 'publishing', 'media', 'channel', 'inbox',
            'analytics', 'queue', 'notification', 'audit'
        )),
    CONSTRAINT activity_logs_action_check
        CHECK (length(action) BETWEEN 1 AND 100 AND action !~ '[[:cntrl:]]'),
    CONSTRAINT activity_logs_status_check
        CHECK (status IN (
            'succeeded', 'failed', 'running', 'pending', 'skipped', 'retrying', 'cancelled'
        )),
    CONSTRAINT activity_logs_source_check
        CHECK (source IN ('web', 'api_key', 'automation', 'webhook', 'system')),
    CONSTRAINT activity_logs_service_check
        CHECK (service IN ('api', 'automation', 'workflow', 'provider', 'state')),
    CONSTRAINT activity_logs_http_method_check
        CHECK (http_method IS NULL OR http_method IN (
            'GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'
        )),
    CONSTRAINT activity_logs_http_status_check
        CHECK (http_status IS NULL OR http_status BETWEEN 100 AND 599),
    CONSTRAINT activity_logs_route_check
        CHECK (route IS NULL OR (
            length(route) BETWEEN 1 AND 160
            AND route !~ '[[:cntrl:]]'
        )),
    CONSTRAINT activity_logs_platform_check
        CHECK (platform IS NULL OR platform IN (
            'facebook', 'instagram', 'threads', 'tiktok', 'youtube'
        )),
    CONSTRAINT activity_logs_duration_ms_check
        CHECK (duration_ms IS NULL OR duration_ms >= 0),
    CONSTRAINT activity_logs_attempt_check
        CHECK (attempt >= 1),
    CONSTRAINT activity_logs_error_code_check
        CHECK (error_code IS NULL OR (
            length(error_code) BETWEEN 1 AND 96
            AND error_code !~ '[[:cntrl:]]'
        )),
    CONSTRAINT activity_logs_error_message_check
        CHECK (error_message IS NULL OR (
            length(error_message) BETWEEN 1 AND 512
            AND error_message !~ '[[:cntrl:]]'
        )),
    CONSTRAINT activity_logs_summary_check
        CHECK (summary IS NULL OR (
            length(summary) BETWEEN 1 AND 240
            AND summary !~ '[[:cntrl:]]'
        )),
    CONSTRAINT activity_logs_details_check
        CHECK (jsonb_typeof(details) = 'object' AND octet_length(details::text) <= 2048)
);

CREATE INDEX idx_activity_logs_org_time
    ON activity_logs (org_id, occurred_at DESC, id DESC);
CREATE INDEX idx_activity_logs_org_inserted
    ON activity_logs (org_id, inserted_at, id);
CREATE INDEX idx_activity_logs_org_trace
    ON activity_logs (org_id, trace_id, occurred_at ASC, id ASC);
CREATE INDEX idx_activity_logs_org_brand_time
    ON activity_logs (org_id, brand_profile_id, occurred_at DESC, id DESC)
    WHERE brand_profile_id IS NOT NULL;
CREATE INDEX idx_activity_logs_org_account_time
    ON activity_logs (org_id, platform_account_id, occurred_at DESC, id DESC)
    WHERE platform_account_id IS NOT NULL;
CREATE INDEX idx_activity_logs_org_failed_time
    ON activity_logs (org_id, occurred_at DESC, id DESC)
    WHERE status = 'failed';
CREATE INDEX idx_activity_logs_org_request
    ON activity_logs (org_id, request_id, occurred_at ASC)
    WHERE request_id IS NOT NULL;
CREATE INDEX idx_activity_logs_occurred_at
    ON activity_logs (occurred_at);
CREATE INDEX idx_activity_logs_brand_profile_fk
    ON activity_logs (brand_profile_id)
    WHERE brand_profile_id IS NOT NULL;
CREATE INDEX idx_activity_logs_platform_account_fk
    ON activity_logs (platform_account_id)
    WHERE platform_account_id IS NOT NULL;
CREATE INDEX idx_activity_logs_api_key_fk
    ON activity_logs (api_key_id)
    WHERE api_key_id IS NOT NULL;
CREATE INDEX idx_activity_logs_actor_user_fk
    ON activity_logs (actor_user_id)
    WHERE actor_user_id IS NOT NULL;

CREATE TABLE activity_log_rollups_hourly (
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    bucket_hour TIMESTAMPTZ NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL,
    platform_key TEXT NOT NULL DEFAULT '',
    brand_profile_key TEXT NOT NULL DEFAULT '',
    event_count INTEGER NOT NULL DEFAULT 0,
    error_count INTEGER NOT NULL DEFAULT 0,
    duration_sum_ms BIGINT NOT NULL DEFAULT 0,
    duration_count INTEGER NOT NULL DEFAULT 0,
    duration_max_ms INTEGER,
    PRIMARY KEY (
        org_id, bucket_hour, category, status, platform_key, brand_profile_key
    ),
    CONSTRAINT activity_log_rollups_hourly_bucket_check
        CHECK (bucket_hour = (
            date_trunc('hour', bucket_hour AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
        )),
    CONSTRAINT activity_log_rollups_hourly_category_check
        CHECK (category IN (
            'api_request', 'publishing', 'media', 'channel', 'inbox',
            'analytics', 'queue', 'notification', 'audit'
        )),
    CONSTRAINT activity_log_rollups_hourly_status_check
        CHECK (status IN (
            'succeeded', 'failed', 'running', 'pending', 'skipped', 'retrying', 'cancelled'
        )),
    CONSTRAINT activity_log_rollups_hourly_event_count_check
        CHECK (event_count >= 0),
    CONSTRAINT activity_log_rollups_hourly_error_count_check
        CHECK (error_count >= 0),
    CONSTRAINT activity_log_rollups_hourly_duration_sum_ms_check
        CHECK (duration_sum_ms >= 0),
    CONSTRAINT activity_log_rollups_hourly_duration_count_check
        CHECK (duration_count >= 0),
    CONSTRAINT activity_log_rollups_hourly_duration_max_ms_check
        CHECK (duration_max_ms IS NULL OR duration_max_ms >= 0)
);

CREATE INDEX idx_activity_log_rollups_bucket
    ON activity_log_rollups_hourly (bucket_hour);

REVOKE ALL ON activity_logs FROM PUBLIC;
REVOKE ALL ON activity_log_rollups_hourly FROM PUBLIC;
GRANT SELECT, INSERT, DELETE ON activity_logs TO medias_system;
GRANT SELECT, INSERT, UPDATE, DELETE ON activity_log_rollups_hourly TO medias_system;
GRANT SELECT ON activity_logs TO medias_rls;
GRANT SELECT ON activity_log_rollups_hourly TO medias_rls;

ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE activity_log_rollups_hourly ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_log_rollups_hourly FORCE ROW LEVEL SECURITY;

CREATE POLICY activity_logs_tenant_read ON activity_logs FOR SELECT TO medias_rls
    USING (org_id = (SELECT public.auth_active_org_id()));
CREATE POLICY activity_log_rollups_hourly_tenant_read ON activity_log_rollups_hourly FOR SELECT TO medias_rls
    USING (org_id = (SELECT public.auth_active_org_id()));
