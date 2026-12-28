-- ESPEJO DE PRUEBA de db/migrations/0006_borradores_contenido.sql.
-- La tabla la crea Base.metadata.create_all; aquí solo va la política RLS por organización.

ALTER TABLE borradores_contenido ENABLE ROW LEVEL SECURITY;
ALTER TABLE borradores_contenido FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_borradores_contenido ON borradores_contenido
  AS PERMISSIVE FOR ALL TO PUBLIC
  USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);
