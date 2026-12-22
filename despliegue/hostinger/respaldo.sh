#!/usr/bin/env bash
# Respaldo de los datos de Abre tu cocina (mismo modelo que CronoDent y Mis Cuentas).
#  1. tar.gz de /datos sacado del contenedor (las escrituras son atómicas: archivo temporal + rename).
#  2. Verificación: gzip -t y que cada JSON se pueda leer.
#  3. Local: los últimos DIAS_LOCAL respaldos (7) en ~/abretucocina/<ambiente>/respaldos/.
#  4. Drive CIFRADO ($REMOTE): los de los últimos DIAS_NUBE días (30). Nada más viejo: no crece con los años.
#     Llevan teléfonos y CLABEs. Para cambiarlo, en la línea del cron: DIAS_NUBE=15 DIAS_LOCAL=5 …/respaldo.sh prod
#  5. estado.json sin datos personales.
# USO: respaldo.sh prod|stg [--sin-nube]
# Cron (ubuntu, solo producción): 0 5 * * * /home/ubuntu/abretucocina/codigo/despliegue/hostinger/respaldo.sh prod >> /home/ubuntu/abretucocina/prod/respaldos/respaldo.log 2>&1
AQUI="$(cd "$(dirname "$0")" && pwd)"
source "$AQUI/lib.sh" "${1:-}"
NUBE=1; [ "${2:-}" = --sin-nube ] && NUBE=0
DIAS_LOCAL="${DIAS_LOCAL:-7}"; DIAS_NUBE="${DIAS_NUBE:-30}"
[[ "$DIAS_LOCAL" =~ ^[1-9][0-9]*$ && "$DIAS_NUBE" =~ ^[1-9][0-9]*$ ]] || { echo "❌ DIAS_LOCAL y DIAS_NUBE deben ser números mayores que 0"; exit 1; }
umask 077
R_DIR="$DIR/respaldos"; mkdir -p "$R_DIR"; chmod 700 "$R_DIR"
exec 9>"$R_DIR/.lock"; flock -n 9 || { echo "$(date -Is) ya hay un respaldo en curso"; exit 1; }
INICIO=$(date +%s); NOMBRE="abretucocina-${ENTORNO}_$(date +%F_%H%M).tar.gz"
ESTADO=ok; ERROR=""; NUBE_OK=false
falla() { ESTADO=error; ERROR="$1"; echo "❌ $1"; }

libre="$(df -Pm "$R_DIR" | awk 'NR==2{print $4}')"
[ "$libre" -ge 1024 ] || falla "sólo $libre MB libres"
VERSION="$(cat "$DIR/VERSION" 2>/dev/null || true)"

if [ "$ESTADO" = ok ]; then
  if docker exec "$CONTENEDOR" true 2>/dev/null; then
    docker exec "$CONTENEDOR" tar -czf - -C /datos . >"$R_DIR/$NOMBRE" || falla "tar falló"
  else  # contenedor detenido: se lee el volumen con la misma imagen
    docker run --rm --user "$UID_APP" -v "$DIR/datos:/datos:ro" --entrypoint tar "abretucocina:$VERSION" -czf - -C /datos . >"$R_DIR/$NOMBRE" || falla "tar falló"
  fi
fi
if [ "$ESTADO" = ok ]; then
  gzip -t "$R_DIR/$NOMBRE" || falla "el tar.gz está dañado"
  ARCHIVOS="$(tar -tzf "$R_DIR/$NOMBRE" | grep -c '\.json$' || true)"
  [ "$ARCHIVOS" -gt 0 ] || falla "el respaldo no tiene datos"
  MALOS="$(python3 - "$R_DIR/$NOMBRE" <<'PY'
import json, sys, tarfile
malos = 0
with tarfile.open(sys.argv[1]) as t:
    for m in t:
        if m.isfile() and m.name.endswith('.json'):
            try: json.load(t.extractfile(m))
            except Exception: malos += 1
print(malos)
PY
)"
  [ "$MALOS" = 0 ] || falla "$MALOS archivos JSON no se pueden leer"
  ( cd "$R_DIR" && sha256sum "$NOMBRE" >"$NOMBRE.sha256" )
fi

{ ls -1t "$R_DIR"/abretucocina-"$ENTORNO"_*.tar.gz 2>/dev/null || true; } | tail -n +$((DIAS_LOCAL + 1)) | while read -r f; do rm -f -- "$f" "$f.sha256"; done

if [ "$ESTADO" = ok ] && [ "$NUBE" = 1 ]; then
  if rclone listremotes | grep -qx "${REMOTE%%:*}:"; then
    R=(nice -n 10 rclone --log-level NOTICE)
    if "${R[@]}" copy "$R_DIR/$NOMBRE" "${REMOTE}diario/" && "${R[@]}" copy "$R_DIR/$NOMBRE.sha256" "${REMOTE}diario/" \
       && rclone lsf "${REMOTE}diario/" | grep -qx "$NOMBRE"; then
      NUBE_OK=true
      "${R[@]}" delete "${REMOTE}diario/" --min-age "${DIAS_NUBE}d" --drive-use-trash=false || true
    else ESTADO=warn; ERROR="la subida a Drive falló"; fi
  else ESTADO=warn; ERROR="no existe el remote ${REMOTE%%:*}: (ver README)"; fi
fi

SALUD="$(docker inspect -f '{{.State.Health.Status}}' "$CONTENEDOR" 2>/dev/null || echo no-existe)"
[ "$SALUD" = healthy ] || [ "$ESTADO" = error ] || ESTADO=warn
cat >"$R_DIR/estado.json" <<JSON
{
  "estado": "$ESTADO",
  "ambiente": "$ENTORNO",
  "fin": "$(date -Is)",
  "segundos": $(( $(date +%s) - INICIO )),
  "archivo": "$NOMBRE",
  "tamano": "$(du -h "$R_DIR/$NOMBRE" 2>/dev/null | cut -f1 || echo 0)",
  "datos": ${ARCHIVOS:-0},
  "nube": $NUBE_OK,
  "version": "$VERSION",
  "salud": "$SALUD",
  "error": "$ERROR",
  "disco": "$(df -h / | awk 'NR==2 {print $3" usado, "$4" libre ("$5")"}')"
}
JSON
echo "$(date -Is) respaldo Abre tu cocina $ENTORNO: $ESTADO · $NOMBRE · ${ARCHIVOS:-0} datos · nube: $NUBE_OK ${ERROR:+· $ERROR}"
[ "$ESTADO" != error ]
