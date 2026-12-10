// Manejo HTTP común (Netlify Function y servidor local). Límites para que una demo abierta no gaste cuota sin control.

import { ejecutarAgente, MAX_REGISTRO_BYTES } from './agente.mjs';

const VENTANA_MS = 10 * 60 * 1000;
const POR_IP = Number(process.env.LIMITE_POR_IP || 12); // llamadas por IP cada 10 min
const TOPE_INSTANCIA = Number(process.env.LIMITE_TOTAL || 300); // llamadas reales a Gemini por instancia
const visitas = new Map();
let usadasGemini = 0;

function limitar(ip) {
  const ahora = Date.now();
  const lista = (visitas.get(ip) || []).filter((t) => ahora - t < VENTANA_MS);
  if (lista.length >= POR_IP) return false;
  lista.push(ahora);
  visitas.set(ip, lista);
  if (visitas.size > 5000) visitas.clear();
  return true;
}

function json(status, cuerpo) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** @param {Request} req */
export async function manejar(req, { ip = 'local' } = {}) {
  if (req.method === 'GET') {
    return json(200, {
      ok: true,
      gemini: Boolean(process.env.GEMINI_API_KEY) && process.env.MODO_EJEMPLO !== '1',
      modelo: (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest').split(',')[0],
      requiereCodigo: Boolean(process.env.CODIGO_DEMO),
    });
  }
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido' });

  const largo = Number(req.headers.get('content-length') || 0);
  if (largo > MAX_REGISTRO_BYTES + 2000) return json(413, { error: 'Solicitud demasiado grande.' });

  let entrada;
  try {
    const crudo = await req.text();
    if (crudo.length > MAX_REGISTRO_BYTES + 2000) return json(413, { error: 'Solicitud demasiado grande.' });
    entrada = JSON.parse(crudo);
  } catch {
    return json(400, { error: 'JSON inválido.' });
  }

  const pideEjemplo = entrada?.ejemplo === true || process.env.MODO_EJEMPLO === '1' || !process.env.GEMINI_API_KEY;

  if (!pideEjemplo) {
    if (process.env.CODIGO_DEMO && req.headers.get('x-codigo-demo') !== process.env.CODIGO_DEMO) {
      return json(401, { error: 'Código de demo incorrecto. Puedes usar el modo de ejemplo.', codigo: 'CODIGO' });
    }
    if (!limitar(ip)) return json(429, { error: 'Demasiadas solicitudes. Espera unos minutos o usa el modo de ejemplo.' });
    if (usadasGemini >= TOPE_INSTANCIA) return json(429, { error: 'Se alcanzó el tope de la demo. Usa el modo de ejemplo.' });
    usadasGemini++;
  }

  try {
    const r = await ejecutarAgente(entrada, {
      apiKey: process.env.GEMINI_API_KEY,
      modelo: process.env.GEMINI_MODEL,
      ejemplo: pideEjemplo,
      limiteMs: Number(process.env.LIMITE_MS || 24000),
    });
    return json(200, r);
  } catch (e) {
    const status = e.upstream ? 502 : e.status && e.status < 500 ? e.status : 502;
    // Nunca se registran llaves ni el cuerpo completo.
    console.error('[agente]', e.message, e.status || '', e.upstream ? 'gemini' : '');
    const mensaje =
      e.upstream && e.status === 429
        ? 'La IA está saturada o sin cuota ahora mismo.'
        : status === 502
          ? 'La IA de Google no respondió a tiempo.'
          : e.message;
    return json(status, { error: mensaje, puedeEjemplo: true });
  }
}
