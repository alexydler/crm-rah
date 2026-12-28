# Preparación operativa · Fase 3

**Estado:** DEMO local con datos ficticios. Se verificó el respaldo y la restauración lógica del PostgreSQL del CRM en contenedores aislados. Las configuraciones y los hitos de esta guía requieren revisión y pruebas antes de admitir datos reales o exponer el CRM.

## Hallazgos de configuración

| Prioridad | Evidencia e impacto | Cambio y aceptación |
| --- | --- | --- |
| Alta · Portabilidad y disponibilidad de sesión | [`session.ts:6–39`](../../frontend/app/lib/server/session.ts#L6-L39) guarda las transacciones OIDC y los access tokens en dos `Map` de un proceso. Un reinicio los pierde; si el callback aterriza en otra réplica, no encuentra la transacción. Cada mapa tiene un techo de 1.000 entradas y la limpieza se hace al escribir; `/auth/login` no tiene límite de tasa propio y la saturación bloquea nuevos intentos. | Frontend/Infra: almacén de sesión compartido y privado, TTL nativo, consumo atómico de transacción y borrado de sesión en todas las réplicas. Limitar inicio/callback con presupuesto por cliente y global; registrar tasa y saturación sin tokens. Probar callback entre dos réplicas, reinicio, caducidad, consumo único, carga acotada y fallo cerrado al perder el almacén. |
| Alta · TLS y configuración no equivalentes al DEMO | [`compose.yaml:53–106`](../../compose.yaml#L53-L106) usa Keycloak `start-dev`, HTTP en saltos internos y URLs de medios locales; los puertos del host se limitan a loopback. [`session.ts:42–51`](../../frontend/app/lib/server/session.ts#L42-L51) deriva `Secure` de `APP_URL`, cuyo valor por defecto es HTTP loopback. El BFF acepta HTTP para el backend local/`backend` y el backend acepta un JWKS configurado sin validar su esquema [`route.ts:18–26`](../../frontend/app/api/v2/%5B...path%5D/route.ts#L18-L26), [`auth.py:75–91`](../../backend/app/auth.py#L75-L91). Reutilizar el DEMO por detrás de un proxy público puede dejar orígenes/cookies incorrectos o transportar tokens y medios sin TLS en la red interna. | Infra y propietarios de frontend/backend: validar los valores de abajo en arranque; probar redirecciones, cookies y un recorrido HTTPS autenticado, incluido JWKS y descarga de un medio privado. Confirmar que el proxy es la única entrada pública y no registra URLs firmadas ni parámetros del callback. |
| Alta · Credenciales de desarrollo y alcance excesivo en MinIO | [`compose.yaml:28–50,79–89`](../../compose.yaml#L28-L50) usa la misma identidad raíz en MinIO, su inicializador y el backend; también hay fallbacks DEMO para el rol de aplicación. Si se compromete el proceso backend, la credencial del almacenamiento tiene alcance administrativo. [`keycloak-realm-dev.json:7,64–77`](../keycloak-realm-dev.json#L64-L77) es un realm DEMO con cliente público, grant directo y requisito SSL desactivado (línea 7). | Infra/Backend: credenciales separadas para tareas administrativas y runtime; política de medios limitada al bucket y a las operaciones requeridas. El proceso de CRM usa `rah_app` sin propiedad/BYPASSRLS; respaldo y migraciones usan identidades separadas. Realm permanente sin usuarios DEMO ni grant directo. Probar rotación y que la identidad de runtime no administre buckets, claves o políticas. |
| Media · Cierre de sesión local y revocación | [`auth/logout/route.ts:4–10`](../../frontend/app/auth/logout/route.ts#L4-L10) borra sesión BFF y cookie pero no termina la sesión de Keycloak. El backend valida Bearer y expiración localmente ([`auth.py:49–72`](../../backend/app/auth.py#L49-L72)); el cierre BFF por sí solo no invalida un access token ya emitido. El acceso a una organización también depende de la membresía activa, independiente del cierre BFF. | Frontend/Backend/Identidad: acordar cierre local vs. cierre global, TTL de tokens, revocación y baja de usuario/rol. Si se requiere cierre global, integrar y probar el flujo de logout del IdP; probar que la baja de membresía corta las operaciones siguientes aun con sesión abierta. |
| Media · Rotación de JWKS pendiente de ensayo | [`auth.py:75–91`](../../backend/app/auth.py#L75-L91) mantiene el verificador y usa caché de claves (`cache_keys=True`); `lifespan=300` corresponde al conjunto JWKS y por sí solo no documenta la caducidad de una clave individual cacheada. Una retirada urgente de clave necesita un procedimiento explícito para todas las réplicas. | Backend/Identidad: fijar política de caché, rotación con solapamiento y reinicio o invalidación controlada para retiradas urgentes. Probar cambio normal, retirada y caída del IdP con tokens ficticios, sin introducir bypass. |

### Valores propuestos y evidencia de aceptación

- **Proxy y exposición.** En el entorno aprobado, usar un proxy de confianza con TLS válido, redirección HTTP→HTTPS y HSTS después de comprobar dominios y renovaciones. Backend y PostgreSQL quedan en red privada; consola MinIO, administración de Keycloak y `/docs`, `/redoc` y `/openapi.json` de FastAPI quedan restringidos. Descartar cabeceras de proxy enviadas por el cliente y añadir las del proxy de confianza. Verificar `ENABLE_V1_DEMO=false` y respuestas privadas con `Cache-Control: no-store`.
- **Frontend BFF.** `APP_URL=https://crm.example.invalid`, `NEXT_PUBLIC_USE_MOCKS=false` al construir la imagen, `API_BASE_URL=https://api-interna.example.invalid`, `OIDC_ISSUER=https://identidad.example.invalid/realms/crm`, `OIDC_CLIENT_ID=crm-rah-app`, `OIDC_ALLOW_INSECURE_LOCALHOST=false`. Sustituir los dominios de ejemplo por los aprobados; `APP_URL` se configura explícitamente y su origen exacto debe igualar el del navegador. El Compose actual no pasa todas estas variables y el Dockerfile frontend ejecuta el servidor de desarrollo; hace falta una configuración aprobada de build y runtime. Mantener cookies `HttpOnly`, `Secure`, `SameSite=Lax`, sin `Domain`, con `Path=/`; evaluar prefijo `__Host-`. Mantener comprobación del origen en mutaciones y PKCE S256, `state`, `nonce` y callback de un solo uso. Actualmente la transacción vive 300 s y la sesión se acota a `min(expires_in, 3600)` sin refresh; acordar TTL absoluto e inactividad. En recuperación, descartar las sesiones antiguas y exigir nuevo inicio de sesión.
- **Identidad/API.** La URI registrada es exactamente `https://crm.example.invalid/auth/callback`; hostname fijo del IdP, TLS y base persistente dedicada. `OIDC_ISSUER` en FastAPI coincide exactamente con el claim `iss`, `OIDC_AUDIENCE=crm-rah-api`, `OIDC_JWKS_URL=https://identidad.example.invalid/realms/crm/protocol/openid-connect/certs` o endpoint privado HTTPS del mismo IdP expresamente aprobado. El BFF exige discovery, token y JWKS en el mismo origen del issuer. El [README frontend](../../frontend/README.md#L40-L43) describe `client_secret_basic` con `OIDC_CLIENT_SECRET`, pero el [código del BFF](../../frontend/app/lib/server/oidc.ts#L5-L26) usa `oidc.None()` en todos los casos y no lee esa variable. Registrar un cliente público (`none`) para esta revisión. Antes de activar un cliente confidencial, frontend debe alinear código y documentación y verificar el intercambio de código con `client_secret_basic` y secreto solo de servidor. FastAPI privado puede mantener CORS vacío si solo recibe llamadas de BFF; si existe un cliente web autorizado, definir su origen HTTPS exacto. Verificar validez del emisor, audiencia y expiración en FastAPI; los roles/tenant se vuelven a verificar en BD.
- **Datos y secretos.** Usar `sslmode=verify-full` y CA confiable para PostgreSQL de red; `S3_ENDPOINT` y `S3_PUBLIC_ENDPOINT` HTTPS, con el endpoint firmado alcanzable por el navegador, conservando host y ruta de la firma. Gestionar secretos en el mecanismo aprobado para el entorno y entregarlos al consumidor en runtime; cualquier montaje por archivo necesita verificar soporte y permisos del lector. Mantener inventario de propietario, consumidor y fecha de rotación. Revisar que no queden secretos en argumentos, `NEXT_PUBLIC_*`, builds, archivos de configuración versionados ni logs (incluidos `Authorization`, `Cookie`, `Set-Cookie`, DSN, código OIDC y URLs firmadas). Hacer un ejercicio de rotación y verificar rechazo de las credenciales anteriores.

## PostgreSQL: respaldo y ensayo

Desde la raíz del repo, con Bash, Docker **local** y `postgres:16-alpine` ya disponible. Usar un directorio propio `0700`, en almacenamiento local confiable fuera del repositorio para respaldos que deban conservarse. Los archivos salen con modo `0600`; para datos reales hace falta almacenamiento cifrado, gestión de claves, control de acceso y retención aprobados. No usar una fuente compartida sin autorización.

```bash
# Los nombres son identificadores de ejemplo, no credenciales.
infra/ops/postgres.sh backup CONTENEDOR base_crm rol_respaldo /ruta/privada
infra/ops/postgres.sh verify /ruta/privada/pg-backup.XXXXXXXX/crm.dump rol_propietario
```

- `backup` conecta por socket al PostgreSQL 16 del contenedor indicado, sin prompt, sin leer `.env` y sin recibir contraseñas. PostgreSQL debe autorizar esa conexión y el rol de respaldo debe poder leer todos los objetos/filas requeridos; preferir un rol operativo de lectura integral con `BYPASSRLS` y privilegios de lectura revisados frente al superusuario del clúster. Si el entorno usa contraseña, provisionar en el contenedor un archivo libpq `.pgpass` privado (`0600`) para el usuario de sistema que ejecuta el cliente. Mantener `rah_app` fuera del procedimiento de respaldo. El script publica el dump solo si terminó `pg_dump` y el catálogo es legible.
- `verify` acepta únicamente volcados **de procedencia confiable**: PostgreSQL ejecuta las definiciones que contienen. Crea un contenedor nuevo sin red, sin puertos ni montajes del host, y una base desde `template0`. Restaura en una transacción conservando propietarios y ACL. El rol `rah_app` se crea sin login ni privilegios elevados y la prueba cambia al rol efectivo para comprobar RLS. El contenedor y su volumen anónimo se retiran al finalizar o al capturar `INT`/`TERM`; ante interrupción abrupta, identificar y retirar únicamente el contenedor del ensayo. El `trust` se limita al contenedor desechable sin TCP. Los errores públicos indican la etapa sin mostrar SQL, filas o credenciales.
- El alcance es una base CRM compatible con las migraciones de marca y auditoría. Además del propietario original, el clúster desechable prepara `rah_app` y `rah_onboarding_consumo` como roles sin login, sin membresías y sin privilegios elevados; el de consumo tampoco hereda privilegios. El dump conserva el propietario de la función de consumo y sus ACL. Otros roles referenciados, tablespaces o extensiones deben inventariarse y prepararse en un clúster aislado aprobado. `pg_dump` por base no copia atributos ni membresías de roles globales, contraseñas ni configuración del clúster: el ensayo verifica los roles recreados y no atestigua los de la fuente. Validar el `pg_hba.conf`, membresías y grants globales por separado. No reutilizar el bootstrap del ensayo para producción.
- La verificación comprueba atributos/propiedad del rol, RLS forzado en las tablas privadas conocidas y filas de hasta dos organizaciones donde hay inmuebles. Auditoría y, si figura la revisión `0007_revision_borradores` o existe `borrador_revisiones`, el historial de borradores requieren `SELECT` e `INSERT`, sin `UPDATE` (incluido por columna), `DELETE` ni `TRUNCATE`. Si la revisión es `0007` y falta su tabla de historial, el ensayo falla; un esquema `0006` sin esa tabla sigue siendo compatible. Cero o una muestra de inmuebles limita la evidencia de separación A/B. El ensayo no certifica cobertura de todos los datos ni equivalencia punto a punto con la fuente; para copias reales comparar un manifiesto protegido de esquema/revisión, recuentos o controles acordados y referencias de objetos. Usar verificación de integridad en el repositorio de copias y un registro de restauraciones efectivas.
- Si figura `0008_incorporacion_demo` o aparece su tabla o función, se exige el historial de `0007`, `FORCE ROW LEVEL SECURITY` en `invitaciones` y una función `SECURITY DEFINER` con configuración local acotada, de `rah_onboarding_consumo`, ejecutable por `rah_app` y sin `EXECUTE` para `PUBLIC`. Se comprueba que `rah_app` pueda insertar el digest, pero no leer ninguna columna de `invitaciones`, y que el rol dedicado conserve los permisos de lectura del digest y actualización de consumo. El ensayo valida metadatos y ACL; no emite ni consume invitaciones.

### Ensayo reproducible con datos ficticios

En contexto Docker local, desde la raíz del worktree autorizado. El siguiente bloque crea su propia fuente desechable y prueba restauración, permisos del archivo y rechazo de rol sin autorización, propietario incorrecto y volcado truncado. El fixture por defecto termina en `0006`. Para incluir `0007` antes de integrar el worktree de BD, exportar `CRM_MIGRACION_0007_SQL="$PWD/../db/db/migrations/0007_revision_borradores.sql"` antes del mismo bloque; después de integrar se puede pasar la ruta local `db/migrations/0007_revision_borradores.sql`. El SQL se lee de la ruta indicada, sin copiarlo.

Para incluir `0008`, mantener la ruta de `0007` y exportar por separado `CRM_MIGRACION_0008_SQL="$PWD/../incorporacion/db/migrations/0008_incorporacion_demo.sql"` (o su ruta local cuando se integre). El bloque aplica ambos SQL en orden únicamente al contenedor desechable.

```bash
bash -eu <<'BASH'
umask 077
work=$(mktemp -d "$PWD/infra/ops/.ensayo.XXXXXXXX")
source_id=
cleanup() {
    if [[ -n "$source_id" ]]; then docker rm -fv "$source_id" >/dev/null; fi
    if [[ -n "${archive:-}" ]]; then rm -- "$archive"; rmdir -- "${archive%/*}"; fi
    rm -f -- "$work/truncado.dump"
    rmdir -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
source_id=$(docker run --detach --pull never --network none \
    -e POSTGRES_USER=crm_ops_owner -e POSTGRES_DB=crm_demo -e POSTGRES_HOST_AUTH_METHOD=trust \
    postgres:16-alpine -c listen_addresses=)
for ((i=0; i<45; i++)); do
    if docker exec "$source_id" sh -c \
        'test "$(cat /proc/1/comm)" = postgres && pg_isready -q -U crm_ops_owner -d crm_demo'; then break; fi
    sleep 1
done
((i<45))
load() {
    docker exec -i "$source_id" psql -Xq -v ON_ERROR_STOP=1 -U crm_ops_owner -d crm_demo \
        <"$1" >/dev/null 2>&1 || { printf 'Falló fixture %s\n' "$1" >&2; return 1; }
}
load db/init.sql
load db/seed.sql
for file in db/migrations/000[1-6]_*.sql; do
    case "$file" in *_down.sql) continue ;; esac
    load "$file"
done
if [[ -n "${CRM_MIGRACION_0007_SQL:-}" ]]; then
    load "$CRM_MIGRACION_0007_SQL"
fi
if [[ -n "${CRM_MIGRACION_0008_SQL:-}" ]]; then
    : "${CRM_MIGRACION_0007_SQL:?El fixture 0008 requiere la ruta del SQL 0007}"
    load "$CRM_MIGRACION_0008_SQL"
fi
load db/seeds/0001_sprint02_seeds.sql
archive=$(infra/ops/postgres.sh backup "$source_id" crm_demo crm_ops_owner "$work")
find "$archive" -type f -perm 0600 -print | grep -q .
infra/ops/postgres.sh verify "$archive" crm_ops_owner
if infra/ops/postgres.sh backup "$source_id" crm_demo rah_app "$work"; then exit 1; fi
if infra/ops/postgres.sh verify "$archive" otro_propietario; then exit 1; fi
bytes=$(wc -c <"$archive")
head -c "$((bytes * 3 / 4))" "$archive" >"$work/truncado.dump"
if infra/ops/postgres.sh verify "$work/truncado.dump" crm_ops_owner; then exit 1; fi
printf '%s\n' 'OK: dump 0600, restauración válida, rol no autorizado, propietario ausente y volcado truncado rechazados.'
BASH
```

Los respaldos de `0006`, `0007` y `0008` se restauraron en bases desechables con **dos** organizaciones verificadas bajo `rah_app`. Con `0007`, el verificador rechazó ausencia de FORCE RLS (con y sin marcador `0007`), marcador sin tabla, falta de `SELECT` o `INSERT`, y concesión de `UPDATE` por columna, `DELETE` o `TRUNCATE`. Con `0008` rechazó lectura del digest por `rah_app`, `EXECUTE` para `PUBLIC`, rol dedicado con `INHERIT` o membresía, tabla de invitaciones sin FORCE RLS y propietario de función incorrecto. Los ensayos no arrancaron el stack compartido ni involucraron servicios de identidad o de objetos.

## Recuperación real y alcance pendiente

| Sistema | Qué incluir en un respaldo real | Qué falta demostrar |
| --- | --- | --- |
| PostgreSQL CRM | Dump lógico, versión del esquema, receta de roles/ACL sin contraseñas en claro, extensiones y configuración revisada. Si los RPO/RTO lo requieren, evaluar respaldo físico y recuperación a punto en el tiempo (WAL). | Ejercicio con configuración equivalente a destino, integridad del repositorio, tiempos, recuperación de roles, verificación de datos y restauración a un punto acordado. El ensayo comprobó solo la parte lógica y permisos del CRM en PostgreSQL 16. |
| MinIO | Objetos originales/derivados, versiones y metadatos que se necesiten, política/ACL del bucket, configuración de versionado, reglas de ciclo de vida, y referencias al gestor de claves. Usar herramientas de copia soportadas para el despliegue y una identidad dedicada. Inventariar `object_key`, versión e integridad por cada conjunto de copias. | Restaurar en un endpoint aislado; cotejar objetos referenciados por PostgreSQL, muestrear lectura, validar accesos A/B y generar URLs nuevas. Variantes y objetos no recuperables se registran como incidencias. No copiar URLs firmadas como sustituto de los objetos. |
| Keycloak | Base persistente del IdP, configuración del realm, clientes, mapeos y material operativo de identidad tratado como secreto (incluidas claves si la estrategia de recuperación las exige). El Compose DEMO importa un catálogo de arranque y no declara almacenamiento durable dedicado al IdP. Un export de realm por sí solo no cubre todos los estados operativos. | Restauración offline en entorno aislado, preservación del `sub` asociado a membresías en el CRM, discovery/issuer/audiencia, nuevo login, logout/rotación y tratamiento de sesiones previas. |

Integrador/Infra: fijar y medir el **RPO** (pérdida máxima admisible) y el **RTO** (tiempo máximo de recuperación). Coordinar un punto lógico de recuperación usando pausa de escrituras o un procedimiento probado de manifiesto y reconciliación entre DB, objetos e identidad. Registrar versiones, tiempos UTC, artefactos, control de integridad, responsables y resultado del ensayo. Copias separadas del origen, cifradas y con acceso restringido; probar restauración periódicamente y después de cambios en versiones, esquema, identidad o retención. La autorización de reapertura tras recuperar incluye verificar bajas, revocaciones y supresiones posteriores al corte.

## Privacidad y retención · hitos por validar

| Hito | Responsable propuesto | Evidencia antes de aceptar datos reales |
| --- | --- | --- |
| ☐ Antes de definir entorno y proveedores | Integrador, producto y asesoría jurídica venezolana | Inventario por categoría y agencia: identidad, contactos, inmuebles, fotos y metadatos, auditoría, borradores, exportaciones y backups. Finalidad, fundamento aplicable, avisos, responsables/encargados y transferencias; revisar mercados adicionales y RGPD si corresponde. Validar permisos de captación/publicación de imágenes e inventarios por canal. |
| ☐ Antes de cargar datos | Producto, jurídico e Infra | Matriz firmada de plazo, disparador y acción por categoría: cuenta/membresía, clientes, inventario, fotos originales/derivadas, borradores, exportaciones, logs, auditoría y copias. Definir excepciones de conservación, responsable de aprobarlas y fecha de revisión. No fijar plazos sin validación. Tratar `sub` y referencias correlacionables como identificadores. |
| ☐ Antes de un piloto | Frontend, Backend e Infra | Probar acceso mínimo por rol/tenant, atención de solicitudes de acceso/rectificación/supresión autorizadas, borrado o anonimización y propagación a DB, MinIO (incluidas versiones), IdP, exportaciones y cachés. Registrar ejecución sin retener los datos borrados en el log. |
| ☐ Antes de cualquier reapertura y en simulacros periódicos | Integrador, Infra y jurídico | Acceso y caducidad de copias, restauración segregada, reaplicación de revocaciones/supresiones mediante registro mínimo antes de reabrir, eliminación de copias vencidas y flujo de incidentes. Aprobar periodicidad, evidencias y responsables. |

Referencias: [`CONTRACTS.md`](../../CONTRACTS.md#mapa-de-responsabilidades), [`docs/SEGURIDAD_ANTES_DE_PRODUCCION.md`](../../docs/SEGURIDAD_ANTES_DE_PRODUCCION.md).
