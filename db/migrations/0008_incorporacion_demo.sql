BEGIN;

DO $$
BEGIN
    IF (SELECT version_num FROM public.alembic_version) IS DISTINCT FROM '0007_revision_borradores' THEN
        RAISE EXCEPTION 'Se requiere la migración 0007_revision_borradores';
    END IF;
END;
$$;

-- Inicio DDL Alembic
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'rah_onboarding_consumo') THEN
        CREATE ROLE rah_onboarding_consumo NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles r
        WHERE r.rolname = 'rah_onboarding_consumo'
          AND (r.rolcanlogin OR r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole
               OR r.rolinherit OR EXISTS (
                   SELECT 1 FROM pg_catalog.pg_auth_members m WHERE r.oid IN (m.roleid, m.member)
               ))
    ) THEN
        RAISE EXCEPTION 'El rol rah_onboarding_consumo debe ser dedicado y sin membresías';
    END IF;
END;
$$;

CREATE TABLE public.invitaciones (
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    id UUID NOT NULL,
    emitida_por_membresia_id UUID NOT NULL,
    rol VARCHAR(30) NOT NULL CHECK (rol IN ('gerente', 'asesor', 'marketing', 'consulta')),
    codigo_digest BYTEA NOT NULL UNIQUE CHECK (pg_catalog.octet_length(codigo_digest) = 32),
    creada_en TIMESTAMPTZ NOT NULL,
    expira_en TIMESTAMPTZ NOT NULL CHECK (expira_en = creada_en + INTERVAL '24 hours'),
    consumida_en TIMESTAMPTZ,
    PRIMARY KEY (organizacion_id, id),
    FOREIGN KEY (organizacion_id, emitida_por_membresia_id)
        REFERENCES public.membresias (organizacion_id, id)
);

ALTER TABLE public.invitaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitaciones FORCE ROW LEVEL SECURITY;

-- 0001 da privilegios predeterminados a rah_app. Aquí solo puede emitir, nunca leer ni actualizar.
REVOKE ALL PRIVILEGES ON TABLE public.invitaciones FROM PUBLIC, rah_app;
GRANT INSERT (organizacion_id, id, emitida_por_membresia_id, rol, codigo_digest, creada_en, expira_en)
    ON public.invitaciones TO rah_app;
CREATE POLICY invitaciones_emitir ON public.invitaciones FOR INSERT TO rah_app
    WITH CHECK (
        organizacion_id = NULLIF(pg_catalog.current_setting('app.organizacion_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM public.membresias m
            JOIN public.usuarios u ON u.id = m.usuario_id
            JOIN public.organizaciones o ON o.id = m.organizacion_id
            WHERE m.organizacion_id = invitaciones.organizacion_id
              AND m.id = invitaciones.emitida_por_membresia_id
              AND m.rol = 'propietario' AND m.estatus = 'activa'
              AND u.estado = 'activo' AND o.estatus = 'activa'
              AND u.subject = NULLIF(pg_catalog.current_setting('app.usuario_sub', true), '')
        )
    );

GRANT USAGE ON SCHEMA public TO rah_onboarding_consumo;
GRANT SELECT (organizacion_id, id, rol, codigo_digest, expira_en, consumida_en, emitida_por_membresia_id),
    UPDATE (consumida_en)
    ON public.invitaciones TO rah_onboarding_consumo;
CREATE POLICY invitaciones_leer_para_consumo ON public.invitaciones FOR SELECT TO rah_onboarding_consumo
    USING (codigo_digest = pg_catalog.decode(pg_catalog.current_setting('app.onboarding_digest', true), 'hex'));
CREATE POLICY invitaciones_consumir ON public.invitaciones FOR UPDATE TO rah_onboarding_consumo
    USING (codigo_digest = pg_catalog.decode(pg_catalog.current_setting('app.onboarding_digest', true), 'hex'))
    WITH CHECK (codigo_digest = pg_catalog.decode(pg_catalog.current_setting('app.onboarding_digest', true), 'hex'));

-- Puente previo a tener un tenant: solo reclama un digest válido, sin dar acceso a otras tablas.
-- El llamante verificado revalida al emisor y completa la membresía y la auditoría en la misma transacción.
CREATE FUNCTION public.onboarding_consumir_invitacion(p_digest BYTEA)
RETURNS TABLE (id UUID, organizacion_id UUID, rol VARCHAR, emitida_por_membresia_id UUID)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET app.onboarding_digest = ''
AS $$
DECLARE
    v_ahora TIMESTAMPTZ;
BEGIN
    IF NULLIF(pg_catalog.current_setting('app.organizacion_id', true), '') IS NOT NULL
        OR COALESCE(pg_catalog.length(pg_catalog.current_setting('app.usuario_sub', true)), 0) NOT BETWEEN 1 AND 120
        OR p_digest IS NULL OR pg_catalog.octet_length(p_digest) <> 32 THEN
        RETURN;
    END IF;
    PERFORM pg_catalog.set_config('app.onboarding_digest', pg_catalog.encode(p_digest, 'hex'), true);
    PERFORM i.id FROM public.invitaciones AS i
        WHERE i.codigo_digest = p_digest AND i.consumida_en IS NULL
          AND i.expira_en > pg_catalog.clock_timestamp()
        FOR UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    v_ahora := pg_catalog.clock_timestamp();
    RETURN QUERY
        UPDATE public.invitaciones AS i
        SET consumida_en = v_ahora
        WHERE i.codigo_digest = p_digest AND i.consumida_en IS NULL
          AND i.expira_en > v_ahora
        RETURNING i.id, i.organizacion_id, i.rol, i.emitida_por_membresia_id;
END;
$$;
ALTER FUNCTION public.onboarding_consumir_invitacion(BYTEA) OWNER TO rah_onboarding_consumo;
REVOKE ALL PRIVILEGES ON FUNCTION public.onboarding_consumir_invitacion(BYTEA) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.onboarding_consumir_invitacion(BYTEA) TO rah_app;
-- Fin DDL Alembic

UPDATE public.alembic_version SET version_num = '0008_incorporacion_demo';
COMMIT;
