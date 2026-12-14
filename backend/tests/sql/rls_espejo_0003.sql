-- ESPEJO DE PRUEBA de db/migrations/0003_marca_organizacion.sql.
-- La tabla la crea Base.metadata.create_all; aquí solo va la política RLS por organización.

ALTER TABLE marca_organizacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE marca_organizacion FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_marca_organizacion ON marca_organizacion
  AS PERMISSIVE FOR ALL TO PUBLIC
  USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);
