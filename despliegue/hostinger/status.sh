#!/usr/bin/env bash
# Estado de Abre tu cocina en el VPS: contenedor, memoria, versión, proxy, certificado, sitio público y último respaldo.
# USO: status.sh [prod|stg]   (sin argumento: los dos)
AQUI="$(cd "$(dirname "$0")" && pwd)"
for E in ${1:-prod stg}; do
  (
    source "$AQUI/lib.sh" "$E"
    echo "━━ $E · ${HOSTS[*]}"
    if ! docker inspect "$CONTENEDOR" >/dev/null 2>&1; then echo "  contenedor: no existe"; exit 0; fi
    echo "  contenedor: $(docker inspect -f '{{.State.Status}} · {{.State.Health.Status}} · desde {{.State.StartedAt}}' "$CONTENEDOR")"
    echo "  versión:    $(cat "$DIR/VERSION" 2>/dev/null) (anterior: $(cat "$DIR/VERSION.anterior" 2>/dev/null || echo ninguna))"
    echo "  recursos:   $(docker stats --no-stream --format '{{.CPUPerc}} CPU · {{.MemUsage}}' "$CONTENEDOR")"
    docker exec "$PROXY" wget -q -O /dev/null "http://$CONTENEDOR:8080/salud" && echo "  proxy:      alcanza el contenedor" || echo "  proxy:      ❌ NO alcanza el contenedor"
    [ -f "$NGINX_CONF_DIR/$VHOST" ] && echo "  vhost:      $VHOST instalado" || echo "  vhost:      ❌ falta $VHOST (¿lo borró un despliegue de n8n? corre deploy.sh $E)"
    VENCE="$(echo | timeout 5 openssl s_client -connect 127.0.0.1:443 -servername "${HOSTS[0]}" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
    echo "  certificado: ${VENCE:-sin TLS}"
    PUB="$(curl -s -o /dev/null -w '%{http_code} en %{time_total}s' --max-time 10 "https://${HOSTS[0]}/salud" 2>/dev/null)" || PUB="sin respuesta (¿DNS?)"
    echo "  público:    https://${HOSTS[0]}/salud → $PUB"
    [ -f "$DIR/respaldos/estado.json" ] && echo "  respaldo:   $(python3 -c 'import json,sys;d=json.load(open(sys.argv[1]));print(d["estado"],"·",d["fin"],"·",d["datos"],"datos · nube:",d["nube"],d["error"])' "$DIR/respaldos/estado.json")" \
      || echo "  respaldo:   ninguno todavía"
  )
done
