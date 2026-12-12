import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearZip, crc32 } from '../public/lib/zip.js';

test('crc32 conocido', () => assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926));

test('el zip del kit se abre con unzip y trae nombres con acentos', () => {
  const enc = new TextEncoder();
  const zip = crearZip([
    { nombre: 'pozole/menú.html', datos: enc.encode('<h1>Menú</h1>') },
    { nombre: 'pozole/imagen.png', datos: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) },
  ]);
  const p = join(mkdtempSync(join(tmpdir(), 'zip-')), 'kit.zip');
  writeFileSync(p, zip);
  const salida = execFileSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print("|".join(z.namelist())); print(z.read("pozole/menú.html").decode())', p]).toString();
  assert.match(salida, /pozole\/menú\.html\|pozole\/imagen\.png/);
  assert.match(salida, /<h1>Menú<\/h1>/);
});
