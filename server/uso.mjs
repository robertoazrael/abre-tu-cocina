// Cuánto se usa cada servicio, para el panel (/admin → Uso). Solo cantidades: nunca quién, qué escribió ni a quién.
//
//   uso/dia-AAAA-MM-DD  {
//     ia:        { ok, relevo, falla, limitada, manual, apagada, sinLlave }  y  iaHoras[24]
//     correos:   { codigo, aviso, falla }                                  y  correoHoras[24]
//     asistentes: { <id de la llave>: { n, falla, tipos: { verMenu: 3, … }, ultimo, cocina } }  y  asistHoras[24]
//   }
// El día y la hora son de Quintana Roo (America/Cancun), como los vive la cocina.
// Si anotar falla, no pasa nada: nunca debe tumbar un pedido, un correo ni la IA.

import { leer, crear, cambiar } from './almacen.mjs';

const ZONA = 'America/Cancun';
const partes = (d = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) % 24 };
};
const horas = () => Array(24).fill(0);
const vacio = () => ({ ia: {}, iaHoras: horas(), correos: {}, correoHoras: horas(), asistentes: {}, asistHoras: horas() });
const sumar = (o, k, n = 1) => ({ ...o, [k]: (o?.[k] || 0) + n });

async function anotar(fn) {
  try {
    const { dia, hora } = partes();
    const clave = `dia-${dia}`;
    const aplicar = (x) => fn({ ...vacio(), ...structuredClone(x) }, hora);
    if (!(await crear('uso', clave, aplicar(vacio())))) await cambiar('uso', clave, aplicar);
  } catch (e) {
    console.warn('[uso] no se anotó:', e.message);
  }
}

/** `que`: ok · relevo (falló un modelo y respondió otro) · falla · limitada (tope o muchas seguidas) · manual · apagada · sinLlave */
export const anotarIA = (que) =>
  anotar((d, h) => {
    d.ia = sumar(d.ia, que);
    if (['ok', 'relevo', 'falla'].includes(que)) d.iaHoras[h]++;
    return d;
  });

/** `que`: codigo (para entrar) · aviso (cambios de cuenta, ayuda, pedidos) · falla */
export const anotarCorreo = (que) =>
  anotar((d, h) => {
    d.correos = sumar(d.correos, que);
    if (que !== 'falla') d.correoHoras[h]++;
    return d;
  });

export const anotarAsistente = ({ llave, cocina, tipo, ok }) =>
  anotar((d, h) => {
    const x = d.asistentes[llave] || { n: 0, falla: 0, tipos: {} };
    d.asistentes[llave] = { ...x, n: x.n + 1, falla: x.falla + (ok ? 0 : 1), tipos: sumar(x.tipos, tipo), ultimo: new Date().toISOString(), cocina };
    d.asistHoras[h]++;
    return d;
  });

/** Los últimos `n` días, del más viejo al de hoy (los días sin nada vienen en ceros). */
export async function usoDias(n = 30) {
  const hoy = new Date();
  const dias = Array.from({ length: n }, (_, i) => partes(new Date(hoy - (n - 1 - i) * 864e5)).dia);
  const docs = await Promise.all([...new Set(dias)].map(async (dia) => [dia, (await leer('uso', `dia-${dia}`)) || vacio()]));
  return docs.map(([dia, d]) => ({ dia, ...vacio(), ...d }));
}

export const hoyEn = () => partes().dia;
