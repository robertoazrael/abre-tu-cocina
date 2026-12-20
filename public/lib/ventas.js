// Cuándo se vende y cuándo se puede pedir. Lo usan la pantalla de la dueña y el servidor; el menú
// público recibe la lista ya calculada (GET /m/<nombre>/estado), así la regla vive en un solo lugar.
//
// Todo se maneja como hora LOCAL de la cocina, en texto: '2026-12-19' y '2026-12-19T09:00'. Así se
// comparan directo y un cliente en otra zona ve lo mismo que la dueña.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const FIESTAS = [[/reyes/, '01-06'], [/candelaria/, '02-02'], [/san valent|amor y la amistad/, '02-14'], [/madres/, '05-10'], [/independencia|grito|fiestas patrias/, '09-15'], [/muertos|hanal pixan/, '11-02'], [/nochebuena|navidad/, '12-24'], [/a[ñn]o nuevo|fin de a[ñn]o/, '12-31']];
const ZONA = 'America/Mexico_City';
export const AVISO_DIAS = 7; // un pedido adelantado se acepta en espera solo si la venta abre en esta semana
export const ANTES_NORMAL = { semanal: 6, temporada: 15 };

export const esFecha = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;
export const esMomento = (v) => esFecha((v || '').slice(0, 10)) && esHora((v || '').slice(11)) && v[10] === 'T';
export const esHora = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '');
const dosD = (n) => String(n).padStart(2, '0');
export function sumarDias(dia, n) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const entre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

export function zonaValida(z) {
  try {
    new Intl.DateTimeFormat('es-MX', { timeZone: z });
    return typeof z === 'string' && z.length < 50 ? z : '';
  } catch {
    return '';
  }
}
/** Hora de este momento en la cocina: '2026-12-19T09:30'. */
export function ahoraEn(zona, fecha = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zonaValida(zona) || ZONA, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(fecha).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

// ---------------- Textos ----------------
export function hora12(v) {
  if (!esHora(v)) return v || '';
  const [h, m] = v.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${dosD(m)}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}
export const fechaCorta = (dia) => `${Number(dia.slice(8))} de ${MESES[Number(dia.slice(5, 7)) - 1]}`;
export const fechaLarga = (dia) => `${SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]} ${fechaCorta(dia)}${dia.slice(0, 4) === String(new Date().getFullYear()) ? '' : ` de ${dia.slice(0, 4)}`}`;
export const momento = (v) => `${fechaLarga(v.slice(0, 10))} a las ${hora12(v.slice(11))}`;

const todoElDia = (h) => h.abre === '00:00' && h.cierra === '23:59';
export function horasTexto(h) {
  if (!esHora(h.abre) || !esHora(h.cierra)) return h.horas || '';
  if (todoElDia(h)) return 'Todo el día';
  const [a, b] = [hora12(h.abre), hora12(h.cierra)];
  return a.slice(-2) === b.slice(-2) && h.abre < h.cierra ? `${a.slice(0, -3)} a ${b}` : `${a} a ${b}`;
}
const RE_FECHA = new RegExp(`(\\d{1,2}|primero)\\s*(?:de\\s+)?(${MESES.join('|')})`, 'i');
/** ¿El texto es solo una fecha («2 de noviembre») o el nombre de una ocasión («Día de Muertos»)? */
const soloFecha = (t) => RE_FECHA.test(t) && !t.replace(RE_FECHA, '').replace(/\b(el|del?|al?|y|\d+)\b/gi, '').trim();
export function fechaTexto(h) {
  if (!esFecha(h.desde)) return h.fecha || '';
  const varios = esFecha(h.hasta) && h.hasta > h.desde;
  const f = varios ? `${h.desde.slice(0, 7) === h.hasta.slice(0, 7) ? Number(h.desde.slice(8)) : fechaCorta(h.desde)} al ${fechaCorta(h.hasta)}` : fechaCorta(h.desde);
  return h.fecha && !RE_FECHA.test(h.fecha) ? `${h.fecha} · ${f}` : f;
}
export function apartarTexto(h) {
  if (h.tipo !== 'temporada') return '';
  if (porTanda(h)) return fechaCorta(h.pedidosCierran.slice(0, 10));
  if (!esFecha(h.desde) || typeof h.cierranAntes !== 'number') return h.apartarHasta || '';
  return h.cierranAntes > 0 ? fechaCorta(sumarDias(h.desde, -h.cierranAntes)) : '';
}

// ---------------- Leer lo que escribió o dictó ----------------
export function leerHoras(t) {
  const s = String(t || '').toLowerCase();
  if (/todo el d[ií]a|24 ?(h|horas)|las 24/.test(s)) return { abre: '00:00', cierra: '23:59' };
  const parte = '(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?\\s?m\\.?|p\\.?\\s?m\\.?|de la ma[ñn]ana|de la tarde|de la noche|del d[ií]a|hrs?|horas)?';
  const m = s.match(new RegExp(`${parte}\\s*(?:a|-|–|hasta)\\s*(?:las?\\s+)?${parte}`));
  if (!m) return null;
  const mitad = (x) => (!x ? '' : /^a|ma[ñn]ana/.test(x) ? 'am' : /^p|tarde|noche|del d/.test(x) ? 'pm' : '');
  const [h1, h2] = [Number(m[1]), Number(m[4])];
  if (h1 > 24 || h2 > 24) return null;
  const a24 = (h, x) => (h > 12 ? h % 24 : x === 'pm' ? (h % 12) + 12 : x === 'am' ? h % 12 : h);
  const [x1, x2] = [mitad(m[3]), mitad(m[6])];
  let fin = a24(h2, x2);
  let ini = a24(h1, x1);
  if (!x1 && h1 <= 12) {
    if (x2) ini = a24(h1, 'pm') < fin && x2 === 'pm' ? a24(h1, 'pm') : a24(h1, 'am'); // «6 a 10 pm», «10 a 2 pm»
    else ini = h1 < 7 && h2 <= 12 ? a24(h1, 'pm') : h1; // «10 a 2» es en la mañana; «2 a 8», en la tarde
  }
  if (!x2 && h2 <= 12 && fin <= ini && fin + 12 < 24) fin += 12;
  const r = { abre: `${dosD(ini % 24)}:${m[2] || '00'}`, cierra: `${dosD(fin % 24)}:${m[5] || '00'}` };
  return r.abre !== r.cierra && esHora(r.abre) && esHora(r.cierra) ? r : null;
}
/** La próxima vez que cae esa fecha. '' si no se reconoce. */
export function leerFecha(t, hoy) {
  const s = String(t || '').toLowerCase();
  const m = s.match(RE_FECHA);
  const md = m ? `${dosD(MESES.indexOf(m[2].toLowerCase()) + 1)}-${dosD(/primero/i.test(m[1]) ? 1 : Number(m[1]))}` : FIESTAS.find(([r]) => r.test(s))?.[1];
  if (!md) return '';
  const anio = Number(hoy.slice(0, 4));
  return [anio, anio + 1].map((a) => `${a}-${md}`).find((f) => esFecha(f) && f >= hoy) || '';
}

/** Limpia el horario y completa lo que se pueda deducir de los textos de antes. */
export function completarHorario(h = {}, hoy = ahoraEn(h.zonaHoraria).slice(0, 10)) {
  const n = (v, max) => (v !== null && v !== '' && v !== undefined && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Number(v) : null);
  const s = { ...h, abre: esHora(h.abre) ? h.abre : '', cierra: esHora(h.cierra) ? h.cierra : '', desde: esFecha(h.desde) ? h.desde : '', hasta: esFecha(h.hasta) ? h.hasta : '', horaPedidos: esHora(h.horaPedidos) ? h.horaPedidos : '08:00', zonaHoraria: zonaValida(h.zonaHoraria) };
  if (!s.abre && !s.cierra) Object.assign(s, leerHoras(h.horas));
  s.horas = horasTexto(s);
  const temporada = h.tipo === 'temporada';
  if (temporada && !s.desde) s.desde = leerFecha(h.fecha, hoy);
  if (temporada && s.desde && (!h.fecha || soloFecha(h.fecha))) s.fecha = fechaCorta(s.desde);
  if (s.hasta && (s.hasta <= s.desde || entre(s.desde, s.hasta) > 31)) s.hasta = '';
  s.diasAntes = n(h.diasAntes, 60) ?? ANTES_NORMAL[temporada ? 'temporada' : 'semanal'];
  s.cierranAntes = n(h.cierranAntes, 30);
  if (s.cierranAntes === null) {
    const limite = temporada && s.desde ? leerFecha(h.apartarHasta, `${s.desde.slice(0, 4)}-01-01`) : '';
    const d = limite ? entre(limite, s.desde) : 0;
    s.cierranAntes = d > 0 && d <= 30 ? d : 0;
  }
  // Si hay que apartar 20 días antes, los pedidos no pueden abrir 15 días antes.
  s.diasAntes = Math.max(s.diasAntes, s.cierranAntes);
  // Tanda: cuándo abren y cierran los pedidos, con fecha y hora. Vacíos en las cocinas de antes.
  for (const k of ['pedidosAbren', 'pedidosCierran']) s[k] = temporada && esMomento(h[k]) ? h[k] : '';
  s.repite = temporada && CADA[h.repite] ? h.repite : '';
  const otro = esHora(h.domAbre) && esHora(h.domCierra) && h.domAbre < h.domCierra;
  Object.assign(s, { domAbre: otro ? h.domAbre : '', domCierra: otro ? h.domCierra : '' });
  // Días fijos: a qué hora deja de recibir. Vacía = hasta que termina la venta.
  s.horaCierre = temporada ? '' : esHora(h.horaCierre) ? h.horaCierre : s.cierranAntes > 0 ? '23:59' : '';
  s.apartarHasta = apartarTexto(s);
  return s;
}

// ---------------- Tandas ----------------
// Una tanda: pedidos (pedidosAbren → pedidosCierran), preparación, y entrega (desde → hasta, de abre a cierra).
// Se guarda la primera; si se repite, las demás se calculan. Así nadie tiene que volver a poner fechas.
export const CADA = { semana: 'Cada semana', quincena: 'Cada 15 días', mes: 'Cada mes' };
const PASO = { semana: 7, quincena: 14 }; // 14: cae siempre en el mismo día de la semana
/** ¿Tiene su propio periodo de pedidos? */
export const porTanda = (h) => h.tipo === 'temporada' && esFecha(h.desde) && esMomento(h.pedidosAbren) && esMomento(h.pedidosCierran);

/** Todas las fechas de la tanda se recorren igual, para que la preparación dure siempre lo mismo. */
export function moverTanda(h, dias) {
  const m = (v) => (v ? sumarDias(v.slice(0, 10), dias) + v.slice(10) : '');
  return { ...h, desde: m(h.desde), hasta: m(h.hasta), pedidosAbren: m(h.pedidosAbren), pedidosCierran: m(h.pedidosCierran) };
}
function diasHasta(h, k) {
  if (h.repite !== 'mes') return k * PASO[h.repite];
  const [a, m, d] = h.desde.split('-').map(Number);
  const n = new Date(Date.UTC(a, m - 1 + k, 1, 12));
  const ultimo = new Date(Date.UTC(a, m + k, 0, 12)).getUTCDate(); // el 31 cae en 30 o 28 si el mes es corto
  return entre(h.desde, `${n.toISOString().slice(0, 8)}${dosD(Math.min(d, ultimo))}`);
}
const finDe = (h) => {
  const dia = h.hasta || h.desde;
  return `${h.abre && h.cierra && h.cierra <= h.abre ? sumarDias(dia, 1) : dia}T${[h.cierra, h.domCierra].filter(Boolean).sort().pop() || '23:59'}`;
};
/** Las próximas tandas que no han terminado de entregarse (hasta 3). */
export function proximasTandas(h, ahora) {
  if (h.tipo !== 'temporada' || !esFecha(h.desde)) return [];
  const viva = (x) => finDe(x) > ahora;
  if (!h.repite) return viva(h) ? [h] : [];
  const pasaron = Math.max(0, entre(h.desde, ahora.slice(0, 10)));
  const l = [];
  for (let k = Math.max(0, Math.floor(pasaron / (PASO[h.repite] || 31)) - 5); l.length < 3; k++) {
    const x = moverTanda(h, diasHasta(h, k));
    if (viva(x)) l.push(x);
  }
  return l;
}
/** El horario con las fechas de la tanda que toca. */
export const tandaVigente = (h, ahora) => proximasTandas(h, ahora)[0] || h;
/** antes · pedidos · preparar · entregar */
export function etapaDe(h, ahora) {
  const v = ventanaPedidos(h, h.desde);
  if (ahora < v.abre) return 'antes';
  if (ahora < v.cierra) return 'pedidos';
  return ahora < `${h.desde}T${[h.abre, h.domAbre].filter(Boolean).sort()[0] || '00:00'}` ? 'preparar' : 'entregar';
}
/** Qué impide usar estas fechas, o null. */
export function errorTanda(h) {
  if (h.tipo !== 'temporada' && h.horaCierre) {
    const v = ventanaPedidos(h, '2027-01-09'); // cualquier día: la regla es la misma
    if (v.cierra <= v.abre) return { campo: 'horario.horaCierre', texto: 'Los pedidos cierran antes de abrir. Cambia la hora o empieza a recibir un día antes' };
  }
  if (!porTanda(h)) return null;
  if (h.pedidosCierran <= h.pedidosAbren) return { campo: 'horario.pedidosCierran', texto: 'Los pedidos deben cerrar después de que abren' };
  if (h.pedidosCierran > finDe(h)) return { campo: 'horario.pedidosCierran', texto: 'Cierra los pedidos antes de tu entrega' };
  if (PASO[h.repite] && entre(h.desde, h.hasta || h.desde) >= PASO[h.repite]) return { campo: 'horario.hasta', texto: 'Tu entrega dura más que el tiempo entre una venta y otra' };
  return null;
}

// ---------------- ¿Se puede pedir? ----------------
const minutos = (v) => Date.parse(`${v}:00Z`) / 6e4;
const deMinutos = (m) => new Date(m * 6e4).toISOString().slice(0, 16);

/** Cuándo abren y cierran los pedidos para un día de venta. */
export function ventanaPedidos(h, dia) {
  if (porTanda(h)) return { abre: h.pedidosAbren, cierra: h.pedidosCierran };
  const deNoche = h.abre && h.cierra && h.cierra <= h.abre; // vende de 6 pm a 1 am
  const fin = `${deNoche ? sumarDias(dia, 1) : dia}T${h.cierra || '23:59'}`;
  let cierra = fin;
  if (h.cierranAntes > 0) cierra = `${sumarDias(dia, -h.cierranAntes)}T${h.horaCierre || '23:59'}`;
  else if (h.horaCierre) cierra = [fin, `${deNoche && h.horaCierre <= h.cierra ? sumarDias(dia, 1) : dia}T${h.horaCierre}`].sort()[0];
  return {
    abre: `${sumarDias(dia, -h.diasAntes)}T${h.diasAntes === 0 && h.abre && h.horaPedidos > h.abre ? h.abre : h.horaPedidos}`,
    cierra,
  };
}

/** Horas para recoger o recibir, cada 30 minutos, quitando las que ya pasaron. */
function horasDe(abre, cierra, dia, ahora) {
  if (!abre || !cierra) return [];
  const ini = minutos(`${dia}T${abre}`);
  let fin = minutos(`${dia}T${cierra}`);
  if (fin <= ini) fin += 1440;
  const l = [];
  for (let m = ini; m <= fin; m += 30) if (m > minutos(ahora)) l.push(deMinutos(m).slice(11));
  return l;
}

/**
 * { dias: [{ dia, abierto, abre, horas }], siguiente }
 * Días para los que hoy se puede pedir. Si ninguno está abierto pero el próximo abre en una semana, se
 * ofrece ese con abierto:false (el pedido queda en espera). Si falta más, `siguiente` dice cuándo abre.
 * `dia` vacío: horario viejo sin fecha; se acepta como antes.
 */
export function diasParaPedir(horario, ahora) {
  const h = completarHorario(horario, ahora.slice(0, 10));
  const hoy = ahora.slice(0, 10);
  if (h.tipo === 'temporada' && !h.desde) return { dias: [{ dia: '', abierto: true, abre: '', horas: [] }], siguiente: null };
  const posibles = []; // [día, horario con las fechas de esa tanda]
  const tandas = proximasTandas(h, ahora);
  if (h.tipo === 'temporada') for (const t of tandas) for (let d = t.desde; d <= (t.hasta || t.desde); d = sumarDias(d, 1)) posibles.push([d, t]);
  else for (let i = -1; i < 75; i++) {
    const d = sumarDias(hoy, i);
    if (!h.dias?.length || h.dias.includes(SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()])) posibles.push([d, h]);
  }
  const conHoras = (dia, t) => ({ dia, ...ventanaPedidos(t, dia), horas: horasDe(h.abre, h.cierra, dia, ahora), ...(h.domAbre ? { horasDomicilio: horasDe(h.domAbre, h.domCierra, dia, ahora) } : {}) });
  const vivos = posibles.map(([dia, t]) => conHoras(dia, t)).filter((x) => x.cierra > ahora && (x.horas.length || x.horasDomicilio?.length || !h.abre || !h.cierra));
  const tanda = porTanda(h);
  const ver = ({ dia, abre, cierra, horas, horasDomicilio }) => ({ dia, abre, horas, abierto: abre <= ahora, ...(horasDomicilio ? { horasDomicilio } : {}), ...(tanda || h.horaCierre ? { cierra } : {}) });
  const abiertos = vivos.filter((x) => x.abre <= ahora).slice(0, 10);
  if (abiertos.length) return { dias: abiertos.map(ver), siguiente: null };
  const sig = vivos[0];
  if (!sig) return { dias: [], siguiente: null, ...(tanda && tandas.length ? { entrega: tandas[0].desde } : {}) };
  // Con periodo de pedidos no se guardan pedidos adelantados: ella dijo cuándo empieza.
  return !tanda && entre(hoy, sig.abre.slice(0, 10)) <= AVISO_DIAS ? { dias: [ver(sig)], siguiente: null } : { dias: [], siguiente: { dia: sig.dia, abre: sig.abre } };
}
