BEGIN READ ONLY;

DO $$
DECLARE
    app_oid oid;
    onboarding_oid oid;
    schema_revision text;
    invitations_table regclass := to_regclass('public.invitaciones');
    consume_function regprocedure := to_regprocedure('public.onboarding_consumir_invitacion(bytea)');
    check_onboarding boolean;
    append_only_tables text[] := ARRAY['auditoria_eventos'];
    private_tables text[] := ARRAY[
        'organizaciones', 'membresias', 'inmuebles', 'inmueble_media', 'clientes',
        'contratos', 'publicaciones', 'marca_organizacion', 'auditoria_eventos'
    ];
    append_only_table regclass;
    tenant_id uuid;
    expected_count bigint;
    visible_count bigint;
    foreign_count bigint;
    tenant_samples integer := 0;
BEGIN
    SELECT oid INTO STRICT app_oid
    FROM pg_roles
    WHERE rolname = 'rah_app' AND NOT (
        rolcanlogin OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication
    );

    IF EXISTS (SELECT FROM pg_auth_members WHERE member = app_oid)
       OR EXISTS (SELECT FROM pg_class WHERE relowner = app_oid)
       OR EXISTS (SELECT FROM pg_namespace WHERE nspowner = app_oid)
       OR EXISTS (SELECT FROM pg_database WHERE datdba = app_oid)
       OR has_schema_privilege(app_oid, 'public', 'CREATE') THEN
        RAISE EXCEPTION 'rah_app tiene privilegios incompatibles con su función';
    END IF;

    SELECT version_num INTO STRICT schema_revision FROM public.alembic_version;
    check_onboarding := invitations_table IS NOT NULL OR consume_function IS NOT NULL
        OR schema_revision = '0008_incorporacion_demo';
    IF to_regclass('public.borradores_contenido') IS NOT NULL OR check_onboarding THEN
        private_tables := array_append(private_tables, 'borradores_contenido');
    END IF;
    IF to_regclass('public.borrador_revisiones') IS NOT NULL
       OR schema_revision = '0007_revision_borradores' OR check_onboarding THEN
        private_tables := array_append(private_tables, 'borrador_revisiones');
        append_only_tables := array_append(append_only_tables, 'borrador_revisiones');
    END IF;
    IF check_onboarding THEN
        private_tables := array_append(private_tables, 'invitaciones');
    END IF;

    IF EXISTS (
        SELECT FROM unnest(private_tables) AS required(table_name)
        WHERE NOT EXISTS (
            SELECT FROM pg_class
            WHERE oid = to_regclass('public.' || required.table_name)
              AND relkind IN ('r', 'p') AND relrowsecurity AND relforcerowsecurity
        )
    ) THEN
        RAISE EXCEPTION 'Falta RLS forzado en tablas privadas';
    END IF;

    FOR append_only_table IN
        SELECT to_regclass('public.' || table_name)
        FROM unnest(append_only_tables) AS required(table_name)
    LOOP
        IF NOT has_table_privilege(app_oid, append_only_table, 'SELECT')
           OR NOT has_table_privilege(app_oid, append_only_table, 'INSERT')
           OR has_any_column_privilege(app_oid, append_only_table, 'UPDATE')
           OR has_table_privilege(app_oid, append_only_table, 'DELETE, TRUNCATE') THEN
            RAISE EXCEPTION 'Permisos incompatibles con historial de solo inserción: %', append_only_table;
        END IF;
    END LOOP;

    IF check_onboarding THEN
        SELECT oid INTO STRICT onboarding_oid
        FROM pg_roles
        WHERE rolname = 'rah_onboarding_consumo' AND NOT (
            rolcanlogin OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole
            OR rolreplication OR rolinherit
        );
        IF EXISTS (SELECT FROM pg_auth_members WHERE onboarding_oid IN (roleid, member))
           OR EXISTS (SELECT FROM pg_class WHERE relowner = onboarding_oid)
           OR EXISTS (SELECT FROM pg_namespace WHERE nspowner = onboarding_oid)
           OR EXISTS (SELECT FROM pg_database WHERE datdba = onboarding_oid)
           OR has_schema_privilege(onboarding_oid, 'public', 'CREATE') THEN
            RAISE EXCEPTION 'El rol de consumo no está aislado';
        END IF;

        IF NOT EXISTS (
            SELECT FROM pg_proc
            WHERE oid = consume_function AND prokind = 'f' AND prosecdef AND proowner = onboarding_oid
              AND proconfig @> ARRAY['search_path=pg_catalog, pg_temp', 'app.onboarding_digest=']
        ) OR NOT has_function_privilege(app_oid, consume_function, 'EXECUTE') OR EXISTS (
            SELECT FROM pg_proc
            CROSS JOIN LATERAL aclexplode(COALESCE(proacl, acldefault('f', proowner))) AS acl
            WHERE oid = consume_function AND acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
        ) THEN
            RAISE EXCEPTION 'El propietario, configuración o ACL de la función de consumo no son válidos';
        END IF;

        IF has_any_column_privilege(app_oid, invitations_table, 'SELECT, UPDATE')
           OR has_table_privilege(app_oid, invitations_table, 'DELETE, TRUNCATE')
           OR NOT has_column_privilege(app_oid, invitations_table, 'codigo_digest', 'INSERT')
           OR NOT has_column_privilege(onboarding_oid, invitations_table, 'codigo_digest', 'SELECT')
           OR NOT has_column_privilege(onboarding_oid, invitations_table, 'consumida_en', 'UPDATE') THEN
            RAISE EXCEPTION 'Los permisos de emisión y consumo de invitaciones no son válidos';
        END IF;
    END IF;

    SET LOCAL ROLE rah_app;
    IF NOT row_security_active('public.inmuebles')
       OR EXISTS (SELECT FROM public.inmuebles) THEN
        RAISE EXCEPTION 'Hay visibilidad de inmuebles sin contexto';
    END IF;
    RESET ROLE;

    FOR tenant_id, expected_count IN
        SELECT organizacion_id, count(*) FROM public.inmuebles
        GROUP BY organizacion_id ORDER BY organizacion_id LIMIT 2
    LOOP
        PERFORM set_config('app.organizacion_id', tenant_id::text, true);
        SET LOCAL ROLE rah_app;
        SELECT count(*), count(*) FILTER (WHERE organizacion_id IS DISTINCT FROM tenant_id)
        INTO visible_count, foreign_count FROM public.inmuebles;
        IF visible_count <> expected_count OR foreign_count <> 0 THEN
            RAISE EXCEPTION 'La recepción de filas por organización no coincide con RLS';
        END IF;
        RESET ROLE;
        tenant_samples := tenant_samples + 1;
    END LOOP;
    PERFORM set_config('app.organizacion_id', '', true);
    SET LOCAL ROLE rah_app;
    IF EXISTS (SELECT FROM public.inmuebles) THEN
        RAISE EXCEPTION 'Quedó visibilidad después de retirar el contexto';
    END IF;
    RESET ROLE;

    -- Solo publicar el nivel de cobertura, sin identificadores, filas ni recuentos de negocio.
    PERFORM set_config('crm_ops.tenant_samples', tenant_samples::text, true);
END
$$;

\pset tuples_only on
\pset format unaligned
SELECT 'Muestras de organización verificadas con el rol rah_app: ' ||
       current_setting('crm_ops.tenant_samples');

ROLLBACK;
