// Arma docs/manual.html: un solo archivo con toda la documentación, para abrirlo con doble clic.
//
//   npm run docs
//
// Las fuentes son Markdown, para que se puedan editar y revisar en git:
//   docs/manual/NN-*.md   el manual. El número dice la sección: 0 inicio · 1 usuarios · 2 administración
//                         · 3 técnica · 4 operación. El título es el primer «# ».
//   ANEXOS (abajo)        documentos que ya existían en docs/, se incluyen tal cual.
// Los diagramas van en bloques ```mermaid (UML: casos de uso, clases, entidad-relación, secuencia,
// estados, componentes y despliegue). El HTML los dibuja con Mermaid y el Markdown con marked.
// Las dos librerías están copiadas en docs/manual/vendor (versión fija) y se meten dentro del
// HTML: así abre sin internet, con doble clic y en visores que bloquean la red.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = join(raiz, 'docs', 'manual');
const GRUPOS = ['Inicio', 'Usuarios', 'Administración', 'Técnica', 'Operación'];
const ANEXOS = ['arquitectura.md', 'como-se-construyo.md', 'menu-json.md', 'mudanza.md', 'roadmap.md', 'entrega-deskathon.md'];

const paginas = [];
for (const archivo of readdirSync(carpeta).filter((f) => /^\d\d-.*\.md$/.test(f)).sort()) {
  const texto = readFileSync(join(carpeta, archivo), 'utf8');
  paginas.push({ id: archivo.replace(/\.md$/, ''), grupo: GRUPOS[Number(archivo[0])] || 'Otros', titulo: titulo(texto, archivo), texto });
}
for (const archivo of ANEXOS) {
  // Los enlaces relativos de los anexos apuntan al repo: se dejan como texto de ruta.
  const texto = readFileSync(join(raiz, 'docs', archivo), 'utf8').replace(/\]\(\.\.\//g, '](../');
  paginas.push({ id: 'anexo-' + archivo.replace(/\.md$/, ''), grupo: 'Anexos', titulo: titulo(texto, archivo), texto });
}

function titulo(texto, archivo) {
  return (texto.match(/^# (.+)$/m)?.[1] || archivo).replace(/[*`]/g, '').trim();
}

const datos = JSON.stringify(paginas).replace(/</g, '\\u003c');
// Dentro de <script>, «</script» y «<!--» romperían la página: se escriben con \x3C, que en JS es «<».
const libreria = (f) => readFileSync(join(carpeta, 'vendor', f), 'utf8').replace(/<\/script/gi, '\\x3C/script').replace(/<!--/g, '\\x3C!--');
const html = readFileSync(join(raiz, 'docs', 'manual', 'plantilla.html'), 'utf8')
  .replace('/*__MARKED__*/', () => libreria('marked.umd.js'))
  .replace('/*__MERMAID__*/', () => libreria('mermaid.min.js'))
  .replace('/*__PAGINAS__*/[]', () => datos)
  .replace('__GENERADO__', new Date().toISOString().slice(0, 10));
writeFileSync(join(raiz, 'docs', 'manual.html'), html);
console.log(`docs/manual.html: ${paginas.length} páginas`);
