-- ESPEJO DE PRUEBA de db/migrations/0004_auditoria_eventos.sql.
-- La tabla la crea Base.metadata.create_all; aquí solo va la política RLS por organización.

ALTER TABLE auditoria_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE auditoria_eventos FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_auditoria_eventos ON auditoria_eventos
  AS PERMISSIVE FOR ALL TO PUBLIC
  USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);
