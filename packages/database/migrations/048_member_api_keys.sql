-- medias-release-phase: expand
CREATE TABLE member_api_keys (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    digest TEXT NOT NULL CHECK (length(digest) = 64),
    permissions TEXT[] NOT NULL CHECK (cardinality(permissions) > 0),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '8760 hours')
);
CREATE INDEX member_api_keys_org ON member_api_keys (org_id);
CREATE INDEX member_api_keys_list ON member_api_keys (user_id, org_id, created_at DESC, id DESC);
CREATE INDEX member_api_keys_active ON member_api_keys (user_id, expires_at) WHERE revoked_at IS NULL;

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'medias_system') THEN
        GRANT SELECT, INSERT, UPDATE (revoked_at) ON member_api_keys TO medias_system;
    END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'medias_rls') THEN
        REVOKE ALL ON member_api_keys FROM medias_rls;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_security_sessions() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    subject_id TEXT;
BEGIN
    IF TG_TABLE_NAME = 'account' THEN
        IF OLD.password IS DISTINCT FROM NEW.password THEN
            subject_id := NEW."userId";
        END IF;
    ELSIF OLD."twoFactorEnabled" IS DISTINCT FROM NEW."twoFactorEnabled"
       OR OLD.email IS DISTINCT FROM NEW.email
       OR OLD."emailVerified" IS DISTINCT FROM NEW."emailVerified" THEN
        subject_id := NEW.id;
    END IF;
    IF subject_id IS NOT NULL THEN
        DELETE FROM "session" WHERE "userId" = subject_id;
        UPDATE member_api_keys SET revoked_at = clock_timestamp()
        WHERE user_id = (SELECT id FROM users WHERE auth_user_id = subject_id)
          AND revoked_at IS NULL;
        DELETE FROM "verification" WHERE value = subject_id
          AND (identifier LIKE '2fa-%' OR identifier LIKE 'trust-device-%');
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.revoke_member_keys() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
    IF TG_TABLE_NAME = 'users' THEN
        UPDATE public.member_api_keys SET revoked_at = clock_timestamp()
        WHERE user_id = OLD.id AND revoked_at IS NULL;
    ELSE
        UPDATE public.member_api_keys SET revoked_at = clock_timestamp()
        WHERE user_id = OLD.user_id AND org_id = OLD.org_id AND revoked_at IS NULL;
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_member_keys() FROM PUBLIC;
CREATE TRIGGER revoke_suspended_keys AFTER UPDATE OF suspended_at ON users
FOR EACH ROW WHEN (NEW.suspended_at IS NOT NULL) EXECUTE FUNCTION public.revoke_member_keys();
CREATE TRIGGER revoke_removed_keys AFTER DELETE ON org_members
FOR EACH ROW EXECUTE FUNCTION public.revoke_member_keys();
