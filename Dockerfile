# Abre tu cocina en un solo contenedor: página, API y menús. Los datos viven en el volumen /datos.
FROM node:24-alpine AS construir
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY public ./public
COPY scripts ./scripts
RUN node scripts/construir.mjs

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 DATOS_DIR=/datos DIR_PUBLICO=/app/.publicar
COPY --from=construir /app/node_modules ./node_modules
COPY --from=construir /app/.publicar ./.publicar
# package-lock.json: el panel (/admin → Salud) lee de ahí las versiones instaladas
COPY package.json package-lock.json ./
COPY public ./public
COPY server ./server
COPY scripts ./scripts
RUN mkdir /datos && chown node:node /datos
USER node
VOLUME /datos
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/salud || exit 1
CMD ["node", "server/servidor.mjs"]
