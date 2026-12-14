DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'medias_system') THEN
    CREATE ROLE medias_system
      LOGIN
      PASSWORD 'medias-system-local'
      BYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'medias_rls') THEN
    CREATE ROLE medias_rls
      LOGIN
      PASSWORD 'medias-authenticated-local'
      NOBYPASSRLS;
  END IF;
END;
$$;
