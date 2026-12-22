# Operación: publicar, vigilar y controlar el gasto

## Ambientes

| Ambiente | Dirección | Sitio Netlify | Fotos (R2) | Para qué |
| --- | --- | --- | --- | --- |
| Local | `http://localhost:8788` | — | almacén local | Desarrollar (`npm run dev`) |
| Pruebas | `abre-tu-cocina-stg.netlify.app` | `abre-tu-cocina-stg` | `abretucocina-fotos-stg` | Probar antes de producción, con sus propios datos |
| Producción | `abretucocina.com` | `abre-tu-cocina` | `abretucocina-fotos` | Usuarias reales |
| Presentación | `proyecto.abretucocina.com` | otro sitio | — | Página del proyecto |

## Cómo se publica un cambio

```mermaid
flowchart LR
  R[Rama por tema] --> T[npm test]
  T --> S[Publicar en pruebas<br/>stg]
  S --> P{¿Lo probó<br/>el dueño?}
  P -- no --> R
  P -- sí --> F[git merge --no-ff a main<br/>+ push]
  F --> PR[npm run deploy:app<br/>producción]
  PR --> V[Revisar producción]
```

```bash
# Pruebas
node scripts/construir.mjs && netlify deploy --prod --dir .publicar --functions netlify/functions --site <id del sitio stg> --message "rama X"
# Producción (la carpeta del repo está ligada al sitio de producción)
npm run deploy:app
```

- Los sitios **no se publican solos** con git: siempre es un comando. Lo de GitHub (pruebas, Dependabot) solo revisa.
- `scripts/construir.mjs` copia `public/` a `.publicar/` y agrega `?v=<hash>` a `app.js`, `app.css`, `admin.js` y `admin.css` para que el celular no se quede con la versión vieja.
- **Cambiar una variable de entorno exige volver a publicar** para que la función la tome.

## Variables de entorno

| Variable | Para qué | Secreta |
| --- | --- | --- |
| `GEMINI_API_KEY` | IA. Sin ella, modo de ejemplo | Sí |
| `GEMINI_MODEL` | Modelos en orden de preferencia (respaldo) | No |
| `RESEND_API_KEY` | Correos (códigos). Sin ella nadie entra en producción | Sí |
| `CORREO_DE`, `CORREO_SOPORTE` | Remitente y destino de ayuda | No |
| `ADMIN_CORREOS` | Quién entra a `/admin` | No |
| `CLAVE_ADMIN` | CSV y cambio de correo por script (heredado) | Sí |
| `LIMITE_COCINAS`, `LIMITE_POR_IP`, `LIMITE_TOTAL` | Topes de IA | No |
| `R2_CUENTA` (o `R2_ENDPOINT`), `R2_LLAVE`, `R2_SECRETO`, `R2_ESPACIO` | Fotos en Cloudflare R2 | Llave y secreto |
| `FOTOS_URL` | Servir fotos directo desde R2 (opcional) | No |
| `MODO_EJEMPLO` | 1 = sin IA aunque haya llave | No |
| `URL_PUBLICA`, `CONFIAR_PROXY`, `DATOS_DIR`, `PORT` | Solo fuera de Netlify | No |

`/admin → Salud → Variables` muestra cuáles están puestas en ese sitio (nunca su valor).

## Monitoreo

| Qué | Dónde | Qué mirar |
| --- | --- | --- |
| Servicios | `/admin → Salud` | Gemini, Resend y R2 en «bien»; avisos y asistentes |
| Gasto y fallas de IA | `/admin → Uso` | % de fallas, llamadas por día y hora |
| Correos | `/admin → Uso` | Hoy contra 100, mes contra 3,000 |
| Espacio | `/admin → Uso → Medir` | Datos y fotos contra 10 GB de R2 |
| Seguridad | `/admin → Salud → Versiones`; Dependabot en GitHub | Avisos de osv.dev, fin de soporte de Node |
| Vencimientos | `/admin → Salud → Vencimientos` | Tokens, dominio, cuentas gratis |
| Errores | Netlify → Logs de la función `api` | `[agente]`, `[correo]`, `[fotos]`, `[salud]`, `[uso]` (sin datos personales). En el plan actual guarda poco tiempo |
| Límites de Netlify | Netlify → Usage & billing → Functions y Bandwidth | Invocaciones del mes contra 125,000 por sitio |
| Gasto de Gemini | Google AI Studio → Billing | Costo real por día |
| Correos | Resend → Emails | Rebotes, spam |

## Capas gratis y costos

| Servicio | Gratis | Qué pasa al llegar | Cómo se controla aquí |
| --- | --- | --- | --- |
| **Netlify** (cuenta en el plan **Free Legacy**, creada en mayo de 2025) | Por mes: **125,000 invocaciones de función por sitio**, 100 GB de tráfico, 300 minutos de build (no los usamos: se publica desde la computadora), 1 millón de Edge Functions | **Se pausan TODOS los sitios de la cuenta** («Site not available») hasta el siguiente mes, o hasta pasar a un plan de pago. Avisa por correo al 50, 75, 90 y 100 % | Bajar el sondeo de Mis pedidos; vigilar *Functions* en Usage; separar Abre tu cocina en su propia cuenta para no arrastrar a los otros proyectos. Pasar a un plan de pago cambia al plan de créditos y **no tiene regreso** |
| **Gemini** | Capa gratis con límites bajos (y Google puede usar esos datos para mejorar sus productos); de pago por millón de tokens | 429: se prueba otro modelo; después, llenar a mano | Interruptor de IA, `LIMITE_*`, 2 cocinas, relato ≤ 2,500, modelo «lite» |
| **Resend** | 100 correos al día, 3,000 al mes | **Ya no salen códigos: nadie entra** | Uso → correos; pasar a plan de pago antes de lanzar campañas |
| **Cloudflare R2** | 10 GB al mes, 1 millón de escrituras y 10 millones de lecturas; salida gratis | Se cobra por GB extra | Fotos recortadas a 800×800 (~100 KB): ~100,000 fotos en 10 GB |
| **GitHub** | Repos y Actions en repos públicos | — | — |
| **Dominio** | Pago anual | Se cae todo | Anotarlo en Vencimientos |

> Las cifras son de diciembre de 2026. Cambian: confirmarlas en las páginas oficiales antes de decidir precios ([Netlify Legacy](https://docs.netlify.com/manage/billing/billing-for-legacy-plans/legacy-pricing-plans/) y su [FAQ](https://docs.netlify.com/manage/billing/billing-for-legacy-plans/billing-faq-for-legacy-plans), [Gemini](https://ai.google.dev/gemini-api/docs/pricing), [Resend](https://resend.com/docs/knowledge-base/account-quotas-and-limits), [R2](https://developers.cloudflare.com/r2/pricing)).

### Costo por cocina (cómo estimarlo)

- **IA:** cada cocina usa la IA pocas veces (entender + generar, más correcciones). Con el panel: *llamadas a Gemini del mes* × *costo medio por llamada* (de AI Studio) ÷ *cocinas nuevas del mes*.
- **Correo:** ~1–3 códigos por cocinera al mes. Con 1,000 cocineras activas se pasa de los 3,000 gratis.
- **Netlify:** cada llamada a `/api` o `/m/` es una invocación. **Mis pedidos abierto** pregunta cada 8 s (cada 32 s si la pestaña no está a la vista): ≈ 450 por hora en pantalla. Una cocinera con Mis pedidos a la vista 8 horas al día son ≈ 108,000 al mes: **casi todo el límite de 125,000 con una sola cocinera**. El menú del cliente, después de pedir, pregunta cada 15 s mientras está a la vista. Es el límite más cercano y el primero que hay que atender.
- **Fotos:** casi nada hasta decenas de miles.

### Reglas para no gastar de más

1. Toda llamada pagada tiene **tope**: por IP, por instancia, por cuenta y un interruptor global.
2. Los planes gratis **no consumen IA nueva sin límite**: 2 cocinas, y la IA solo al armar.
3. Los ayudantes de pago (que usan IA o mensajes) se cobran **por adelantado** y se apagan al vencer (excepción con fecha).
4. Revisar **Uso** cada semana y antes de cualquier campaña.
5. Revisar *Usage → Functions* de Netlify cada semana; al primer correo del 50 % actuar (bajar el sondeo, mover el sitio o pasar a plan de pago), porque al 100 % se cae todo.

## Respaldos

Desde la mudanza a Hostinger (22 de diciembre de 2026) producción se respalda sola cada día. En Netlify no había nada de esto: había que copiar los datos a mano. **Staging no se respalda**: son datos de prueba y se pueden volver a copiar.

### Qué hace cada noche

A las **5:00** (hora del servidor), el cron del usuario `ubuntu` corre `respaldo.sh prod`. Va después de Mis Cuentas (3:30) y CronoDent (4:30) para no encimarse.

```mermaid
flowchart LR
  datos[(Datos de producción<br/>~/abretucocina/prod/datos)] --> tar[Copia comprimida<br/>.tar.gz]
  tar --> rev{¿Se lee bien?<br/>gzip y cada JSON}
  rev -- sí --> local[Disco del VPS<br/>últimos 7]
  rev -- sí --> drive[Drive personal, cifrado<br/>últimos 30 días]
  rev -- no --> alerta[estado.json: error]
```

1. Saca una copia comprimida de todos los datos, sin detener el sitio. Cada dato se escribe completo o no se escribe, así que la copia nunca queda a medias.
2. La revisa: que el archivo no esté dañado y que **cada** dato se pueda leer. Si algo falla, no la sube y lo anota como error.
3. Guarda las **últimas 7** en el disco del VPS (`~/abretucocina/prod/respaldos/`).
4. La sube **cifrada** a tu Drive personal (`Backups/abretucocina/cifrado`) y borra allá las de **más de 30 días**. Llevan teléfonos y CLABEs: en Drive solo se ven nombres revueltos, y sin las dos contraseñas (en tu gestor de contraseñas) nadie las abre.
5. Deja el resultado en `estado.json` (sin datos personales), que es lo que muestra `status.sh`.

Así nunca hay más de un mes hacia atrás y Drive no crece con los años: cada respaldo pesa unos KB.

### Cambiar cuánto se guarda

Se cambia en la terminal, sin tocar el código. Entrar con `ssh Hostinger-VPS` y luego `sudo -u ubuntu crontab -e`. La línea es:

```
0 5 * * * /home/ubuntu/abretucocina/codigo/despliegue/hostinger/respaldo.sh prod >> /home/ubuntu/abretucocina/prod/respaldos/respaldo.log 2>&1
```

Para guardar, por ejemplo, 15 días en Drive y 5 en el VPS, se antepone `DIAS_NUBE=15 DIAS_LOCAL=5 ` a la ruta del script. Sin esas variables valen 30 y 7. Para cambiar la hora, los dos primeros números (minuto y hora).

### Revisar que funciona

| Qué | Comando (en el VPS, como `ubuntu`) |
| --- | --- |
| Último respaldo | `bash ~/abretucocina/codigo/despliegue/hostinger/status.sh prod` (línea «respaldo») |
| Historial | `tail ~/abretucocina/prod/respaldos/respaldo.log` |
| Qué hay en Drive | `rclone lsl abretucocina-crypt:prod/diario/` |
| Respaldar ahora | `bash ~/abretucocina/codigo/despliegue/hostinger/respaldo.sh prod` |

### Recuperar

1. Elegir el respaldo: el del VPS, o bajarlo de Drive con `rclone copy abretucocina-crypt:prod/diario/<archivo>.tar.gz .` (y su `.sha256`; `sha256sum -c` debe decir OK).
2. Respaldar primero lo que hay ahora (`respaldo.sh prod`), por si hace falta regresar.
3. Detener el sitio, cambiar los datos y arrancarlo:
   ```bash
   docker stop abretucocina-prod
   mv ~/abretucocina/prod/datos ~/abretucocina/prod/datos.antes
   mkdir -m 700 ~/abretucocina/prod/datos && tar -xzf <archivo>.tar.gz -C ~/abretucocina/prod/datos
   docker start abretucocina-prod
   ```
4. Revisar con `status.sh prod` y abrir un menú. Si todo está bien, borrar `datos.antes`.

Las fotos no van en este respaldo: viven en Cloudflare R2.

### Copia manual desde Netlify

Mientras el sitio de Netlify siga existiendo (en solo lectura), sus datos se pueden copiar a una carpeta con `NETLIFY_SITE_ID=… NETLIFY_AUTH_TOKEN=… npm run mudanza -- netlify ./copia`. Guardarla cifrada y fuera del repo.

## Seguridad y privacidad (operación)

- Las llaves solo viven en las variables de Netlify (marcadas como secretas) o en `.env` local, nunca en el repo ni en el chat.
- Al publicar el repo: `git ls-files` no debe mostrar `.env` ni respaldos.
- Peticiones de borrado: atenderlas desde el panel (queda huella en la bitácora).
- Si se filtra una llave: revocarla en su servicio, poner la nueva en Netlify y volver a publicar; anotar la nueva fecha en Vencimientos.
- Si se pierde el acceso a un correo de administrador: otro administrador lo quita de `ADMIN_CORREOS`.

## Mudanza a Hostinger (hecha el 22 de diciembre de 2026)

Producción y staging corren en el VPS de Hostinger desde el 22 de diciembre de 2026, 1:30 de la mañana. Netlify quedó en `SOLO_LECTURA=1` unas semanas por si hubiera que regresar; `proyecto.abretucocina.com` sigue en Netlify (página estática).

Decisión de diciembre de 2026: Abre tu cocina se muda al VPS de Hostinger (el mismo de n8n, Mis Cuentas y CronoDent) para quitar el límite de 125,000 llamadas de Netlify y el riesgo de pausar todos los sitios de la cuenta. Las páginas estáticas de los otros proyectos se quedan en Netlify.

| | Netlify (antes) | Hostinger (ahora) |
| --- | --- | --- |
| Dinero | $0 con límite duro | $0 extra (el VPS ya se paga) |
| Límite | 125,000 llamadas por sitio al mes; al pasarlo se pausa toda la cuenta | Sin límite de llamadas; 0.5 CPU y 384 MB para producción |
| Latencia desde México | ~110 ms | ~300 ms (el VPS está en Malasia) |
| Publicar | `npm run deploy:app` | `deploy.sh prod main` en el VPS, con vuelta atrás automática |
| Respaldos | `npm run mudanza` a mano | Diario, verificado y cifrado en Drive, máximo 30 días (ver «Respaldos») |

> **Bloqueo antes de mudarse:** Hostinger limitó la CPU del VPS el 15 de noviembre de 2026 y el 19 la limitó más fuerte, porque el servidor gastó sus créditos de CPU. Mientras siga así, nada se muda: primero hay que encontrar qué la consume (`top`, `docker stats`), corregirlo y quitar el límite en hPanel. Mudarse con el límite activo haría lentos a Abre tu cocina, CronoDent y n8n a la vez. Detalle en la guía de abajo. *Revisado el 21 de diciembre: la CPU está en 5–7 % y el límite ya no aparece en hPanel; se puede seguir.*

Paso a paso, scripts y cómo regresar: [`despliegue/hostinger/README.md`](../../despliegue/hostinger/README.md). Primero el sitio de pruebas (`stg.abretucocina.com`), luego producción con el modo `SOLO_LECTURA` durante el cambio.

## Mudarse de Netlify

Ver el anexo «Mudanza»: Docker con volumen `/datos`, `npm run mudanza` para copiar los almacenes, proxy HTTPS enfrente y `CONFIAR_PROXY=1`.
