# shellcheck shell=bash
# Configuración común de los scripts de Abre tu cocina en el VPS. Se carga con: source "$(dirname "$0")/lib.sh" "$1"
# El primer argumento de cada script es el ambiente: prod o stg. Mismo modelo que CronoDent y Mis Cuentas:
# carpeta propia, contenedor propio y vhost propio en el nginx-proxy compartido (el de n8n).
set -Eeuo pipefail
ENTORNO="${1:-}"
case "$ENTORNO" in prod | stg) ;; *) echo "USO: $(basename "$0") prod|stg …" >&2; exit 2 ;; esac

BASE="${ATC_BASE:-/home/ubuntu/abretucocina}"
CODIGO="$BASE/codigo"                                  # git clone del repo público (solo se lee con git archive)
DIR="$BASE/$ENTORNO"                                   # .env (600), datos/ y respaldos/ de este ambiente
NGINX_CONF_DIR="${ATC_NGINX_CONF_DIR:-/home/ubuntu/n8n-compose/nginx/conf.d}"
PROXY="nginx-proxy"
RED="n8n-compose_default"
CONTENEDOR="abretucocina-$ENTORNO"
IMAGEN="abretucocina:$ENTORNO"
UID_APP=1000                                           # usuario «node» de la imagen

if [ "$ENTORNO" = prod ]; then
  HOSTS=(abretucocina.com www.abretucocina.com)   # el primero es el principal; www redirige a él
  VHOST="abretucocina.conf"
  MEMORIA="384m"; CPUS="0.5"; HEAP_MB=256
  EXTRA=""
else
  HOSTS=(stg.abretucocina.com)
  VHOST="stg-abretucocina.conf"
  MEMORIA="256m"; CPUS="0.25"; HEAP_MB=160
  EXTRA='add_header X-Robots-Tag "noindex, nofollow" always;'
fi
# Certificado: por omisión, el certificado de origen de Cloudflare (cubre abretucocina.com y *.abretucocina.com)
# guardado en ~/n8n-compose/nginx/certs/abretucocina/ → dentro del proxy /etc/nginx/certs/abretucocina/.
# Con Let's Encrypt: ATC_CERT_DIR=/etc/letsencrypt/live/<dominio>
CERT_DIR="${ATC_CERT_DIR:-/etc/nginx/certs/abretucocina}"

# Respaldos cifrados: un remote «crypt» de rclone (ver README). Sin él, solo se guardan en el servidor.
REMOTE="${ATC_REMOTE:-abretucocina-crypt:}$ENTORNO/"

COMPOSE=(docker compose -p "$CONTENEDOR" -f "$DIR/compose.yaml" --env-file "$DIR/compose.env")
