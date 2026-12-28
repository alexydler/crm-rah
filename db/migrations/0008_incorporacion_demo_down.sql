BEGIN;

DO $$
BEGIN
    IF (SELECT version_num FROM public.alembic_version) IS DISTINCT FROM '0008_incorporacion_demo' THEN
        RAISE EXCEPTION 'Se requiere la migración 0008_incorporacion_demo';
    END IF;
END;
$$;

-- Inicio DDL Alembic
-- Ninguna emisión concurrente puede colarse entre la comprobación y el DROP.
LOCK TABLE public.invitaciones IN ACCESS EXCLUSIVE MODE;
DO $$
DECLARE
    v_row_security TEXT := pg_catalog.current_setting('row_security');
BEGIN
    -- Falla si el rol de migración no puede comprobar todas las filas debido a RLS.
    PERFORM pg_catalog.set_config('row_security', 'off', true);
    IF EXISTS (SELECT 1 FROM public.invitaciones) THEN
        RAISE EXCEPTION 'No se puede revertir 0008: existen invitaciones; se conservarán todas las filas';
    END IF;
    PERFORM pg_catalog.set_config('row_security', v_row_security, true);
END;
$$;
DROP FUNCTION public.onboarding_consumir_invitacion(BYTEA);
DROP TABLE public.invitaciones;
REVOKE USAGE ON SCHEMA public FROM rah_onboarding_consumo;
-- El rol NOLOGIN es del clúster: puede estar siendo usado por otra base DEMO.
-- Fin DDL Alembic

UPDATE public.alembic_version SET version_num = '0007_revision_borradores';
COMMIT;
