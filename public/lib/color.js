// El color de cada negocio, ajustado para que siempre se lea.
export const esColor = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const hex = (v) => '#' + v.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
const luz = (c) => rgb(c).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
/** Mezcla con otro color: 0 = igual, 1 = el otro. */
export const mezclar = (c, otro, k) => hex(rgb(c).map((x, i) => x + (rgb(otro)[i] - x) * k));
/** Lo oscurece hasta que la letra blanca se lea encima (contraste 4.5). */
export function legible(c) {
  if (!esColor(c)) return '';
  let r = c.toLowerCase();
  for (let i = 0; i < 30 && 1.05 / (luz(r) + 0.05) < 4.5; i++) r = mezclar(r, '#000000', 0.07);
  return r;
}
/** Los colores más presentes de una imagen (sus píxeles RGBA), sin blancos, negros ni grises. */
export function coloresDe(datos) {
  const cajas = new Map();
  for (let i = 0; i < datos.length; i += 4) {
    const [r, g, b, a] = [datos[i], datos[i + 1], datos[i + 2], datos[i + 3]];
    const max = Math.max(r, g, b);
    if (a < 200 || max < 45 || max - Math.min(r, g, b) < 45) continue;
    const k = [r, g, b].map((x) => x >> 5).join();
    const c = cajas.get(k) || [0, 0, 0, 0];
    cajas.set(k, [c[0] + r, c[1] + g, c[2] + b, c[3] + 1]);
  }
  const total = [...cajas.values()].reduce((s, c) => s + c[3], 0);
  // Menos de 3%: son las orillas difuminadas, no un color del logo.
  const lista = [...cajas.values()].filter((c) => c[3] > total * 0.03).sort((a, b) => b[3] - a[3]).map(([r, g, b, n]) => hex([r / n, g / n, b / n]));
  const lejos = (a, b) => rgb(a).reduce((s, x, i) => s + Math.abs(x - rgb(b)[i]), 0) > 110;
  return lista.reduce((l, c) => (l.length < 4 && l.every((x) => lejos(x, c)) ? [...l, c] : l), []);
}
