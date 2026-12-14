#!/usr/bin/env bash
# CRM RAH VZLA · Arranque local en un comando (desarrollo, datos ficticios).
#
# Levanta el stack Docker con los overrides de puertos (los 5432/8000/8080/3000
# suelen estar ocupados por otros proyectos), aplica migraciones Alembic y seeds,
# y arranca el frontend en modo real en http://localhost:3100.
#
# Uso:
#   scripts/dev-up.sh              # stack + migraciones + seeds + frontend (3100)
#   scripts/dev-up.sh --sin-front  # solo stack, migraciones y seeds
#
# Variables opcionales:
#   COMPOSE_PROJECT_NAME   Proyecto Docker (defecto: crm-rah-verif, el que ya
#                          tiene los datos migrados; NO se borran volúmenes).
#   FRONT_PORT             Puerto del frontend (defecto: 3100).
#
# Nunca ejecuta `docker compose down -v` ni para contenedores de otros proyectos.
set -euo pipefail

cd "$(dirname "$0")/.."
RAIZ="$PWD"

export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-crm-rah-verif}"
FRONT_PORT="${FRONT_PORT:-3100}"
SIN_FRONT=0
[ "${1:-}" = "--sin-front" ] && SIN_FRONT=1

if [ ! -f .env ]; then
  echo "Falta .env: copia .env.example a .env y revisa los valores DEV." >&2
  exit 1
fi
# shellcheck disable=SC1091
set -a; . ./.env; set +a

POSTGRES_DB="${POSTGRES_DB:-rah_vzla}"
POSTGRES_USER="${POSTGRES_USER:-rah_dev}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD no está en .env}"

COMPOSE=(docker compose -f compose.yaml
  -f backend/e2e/compose/reset-ports.yaml
  -f backend/e2e/compose/e2e-ports.yaml)

echo "== Levantando stack (proyecto $COMPOSE_PROJECT_NAME; Postgres 15432, Keycloak 18080, backend 18000) =="
OIDC_ISSUER="http://localhost:18080/realms/crm-rah-dev" \
  "${COMPOSE[@]}" up -d --build postgres minio minio-init keycloak backend

echo "== Esperando PostgreSQL =="
for _ in $(seq 1 60); do
  if "${COMPOSE[@]}" exec -T postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
"${COMPOSE[@]}" exec -T postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"

echo "== Migraciones Alembic (upgrade head) =="
if command -v alembic >/dev/null 2>&1; then
  ALEMBIC=(alembic)
elif python3 -c 'import alembic' >/dev/null 2>&1; then
  ALEMBIC=(python3 -m alembic)
else
  echo "No se encontró Alembic. Instálalo en tu venv: pip install alembic 'psycopg[binary]'" >&2
  exit 1
fi
(cd db && DATABASE_URL="postgresql+psycopg://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:15432/${POSTGRES_DB}" \
  "${ALEMBIC[@]}" upgrade head)

echo "== Seeds DEV (idempotentes) =="
"${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  < db/seeds/0001_sprint02_seeds.sql >/dev/null
echo "Seeds aplicados."

echo "== Esperando backend y Keycloak (Keycloak puede tardar minutos) =="
for _ in $(seq 1 90); do
  if curl -fsS http://localhost:18000/health >/dev/null 2>&1; then break; fi
  sleep 2
done
curl -fsS http://localhost:18000/health && echo " <- backend OK"
for _ in $(seq 1 150); do
  if curl -fsS http://localhost:18080/realms/crm-rah-dev/.well-known/openid-configuration >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
curl -fsS http://localhost:18080/realms/crm-rah-dev/.well-known/openid-configuration >/dev/null \
  && echo "Keycloak OK (realm crm-rah-dev)"

if [ "$SIN_FRONT" = "1" ]; then
  echo "Stack listo sin frontend. Backend: http://localhost:18000/docs · Keycloak: http://localhost:18080"
  exit 0
fi

echo "== Frontend en modo real en http://localhost:${FRONT_PORT} =="
cd "$RAIZ/frontend"
if [ ! -d node_modules ]; then
  npm ci --ignore-scripts --no-audit --no-fund
fi
NEXT_PUBLIC_USE_MOCKS=false npm run build
echo "Abre http://localhost:${FRONT_PORT} y entra con un usuario DEV (ver infra/README.md)."
APP_URL="http://localhost:${FRONT_PORT}" \
API_BASE_URL="http://localhost:18000" \
OIDC_ISSUER="http://localhost:18080/realms/crm-rah-dev" \
OIDC_CLIENT_ID="crm-rah-app" \
OIDC_ALLOW_INSECURE_LOCALHOST=true \
  npm run start -- -p "$FRONT_PORT"
