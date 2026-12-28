-- ESPEJO DE PRUEBA de 0007_revision_borradores.
-- Base.metadata crea la tabla, columna, claves y CHECK; los permisos se configuran
-- en conftest.py después de crear rah_app_test.

ALTER TABLE borrador_revisiones ENABLE ROW LEVEL SECURITY;
ALTER TABLE borrador_revisiones FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_borrador_revisiones ON borrador_revisiones
  AS PERMISSIVE FOR ALL TO PUBLIC
  USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
  WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);
