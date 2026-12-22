#!/usr/bin/env bash
# Construye Abre tu cocina desde una rama o commit del repo, lo levanta y pone su vhost en el nginx-proxy compartido
# (nginx -t con vuelta atrás, para no tumbar a n8n, Mis Cuentas ni CronoDent). Si la versión nueva no arranca sana,
# regresa sola a la anterior.
# USO (ubuntu): deploy.sh prod|stg [rama|commit]     por omisión main
#               deploy.sh prod|stg --volver           regresa a la versión anterior
AQUI="$(cd "$(dirname "$0")" && pwd)"
source "$AQUI/lib.sh" "${1:-}"
REF="${2:-main}"

[ -f "$DIR/.env" ] || { echo "❌ Falta $DIR/.env (copia .env.example, llénalo y chmod 600)"; exit 1; }
[ "$(stat -c %a "$DIR/.env")" = 600 ] || { echo "⚠️ $DIR/.env no es 600: lo corrijo"; chmod 600 "$DIR/.env"; }
mkdir -p "$DIR/datos" "$DIR/respaldos"; chmod 700 "$DIR" "$DIR/respaldos"
exec 9>"$DIR/.deploy.lock"; flock -n 9 || { echo "❌ Ya hay un deploy de $ENTORNO en curso"; exit 1; }
ACTUAL="$(cat "$DIR/VERSION" 2>/dev/null || true)"

# ---------- 1. Imagen ----------
if [ "$REF" = --volver ]; then
  VERSION="$(cat "$DIR/VERSION.anterior" 2>/dev/null || true)"
  [ -n "$VERSION" ] || { echo "❌ No hay versión anterior"; exit 1; }
  docker image inspect "abretucocina:$VERSION" >/dev/null 2>&1 || { echo "❌ Ya no existe la imagen $VERSION"; exit 1; }
else
  git -C "$CODIGO" fetch --quiet --prune origin
  COMMIT="$(git -C "$CODIGO" rev-parse --verify --quiet "origin/$REF^{commit}" || git -C "$CODIGO" rev-parse --verify "$REF^{commit}")"
  VERSION="$ENTORNO-${COMMIT:0:12}"
  if docker image inspect "abretucocina:$VERSION" >/dev/null 2>&1; then
    echo "ℹ️ La imagen $VERSION ya existe"
  else
    FUENTE="$(mktemp -d)"; trap 'rm -rf "$FUENTE"' EXIT
    git -C "$CODIGO" archive "$COMMIT" | tar -x -C "$FUENTE"
    echo "🔨 Construyendo $VERSION ($REF)"
    nice -n 10 docker build --pull -q -t "abretucocina:$VERSION" "$FUENTE" >/dev/null
  fi
fi

# ---------- 2. Datos con el dueño correcto (el contenedor corre como «node», uid 1000) ----------
if [ "$(stat -c %u:%a "$DIR/datos")" != "$UID_APP:700" ]; then
  docker run --rm --user 0 -v "$DIR/datos:/datos" --entrypoint sh "abretucocina:$VERSION" -c "chown -R $UID_APP:$UID_APP /datos && chmod 700 /datos"
fi

# ---------- 3. Levantar y esperar a que esté sano ----------
levantar() {
  cat >"$DIR/compose.env" <<EOF
IMAGEN=abretucocina:$1
CONTENEDOR=$CONTENEDOR
MEMORIA=$MEMORIA
CPUS=$CPUS
HEAP_MB=$HEAP_MB
RED=$RED
EOF
  install -m 644 "$AQUI/compose.yaml" "$DIR/compose.yaml"
  "${COMPOSE[@]}" up -d --remove-orphans --quiet-pull
  for _ in $(seq 1 40); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$CONTENEDOR" 2>/dev/null)" = healthy ] && return 0
    sleep 3
  done
  return 1
}
if levantar "$VERSION"; then
  echo "✅ $CONTENEDOR sano con $VERSION"
else
  echo "❌ $VERSION no arrancó sana. Últimos registros:"; docker logs --tail 40 "$CONTENEDOR" 2>&1 || true
  if [ -n "$ACTUAL" ] && [ "$ACTUAL" != "$VERSION" ]; then
    echo "↩️ Regresando a $ACTUAL"; levantar "$ACTUAL" && echo "✅ De vuelta en $ACTUAL"
  fi
  exit 1
fi
if [ "$ACTUAL" != "$VERSION" ]; then
  [ -n "$ACTUAL" ] && echo "$ACTUAL" >"$DIR/VERSION.anterior"
  echo "$VERSION" >"$DIR/VERSION"
fi

# ---------- 4. Vhost en el nginx-proxy ----------
if docker exec "$PROXY" test -e "$CERT_DIR/fullchain.pem"; then PLANTILLA=vhost.conf.template; TLS=1
else PLANTILLA=vhost-http.conf.template; TLS=0; echo "ℹ️ No hay certificado en $CERT_DIR: vhost sólo HTTP (ver README)."; fi

valida() { grep -E '^[0-9a-f.:]+/[0-9]{1,3}$'; }
IPS="$( { curl -fsS --max-time 10 https://www.cloudflare.com/ips-v4; echo; curl -fsS --max-time 10 https://www.cloudflare.com/ips-v6; } 2>/dev/null | valida || true)"
[ "$(echo "$IPS" | grep -c .)" -ge 10 ] || IPS="$(valida <"$AQUI/nginx/cloudflare-ips.txt")"
REALIP="$(echo "$IPS" | sed 's/.*/  set_real_ip_from &;/')"

NUEVO="$(mktemp)"
awk -v r="$REALIP" '$0 == "__REALIP__" { print r; next } { print }' "$AQUI/nginx/$PLANTILLA" \
  | sed -e "s#__HOSTS__#${HOSTS[*]}#g" -e "s#__PRINCIPAL__#${HOSTS[0]}#g" -e "s#__CERT_DIR__#$CERT_DIR#g" -e "s#__UPSTREAM__#$CONTENEDOR#g" \
        -e "s#__ENTORNO__#$ENTORNO#g" -e "s#__EXTRA__#$EXTRA#g" >"$NUEVO"
DESTINO="$NGINX_CONF_DIR/$VHOST"
if ! cmp -s "$NUEVO" "$DESTINO"; then
  ANTES=""; [ -f "$DESTINO" ] && { ANTES="$(mktemp)"; cp "$DESTINO" "$ANTES"; }
  install -m 644 "$NUEVO" "$DESTINO"
  if ! docker exec "$PROXY" nginx -t; then
    echo "❌ nginx -t falló: se restaura el vhost anterior para no afectar a los demás sitios."
    if [ -n "$ANTES" ]; then cp "$ANTES" "$DESTINO"; else rm -f "$DESTINO"; fi
    docker exec "$PROXY" nginx -t; exit 1
  fi
  docker exec "$PROXY" nginx -s reload; echo "🔁 nginx-proxy recargado con $VHOST"; sleep 2
fi
rm -f "$NUEVO"

docker exec "$PROXY" wget -q -O /dev/null "http://$CONTENEDOR:8080/salud" \
  && echo "✅ nginx-proxy alcanza $CONTENEDOR" || { echo "❌ nginx-proxy no alcanza $CONTENEDOR (¿misma red $RED?)"; exit 1; }
if [ "$TLS" = 1 ]; then
  CODIGO_HTTP="$(curl -sk -o /dev/null -w '%{http_code}' --resolve "${HOSTS[0]}:443:127.0.0.1" "https://${HOSTS[0]}/api/agente" || echo 000)"
  [ "$CODIGO_HTTP" = 200 ] && echo "✅ https://${HOSTS[0]} responde en este servidor" || { echo "❌ https://${HOSTS[0]} respondió $CODIGO_HTTP"; exit 1; }
fi

# ---------- 5. Limpieza: se quedan la versión actual y la anterior ----------
ANTERIOR="$(cat "$DIR/VERSION.anterior" 2>/dev/null || true)"
docker images abretucocina --format '{{.Tag}}' | grep "^$ENTORNO-" | grep -vx -e "$VERSION" -e "${ANTERIOR:-ninguna}" \
  | xargs -r -I{} docker rmi -f "abretucocina:{}" >/dev/null || true
echo "✅ DEPLOY $ENTORNO TERMINADO · $VERSION · TLS: $TLS"
