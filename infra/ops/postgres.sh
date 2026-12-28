#!/usr/bin/env bash
set +x
set -euo pipefail
umask 077

fail() {
    printf '%s\n' "$*" >&2
    exit 1
}

usage() {
    fail 'Uso: postgres.sh backup CONTENEDOR_ORIGEN BASE ROL DIRECTORIO_PRIVADO
     postgres.sh verify ARCHIVO_DUMP ROL_PROPIETARIO_ORIGINAL'
}

is_identifier() {
    [[ $1 =~ ^[a-z_][a-z0-9_]{0,62}$ ]]
}

docker_host=${DOCKER_HOST:-}
if [[ -z "$docker_host" ]]; then
    docker_host=$(docker context inspect --format '{{.Endpoints.docker.Host}}') ||
        fail 'No se pudo resolver el contexto Docker.'
fi
[[ "$docker_host" == unix:///* && -S "${docker_host#unix://}" ]] ||
    fail 'Se requiere un socket Unix de Docker local.'
unset DOCKER_CONTEXT

docker_local() {
    docker --host "$docker_host" "$@"
}

backup_directory=
restore_container=
cleanup() {
    if [[ -n "$backup_directory" ]]; then
        rm -f -- "$backup_directory/.partial"
        rmdir -- "$backup_directory"
    fi
    if [[ -n "$restore_container" ]]; then
        docker_local rm -fv "$restore_container" >/dev/null 2>&1 ||
            fail "No se pudo retirar el contenedor descartable $restore_container."
    fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

backup() {
    local source=$1 database=$2 role=$3 parent=$4 eligible
    [[ "$source" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || fail 'Contenedor inválido.'
    is_identifier "$database" && is_identifier "$role" || fail 'Base o rol inválido.'
    [[ "$parent" = /* && -d "$parent" && ! -L "$parent" &&
        -n "$(find "$parent" -prune -type d -user "$(id -un)" -perm 0700 -print)" ]] ||
        fail 'Use un directorio absoluto, propio y con modo 0700.'

    local connection=(--no-password -h /var/run/postgresql -U "$role" -d "$database")
    eligible=$(docker_local exec "$source" psql -XAt -v ON_ERROR_STOP=1 "${connection[@]}" \
        -c "SELECT (rolsuper OR rolbypassrls) AND rolname <> 'rah_app'
            AND current_setting('server_version_num')::integer BETWEEN 160000 AND 169999
            FROM pg_roles WHERE rolname = current_user" 2>/dev/null) ||
        fail 'No se pudo comprobar la conexión PostgreSQL de respaldo.'
    [[ "$eligible" == t ]] || fail 'Se requiere PostgreSQL 16 y un rol de respaldo con acceso a todas las filas.'

    backup_directory=$(mktemp -d "$parent/pg-backup.XXXXXXXX")
    # Sin --enable-row-security: un respaldo incompleto por RLS debe fallar.
    docker_local exec "$source" pg_dump "${connection[@]}" --format=custom \
        >"$backup_directory/.partial" 2>/dev/null ||
        fail 'Falló pg_dump; no se publicó ningún respaldo.'
    docker_local exec -i "$source" pg_restore --list <"$backup_directory/.partial" >/dev/null 2>&1 ||
        fail 'No se pudo leer el catálogo del respaldo.'
    mv -- "$backup_directory/.partial" "$backup_directory/crm.dump"
    printf '%s\n' "$backup_directory/crm.dump"
    backup_directory=
}

verify() {
    local archive=$1 owner=$2 script_directory attempt
    [[ -f "$archive" && ! -L "$archive" && -r "$archive" && -s "$archive" ]] ||
        fail 'Se requiere un archivo local regular, legible y no vacío.'
    is_identifier "$owner" && [[ "$owner" != rah_app && "$owner" != rah_onboarding_consumo ]] ||
        fail 'Rol propietario inválido.'
    script_directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)

    # El archivo nunca se monta; el servidor nuevo solo escucha en su propio socket Unix.
    restore_container=$(docker_local run --detach --pull never --network none \
        -e "POSTGRES_USER=$owner" -e POSTGRES_DB=postgres -e POSTGRES_HOST_AUTH_METHOD=trust \
        postgres:16-alpine -c listen_addresses= 2>/dev/null) ||
        fail 'No se pudo crear el PostgreSQL descartable; se requiere postgres:16-alpine local.'
    for ((attempt = 0; attempt < 45; attempt++)); do
        # El entrypoint usa un servidor transitorio durante initdb. Esperar al proceso final.
        if docker_local exec "$restore_container" sh -c \
            'test "$(cat /proc/1/comm)" = postgres && pg_isready -q -U "$1" -d postgres' sh "$owner" \
            >/dev/null 2>&1; then
            break
        fi
        sleep 1
    done
    (( attempt < 45 )) || fail 'El PostgreSQL descartable no inició a tiempo.'

    local admin=(--no-password -h /var/run/postgresql -U "$owner")
    docker_local exec "$restore_container" psql -X -v ON_ERROR_STOP=1 "${admin[@]}" -d postgres \
        -c 'CREATE ROLE rah_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS' \
        -c 'CREATE ROLE rah_onboarding_consumo NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT' \
        >/dev/null 2>&1 || fail 'No se pudieron preparar los roles restringidos del ensayo.'
    docker_local exec "$restore_container" createdb "${admin[@]}" --template=template0 crm_restore \
        >/dev/null 2>&1 || fail 'No se pudo crear una base nueva de ensayo.'
    # Conservar propietarios y ACL. No usar --clean, --create, --no-owner ni --no-acl.
    docker_local exec -i "$restore_container" pg_restore "${admin[@]}" -d crm_restore \
        --single-transaction --exit-on-error <"$archive" >/dev/null 2>&1 ||
        fail 'Falló la restauración: revise integridad, roles, extensiones y compatibilidad.'
    docker_local exec -i "$restore_container" psql -X -q -v ON_ERROR_STOP=1 "${admin[@]}" -d crm_restore \
        <"$script_directory/verificar-restauracion.sql" 2>/dev/null ||
        fail 'No pasaron las comprobaciones de permisos o RLS.'
    printf '%s\n' 'Restauración PostgreSQL verificada en una base nueva descartable.'
}

case "${1:-}" in
    backup) [[ $# -eq 5 ]] || usage; backup "${@:2}" ;;
    verify) [[ $# -eq 3 ]] || usage; verify "${@:2}" ;;
    *) usage ;;
esac
