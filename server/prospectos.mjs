// Registro ligero de cocinas ("prospectos").
// La persona deja cómo le dicen y su WhatsApp o correo; a cambio usa la IA gratis para armar
// hasta LIMITE_COCINAS cocinas nuevas (corregir y volver a generar la misma no cuenta).
// No se pide nombre completo ni se guarda la IP. El aviso de privacidad está en /privacidad.html.

import { randomUUID, createHash } from 'node:crypto';
import { leer, guardar, listar } from './almacen.mjs';

export const LIMITE_COCINAS = () => Number(process.env.LIMITE_COCINAS || 2);
const RE_CORREO = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,}$/i;

function limpiar(v, max) {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** 10 dígitos ⇒ México (+52). Devuelve solo dígitos con lada de país, o '' si no parece teléfono. */
export function normalizarWhatsApp(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 10) d = '52' + d;
  if (d.length === 13 && d.startsWith('521')) d = '52' + d.slice(3); // formato viejo de celulares MX
  return d.length >= 11 && d.length <= 15 ? d : '';
}

/** La clave identifica al contacto sin exponerlo en la sesión. */
function claveDe({ whatsapp, correo }) {
  const base = whatsapp ? `wa:${whatsapp}` : `mail:${correo}`;
  return createHash('sha256').update(base).digest('hex').slice(0, 32);
}

export async function registrar(entrada) {
  const alias = limpiar(entrada?.alias, 40);
  const whatsapp = normalizarWhatsApp(entrada?.whatsapp);
  const correo = limpiar(entrada?.correo, 120).toLowerCase();
  const errores = [];
  if (!alias) errores.push('Dinos cómo te llamamos.');
  if (!whatsapp && !correo) errores.push('Déjanos tu WhatsApp o tu correo.');
  if (entrada?.whatsapp && !whatsapp) errores.push('Ese WhatsApp no parece completo (10 dígitos).');
  if (correo && !RE_CORREO.test(correo)) errores.push('Ese correo no parece válido.');
  if (entrada?.acepta !== true) errores.push('Necesitamos que aceptes el aviso de privacidad.');
  if (errores.length) return { ok: false, errores };

  const clave = claveDe({ whatsapp, correo });
  const ahora = new Date().toISOString();
  const previo = await leer('prospectos', clave);
  const prospecto = {
    alias,
    whatsapp: whatsapp || previo?.whatsapp || '',
    correo: correo || previo?.correo || '',
    aceptaContacto: entrada?.aceptaContacto === true || previo?.aceptaContacto === true,
    cocinas: previo?.cocinas || 0,
    menus: previo?.menus || [],
    creado: previo?.creado || ahora,
    actualizado: ahora,
  };
  await guardar('prospectos', clave, prospecto);
  const token = randomUUID();
  await guardar('sesiones', token, { clave, creado: ahora });
  return { ok: true, token, alias, cocinasUsadas: prospecto.cocinas, cocinasMax: LIMITE_COCINAS(), nuevo: !previo };
}

export async function sesion(token) {
  if (!token || typeof token !== 'string' || token.length > 64) return null;
  const s = await leer('sesiones', token);
  if (!s) return null;
  const p = await leer('prospectos', s.clave);
  return p ? { clave: s.clave, prospecto: p } : null;
}

export function quedanCocinas(p) {
  return Math.max(0, LIMITE_COCINAS() - (p.cocinas || 0));
}

export async function contarCocina(clave) {
  const p = await leer('prospectos', clave);
  if (!p) return;
  p.cocinas = (p.cocinas || 0) + 1;
  p.actualizado = new Date().toISOString();
  await guardar('prospectos', clave, p);
}

export async function anotarMenu(clave, slug) {
  const p = await leer('prospectos', clave);
  if (!p) return;
  p.menus = [...new Set([...(p.menus || []), slug])].slice(-20);
  await guardar('prospectos', clave, p);
}

/** CSV para Roberto (se abre en Excel o Google Sheets). */
export async function exportarCSV() {
  const filas = [['alias', 'whatsapp', 'correo', 'acepta_contacto', 'cocinas', 'menus', 'creado', 'actualizado']];
  const todos = await listar('prospectos');
  todos
    .map((x) => x.valor)
    .filter(Boolean)
    .sort((a, b) => (a.creado < b.creado ? 1 : -1))
    .forEach((p) => filas.push([p.alias, p.whatsapp, p.correo, p.aceptaContacto ? 'sí' : 'no', p.cocinas, (p.menus || []).join(' '), p.creado, p.actualizado]));
  return '﻿' + filas.map((f) => f.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
}
