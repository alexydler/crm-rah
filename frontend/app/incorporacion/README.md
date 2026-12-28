# Incorporación · candidato DEMO local

Usar una instancia desechable en loopback con datos e identidades ficticios. Aplicar
`0008_incorporacion_demo` después de `0007_revision_borradores`. Mantener `rah_app` como
conexión de FastAPI y usar la cuenta de migración por separado. Activar
`ENABLE_ONBOARDING_DEMO=true` en FastAPI y construir Next con
`NEXT_PUBLIC_ENABLE_ONBOARDING_DEMO=true` y `NEXT_PUBLIC_USE_MOCKS=false`.
El prefijo `/incorporacion` es la entrada al flujo.

## Identidades de prueba

En una instancia **aislada** de Keycloak, importar el realm DEMO existente como referencia,
mantener `registrationAllowed: false` y comprobar los puertos, los orígenes permitidos y la
URI de retorno OIDC de esa instancia. En la consola de administración del realm aislado,
ir a **Users → Add user**, crear una cuenta ficticia y, en **Credentials**, asignar una
contraseña temporal para su primer acceso. La persona inicia sesión con esa cuenta.
El CRM provisiona su fila y membresía al crear una agencia o canjear una invitación usando
el `sub` del JWT validado. No sembrar usuarios en PostgreSQL para este flujo. El correo
del JWT no se guarda en la tabla de usuarios; se usa un valor local `.invalid` para satisfacer
la columna heredada obligatoria. El emisor y la audiencia configurados deben corresponder
al realm DEMO aislado.

## Acceso al flujo

El BFF habilita los tres POST de incorporación únicamente con la bandera activa y valida
sesión y Origin con las mismas reglas que el resto del CRM. La pantalla `/incorporacion`
puede comprobar su sesión aun si la cuenta no tiene agencias. Desde esa pantalla,
`/auth/login?destino=incorporacion` usa el login habitual de Keycloak y vuelve a la ruta fija
`/incorporacion` después de validar el callback.

## Invitaciones pendientes tras revocación

El canje requiere que la membresía emisora siga activa y con rol propietario y que tanto
su usuario como su agencia sigan activos. El rol SQL dedicado solo devuelve el ID de esa
membresía desde la invitación identificada por el digest; no consulta membresías, usuarios
ni agencias. El rol habitual de FastAPI comprueba las tres filas y conserva los bloqueos
hasta que concluye la transacción.

Si una revocación gana la carrera, el canje devuelve el mismo 404 que un código desconocido y
revierte el consumo. Si el canje confirma primero, la revocación del emisor no modifica la
membresía que ya obtuvo el destinatario. Si se restaura la elegibilidad **de la misma
membresía emisora**, un código no canjeado vuelve a ser utilizable hasta su vencimiento
original. Esto no reactiva membresías del destinatario.

El downgrade de `0008` se niega a continuar si existe alguna invitación, incluso si está
vencida o ya se usó. Para apagar el flujo conservando los datos, desactivar ambas banderas.

## Pruebas aisladas

Desde `backend/`, con las dependencias instaladas y los binarios de PostgreSQL en `PG_BIN`,
`python -m pytest -q tests/test_v2_onboarding.py` arranca un clúster temporal. El fixture
aplica el DDL de `0008` sobre el esquema de pruebas y lo revierte al terminar. Para ejecutarlo
sobre los SQL reales del esquema previo, usar `TEST_SCHEMA_SQL` con `db/init.sql` y las
migraciones ascendentes hasta la revisión disponible, en orden (rutas separadas por `:`).
El fixture instala `0008`; no incluirla en esa lista.

Desde `frontend/`, ejecutar `npm test` para la suite existente y
`npx --no-install tsx --test app/incorporacion/onboarding.test.ts` para la lista de rutas
de incorporación. Para cubrir ambas ramas de BFF y del login, ejecutar
`NEXT_PUBLIC_ENABLE_ONBOARDING_DEMO=false npx --no-install tsx --test tests/bff.test.ts tests/oidc.test.ts`
y repetir con `NEXT_PUBLIC_ENABLE_ONBOARDING_DEMO=true`.
