# Abre tu cocina en el VPS de Hostinger

Mismo modelo que CronoDent y Mis Cuentas: **carpeta propia, contenedor propio y vhost propio** en el `nginx-proxy` compartido de n8n. Sin puertos al host; Cloudflare enfrente.

```
~/abretucocina/
├── codigo/                 git clone de este repo (de aquí salen los scripts; deploy.sh construye con git archive)
├── prod/   y   stg/
│   ├── .env                (600) llaves de ESE ambiente; nunca en el repo
│   ├── datos/              (700, uid 1000) los JSON: cuentas, cocinas, pedidos…
│   ├── respaldos/          tar.gz diarios + estado.json
│   ├── compose.yaml, compose.env, VERSION, VERSION.anterior   (los escribe deploy.sh)
~/n8n-compose/nginx/conf.d/abretucocina.conf, stg-abretucocina.conf   (los instala deploy.sh)
~/n8n-compose/nginx/certs/abretucocina/fullchain.pem, privkey.pem    (certificado de origen de Cloudflare)
```

| Script | Para qué |
| --- | --- |
| `deploy.sh prod\|stg [rama\|commit]` | Construye esa versión, la levanta, espera a que esté sana (si no, **regresa sola** a la anterior) e instala el vhost con `nginx -t` y vuelta atrás |
| `deploy.sh prod\|stg --volver` | Regresa a la versión anterior |
| `mudanza.sh prod\|stg [--reemplazar]` | Trae todos los datos de un sitio de Netlify (pide el token sin mostrarlo) |
| `respaldo.sh prod\|stg [--sin-nube]` | Respaldo verificado, local y en Drive cifrado |
| `status.sh [prod\|stg]` | Contenedor, memoria, versión, proxy, certificado, sitio público y último respaldo |

Límites por contenedor: prod 0.5 CPU y 384 MB; stg 0.25 CPU y 256 MB (usa unos 20 MB en reposo). Sistema de archivos de solo lectura salvo `/datos`, sin privilegios, sin puertos propios.

## ⛔ Antes de todo: el VPS tiene la CPU limitada

Hostinger avisó por correo que el VPS gastó sus créditos de CPU: lo limitó el 15 de noviembre de 2026 y el 19 puso un **límite más estricto** que no se quita solo. Mientras siga, todo el servidor va más lento (n8n, Mis Cuentas, CronoDent) y sumar Abre tu cocina lo empeora. Si se quita el límite sin arreglar la causa, regresa.

No se hace ningún paso de esta guía hasta que esto quede resuelto:

1. En hPanel → VPS → **Uso de CPU**: ver si el límite sigue activo y desde cuándo sube el consumo.
2. Por SSH, ver quién come la CPU:
   ```bash
   top -o %CPU            # procesos del sistema
   docker stats --no-stream   # consumo por contenedor
   ```
   Lo sospechoso: un flujo de n8n en bucle o con disparador muy frecuente, Postgres de n8n sin limpiar ejecuciones viejas (`EXECUTIONS_DATA_PRUNE`), MySQL de CronoDent, o algo que no reconozcas (correr el escáner de malware de hPanel).
3. Corregir la causa y, ya con el consumo bajo, quitar el límite en hPanel (se puede una vez por semana).
4. Dejar pasar unos días con la gráfica tranquila. Entonces sí, el paso 1 (staging).

**Revisión del 21 de diciembre de 2026 (por SSH, con `sar`):** del 13 al 21 de diciembre la CPU promedió 5–7 % de uso por día, con robo del hipervisor (*steal*) de 1–3 %, y el servidor se reinició el 18. La causa de noviembre ya no está presente. En hPanel → Uso del servidor la gráfica de CPU está plana (menos de 10 %) del 24 de noviembre al 21 de diciembre y no aparece ningún límite ni botón para quitarlo: **resuelto**. La causa de mediados de noviembre no quedó registrada; si vuelve el correo, repetir los pasos de arriba.

Abre tu cocina pesa poco (en la prueba local usó ~20 MB de RAM y casi nada de CPU, y aquí queda topado a 0.5 CPU en producción y 0.25 en pruebas), pero la *consulta* de Mis pedidos cada 8 segundos es tráfico constante. Si la CPU del VPS ya está al límite, conviene subir de plan (KVM 2) o quedarse en Netlify por ahora.

## ⚠️ Antes de decidir: el VPS está en Malasia

Desde México, conectar con el VPS tarda **~300 ms** contra ~110 ms de Netlify (medido el 2026-12-21). Con Cloudflare enfrente, las páginas y archivos con `?v=` se sirven desde México, pero **cada llamada a `/api` va y viene a Kuala Lumpur** (+250–300 ms). Se nota poco en esta app, pero se nota. Si Hostinger permite cambiar el VPS a un centro de datos en América, conviene hacerlo antes (también le ayuda a CronoDent y a n8n).

## Una sola vez en el servidor (usuario `ubuntu`)

1. **Código:**
   ```bash
   git clone -b main https://github.com/robertoazrael/abre-tu-cocina.git ~/abretucocina/codigo
   mkdir -p ~/abretucocina/prod ~/abretucocina/stg
   ```
   (Mientras la rama `hostinger` no esté en `main`, clona con `-b hostinger`.) Para tener los scripts al día: `git -C ~/abretucocina/codigo pull`.

2. **Llaves de cada ambiente:** copia `~/abretucocina/codigo/.env.example` a `~/abretucocina/stg/.env` y a `~/abretucocina/prod/.env`, llénalos con **los mismos valores que tiene ese sitio en Netlify** y `chmod 600`. **Ojo:** Netlify marca como secretas las llaves (`GEMINI_API_KEY`, `RESEND_API_KEY`, `R2_LLAVE`, `R2_SECRETO`, `CLAVE_ADMIN`) y nunca devuelve su valor: ni la página ni `netlify env:list` (sale `****…`). Esas se sacan de su servicio (Resend, Google AI Studio, Cloudflare R2) o de tu gestor de contraseñas; las demás sí se pueden copiar. Cambia `URL_PUBLICA` (`https://stg.abretucocina.com` y `https://abretucocina.com`). No pongas `DATOS_DIR`, `PORT` ni `CONFIAR_PROXY`: los fija el compose.

3. **Certificado de origen de Cloudflare** (no caduca en 15 años y no depende del DNS, así el cambio de producción no tiene hueco sin https): Cloudflare → abretucocina.com → SSL/TLS → Origin Server → *Create Certificate* (RSA, `abretucocina.com` y `*.abretucocina.com`). Guarda el certificado como `~/n8n-compose/nginx/certs/abretucocina/fullchain.pem` y la llave como `privkey.pem` (`chmod 600`). Solo funciona con los registros en modo **Proxied** (nube naranja).
   *Alternativa:* Let's Encrypt con `certbot --webroot -w /home/ubuntu/n8n-compose/nginx/www` como CronoDent, y `ATC_CERT_DIR=/etc/letsencrypt/live/<dominio>` al correr deploy.sh.

4. **Proteger los vhosts del despliegue de n8n.** El workflow de `n8napprepo` hace `rsync --delete` de `nginx/conf.d/`. Agrega en `.github/workflows/deploy.yml`, junto a las de Mis Cuentas y CronoDent:
   ```
   # Vhosts de Abre tu cocina: los instala deploy.sh de ~/abretucocina; no son de este repo.
   --exclude='nginx/conf.d/*abretucocina.conf'
   ```
   **Antes** del primer deploy. Si se te pasa, `status.sh` avisa y `deploy.sh` lo reinstala.

5. **Respaldo cifrado en Drive:** `rclone config` → nuevo remote `abretucocina-crypt`, tipo `crypt`, sobre `gdrive-personal:Backups/abretucocina/cifrado`, con dos contraseñas nuevas guardadas en tu gestor de contraseñas (sin ellas el respaldo no se puede abrir).

6. **Cron**, solo producción (staging no se respalda: son datos de prueba). `crontab -e` de `ubuntu`; CronoDent respalda a las 4:30. Se guardan 7 en el VPS y 30 días en Drive; para cambiarlo, anteponer `DIAS_NUBE=… DIAS_LOCAL=…` (ver «Respaldos» en el manual, Operación):
   ```
   0 5 * * * /home/ubuntu/abretucocina/codigo/despliegue/hostinger/respaldo.sh prod >> /home/ubuntu/abretucocina/prod/respaldos/respaldo.log 2>&1
   ```

## Paso 1: el sitio de pruebas

1. Cloudflare → DNS: registro **A** `stg` → IP del VPS, **Proxied**. SSL/TLS → modo **Full (strict)**. Antes de cambiarlo revisa el modo actual: aplica a toda la zona. Los registros de Netlify en modo *DNS only* no se ven afectados; los de correo (MX, SPF, DKIM de Resend) tampoco.
2. `~/abretucocina/codigo/despliegue/hostinger/deploy.sh stg hostinger`
3. Opcional, para probar con datos: `mudanza.sh stg` con el *Project ID* del sitio `abre-tu-cocina-stg` y un token personal de Netlify (revócalo al terminar).
4. Prueba en el celular, en `https://stg.abretucocina.com`:
   - entrar con código (el enlace del correo debe llevar a `stg.abretucocina.com`);
   - armar una cocina con IA y subir una foto (va al R2 de pruebas);
   - publicar el menú y hacer un pedido desde otro celular;
   - activar avisos 🔔 (es otro dominio: hay que activarlos de nuevo);
   - `/admin` → Salud (variables y servicios en «bien») y Uso;
   - `status.sh stg`: memoria y tiempo de respuesta.
5. El sitio de pruebas de Netlify sigue igual; se puede borrar cuando ya no haga falta.

## Paso 2: producción (el día del cambio)

Antes: la rama `hostinger` fusionada a `main` **y publicada en Netlify** (`npm run deploy:app`), porque el modo `SOLO_LECTURA` tiene que existir allá.

1. **Un día antes:** `deploy.sh prod main`. Queda corriendo sin DNS ni datos; nadie la ve.
2. **A una hora tranquila**, en Netlify (sitio `abre-tu-cocina`): variable `SOLO_LECTURA=1` y `npm run deploy:app`. Desde ese momento se puede ver todo pero nada se guarda («Estamos cambiando de casa unos minutos»).
3. En el VPS: `mudanza.sh prod`. Compara los números de «Antes/Después» con el panel de Netlify.
4. Cloudflare → DNS: `abretucocina.com` → registro **A** a la IP del VPS, **Proxied** (en lugar del registro de Netlify). El cambio es casi inmediato.
5. Revisa: `status.sh prod`, entrar, abrir un menú real, un pedido de prueba, `/admin` → Números iguales a los de Netlify. Los avisos al celular siguen funcionando (mismo dominio y mismas llaves VAPID, que viajan con los datos) y las sesiones también.
6. **Netlify se queda 2–4 semanas en `SOLO_LECTURA=1`** como respaldo: quien todavía tenga el DNS viejo no puede guardar nada allá.

**Para regresar a Netlify:** copiar los datos de vuelta con el contenedor (`docker run --rm --user 1000 -e NETLIFY_AUTH_TOKEN -e NETLIFY_SITE_ID -v ~/abretucocina/prod/datos:/datos:ro abretucocina:$(cat ~/abretucocina/prod/VERSION) node scripts/mudanza.mjs /datos netlify --reemplazar`), quitar `SOLO_LECTURA` en Netlify, volver a publicar ahí y regresar el DNS.

## Publicar cambios después de la mudanza

Reemplaza a `netlify deploy` y a `npm run deploy:app`:

```bash
ssh ubuntu@<IP del VPS> ~/abretucocina/codigo/despliegue/hostinger/deploy.sh stg <rama>
ssh ubuntu@<IP del VPS> ~/abretucocina/codigo/despliegue/hostinger/deploy.sh prod main
```

Rama → `deploy.sh stg <rama>` → lo pruebas → fusión a `main` → `deploy.sh prod main`. Si algo sale mal: `deploy.sh prod --volver`. Cambiar una variable en `.env` también se aplica con `deploy.sh` (recrea el contenedor).

## Qué cambia y qué no

| No cambia | Cambia |
| --- | --- |
| Fotos en R2, correos con Resend, Gemini, llaves VAPID, el código de la app | Dónde corre: VPS en vez de Netlify Functions + Blobs |
| `abretucocina.com` y sus enlaces `/m/…` | Ya no hay límite de 125,000 llamadas ni riesgo de pausar la cuenta de Netlify |
| `proyecto.abretucocina.com` (se queda en Netlify) | Respaldos diarios cifrados propios; registros con `docker logs abretucocina-prod` |
| Las pruebas (`npm test`) | El tope diario de IA (`LIMITE_TOTAL`) se reinicia cada día; antes era por instancia |
