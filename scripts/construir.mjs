// Copia public/ a .publicar/ y le pone versión a cada archivo de código (?v=<huella>), para que
// ningún celular se quede con una copia vieja de app.js o de sus módulos después de publicar.
// Uso: node scripts/construir.mjs   (lo corre «npm run deploy:app» antes de subir)

import { cp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, extname } from 'node:path';

const ORIGEN = 'public';
const DESTINO = '.publicar';

async function archivos(dir) {
  const salida = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) salida.push(...(await archivos(p)));
    else salida.push(p);
  }
  return salida;
}

await rm(DESTINO, { recursive: true, force: true });
await cp(ORIGEN, DESTINO, { recursive: true });

const todos = await archivos(DESTINO);
const codigo = todos.filter((p) => ['.js', '.mjs', '.css', '.html'].includes(extname(p)));
const huella = createHash('sha256');
for (const p of codigo.sort()) huella.update(await readFile(p));
const v = huella.digest('hex').slice(0, 10);

// import ... from './x.js'  ·  import('./x.js')  ·  src="/app.js"  ·  href="/app.css"
const conVersion = (ruta) => ruta.replace(/\?v=[\w]+$/, '') + `?v=${v}`;
for (const p of codigo) {
  let s = await readFile(p, 'utf8');
  const antes = s;
  s = s.replace(/(from\s+|import\()(['"])(\.{1,2}\/[^'"]+?\.m?js)(\?v=\w+)?\2/g, (_, a, q, r) => `${a}${q}${conVersion(r)}${q}`);
  s = s.replace(/((?:src|href)=")(\/(?:app\.js|app\.css|admin\.js|admin\.css))(\?v=\w+)?"/g, (_, a, r) => `${a}${conVersion(r)}"`);
  if (s !== antes) await writeFile(p, s);
}
console.log(`Listo: ${DESTINO}/ con versión ${v}`);
