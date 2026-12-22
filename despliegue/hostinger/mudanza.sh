#!/usr/bin/env bash
# Trae TODOS los datos de un sitio de Netlify (Netlify Blobs) a ~/abretucocina/<ambiente>/datos.
# No borra nada en Netlify. Detiene el contenedor mientras copia. Las fotos viven en R2 y no se mueven.
# El token se pide sin mostrarse, viaja sólo como variable de entorno y no se guarda. Revócalo al terminar.
# USO (ubuntu): mudanza.sh prod|stg [--reemplazar]     --reemplazar: lo de Netlify gana sobre lo que ya haya aquí
AQUI="$(cd "$(dirname "$0")" && pwd)"
source "$AQUI/lib.sh" "${1:-}"
VERSION="$(cat "$DIR/VERSION" 2>/dev/null || true)"
[ -n "$VERSION" ] || { echo "❌ Primero corre deploy.sh $ENTORNO"; exit 1; }
EXTRA=(); [ "${2:-}" = --reemplazar ] && EXTRA=(--reemplazar)

read -rp "Site ID del sitio de Netlify de $ENTORNO (Project configuration → Project ID): " SITIO
read -rsp "Token personal de Netlify (no se muestra ni se guarda): " TOKEN; echo
[ -n "$SITIO" ] && [ -n "$TOKEN" ] || { echo "❌ Faltan datos"; exit 1; }

contar() {
  docker run --rm --user "$UID_APP" -v "$DIR/datos:/datos:ro" --entrypoint sh "abretucocina:$VERSION" -c \
    'for d in /datos/*/; do [ -d "$d" ] && echo "  $(basename "$d"): $(find "$d" -type f -name "*.json" | wc -l)"; done; true'
}
echo "Antes:"; contar || true
echo "⏸️ Deteniendo $CONTENEDOR mientras se copia"
docker stop "$CONTENEDOR" >/dev/null || true
trap 'docker start "$CONTENEDOR" >/dev/null && echo "▶️ $CONTENEDOR arrancado"' EXIT
NETLIFY_AUTH_TOKEN="$TOKEN" NETLIFY_SITE_ID="$SITIO" docker run --rm --user "$UID_APP" \
  -e NETLIFY_AUTH_TOKEN -e NETLIFY_SITE_ID -v "$DIR/datos:/datos" \
  "abretucocina:$VERSION" node scripts/mudanza.mjs netlify /datos "${EXTRA[@]}"
unset TOKEN
echo "Después:"; contar
echo "ℹ️ Revoca el token en Netlify (User settings → Applications) si ya no lo vas a usar."
