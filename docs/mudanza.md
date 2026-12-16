# Mudar Abre tu cocina a otro servidor

La app no depende de Netlify: todo lo que sabe de él está en `server/almacen.mjs`, `netlify/functions/api.mjs` y `netlify.toml`. En cualquier otro lado corre el contenedor de Docker.

## De Netlify a un servidor con Docker

1. En el servidor nuevo, clona el repositorio y crea `.env` a partir de `.env.example`, con las mismas claves y `URL_PUBLICA=https://abretucocina.com`.
2. Ensaya primero, sin tocar el dominio: copia los datos y prueba.

   ```bash
   NETLIFY_SITE_ID=… NETLIFY_AUTH_TOKEN=… npm run mudanza -- netlify ./respaldo
   docker compose build
   docker compose run --rm --user root -v "$PWD/respaldo:/respaldo:ro" cocina sh -c "node scripts/mudanza.mjs /respaldo /datos && chown -R node:node /datos"
   docker compose up -d
   ```

3. El día del cambio, a una hora sin ventas, repite la copia con `--reemplazar` para traer lo último y apunta el dominio al servidor nuevo. Lo que alguien guarde en el sitio viejo después de esa copia no pasa solo.
4. Pon un proxy con https enfrente (Caddy, Nginx o Cloudflare) y `CONFIAR_PROXY=1`.

De regreso es igual: `npm run mudanza -- ./respaldo netlify`.

## Respaldos

El mismo comando hacia una carpeta con la fecha. La copia lleva teléfonos y datos de cobro: guárdala cifrada y nunca en el repositorio.

## Qué hay que saber

- El modo de archivos es para **un solo contenedor**. Para varios a la vez habría que escribir otra versión de `almacen.mjs` (por ejemplo, con Postgres) sin tocar lo demás.
- El aviso por correo de cada registro usa Netlify Forms; fuera de Netlify no llega. Los registros siguen en el CSV.
- Los enlaces que las cocineras ya compartieron siguen funcionando mientras el dominio sea el mismo.
