-- Row-level security: each client's rows are visible only when the
-- connection says which client it is working for
-- (set_config('app.tenant_id', ...), done by src/lib/db.ts), or in a
-- platform-level operation (app.bypass_rls = 'on': the provider's control
-- panel, sign-in). FORCE applies it to the table owner too. Superusers and
-- roles with BYPASSRLS ignore it - the app must connect as neither.

CREATE OR REPLACE FUNCTION app_rls_ok(row_tenant text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.bypass_rls', true), '') = 'on'
      OR row_tenant = nullif(current_setting('app.tenant_id', true), '')
$$;

ALTER TABLE "Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tenant" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Tenant" USING (app_rls_ok("id")) WITH CHECK (app_rls_ok("id"));

ALTER TABLE "PlatformAdmin" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlatformAdmin" FORCE ROW LEVEL SECURITY;
CREATE POLICY platform_only ON "PlatformAdmin" USING (coalesce(current_setting('app.bypass_rls', true), '') = 'on') WITH CHECK (coalesce(current_setting('app.bypass_rls', true), '') = 'on');

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['TenantModule', 'Branch', 'Role', 'User', 'UserBranch', 'CustomFieldDef', 'AuditLog'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (app_rls_ok("tenantId")) WITH CHECK (app_rls_ok("tenantId"))', t);
  END LOOP;
END $$;
