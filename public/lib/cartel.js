// Renderiza el cartel cuadrado (1080×1080) en un <canvas> a partir de la especificación. Sin IA de imágenes.

// Estilo «Mercado ilustrado»: toldo de puesto arriba, precios en etiqueta amarilla, botón rojo.
import { ponerFoto } from './foto.js';
import { DESTACADOS } from './esquema.js';

const PALETAS = {
  calido: { fondo: '#FFFBF1', tinta: '#172448', acento: '#1645B9', suave: '#FFF1CC', toldo: ['#FFD24D', '#FFFFFF'], texto2: '#4F587A', etiqueta: '#FFD24D', boton: '#C83146' },
  fresco: { fondo: '#EEF7F0', tinta: '#16302A', acento: '#1F7A4D', suave: '#D5ECDD', toldo: ['#FFD24D', '#FFFFFF'], texto2: '#476353', etiqueta: '#FFD24D', boton: '#1F7A4D' },
  noche: { fondo: '#121936', tinta: '#FFFBF1', acento: '#FFD24D', suave: '#1D2654', toldo: ['#FFD24D', '#1645B9'], texto2: '#C9CFE6', etiqueta: '#FFD24D', boton: '#C83146' },
};

const SANS = '"Nunito Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const SERIF = '"Baloo 2", "Arial Rounded MT Bold", system-ui, sans-serif';
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

function precio(n) {
  return '$' + (Number.isInteger(n) ? n : n.toFixed(2));
}

function ajustar(ctx, texto, maxAncho, tamano, fuente, peso = '700', min = 28) {
  let t = tamano;
  ctx.font = `${peso} ${t}px ${fuente}`;
  while (ctx.measureText(texto).width > maxAncho && t > min) {
    t -= 2;
    ctx.font = `${peso} ${t}px ${fuente}`;
  }
  return t;
}

function lineas(ctx, texto, maxAncho) {
  const palabras = String(texto).split(' ');
  const out = [];
  let l = '';
  for (const w of palabras) {
    const prueba = l ? l + ' ' + w : w;
    if (ctx.measureText(prueba).width > maxAncho && l) {
      out.push(l);
      l = w;
    } else l = prueba;
  }
  if (l) out.push(l);
  return out;
}

// Toldo de puesto de mercado: franjas de dos colores con borde ondulado.
function toldo(ctx, colores, y, alto, borde) {
  const n = 12;
  const w = (1080 - 56) / n;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const x = 28 + i * w;
    ctx.fillStyle = colores[i % 2];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + alto - w / 2);
    ctx.arc(x + w / 2, y + alto - w / 2, w / 2, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = borde;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();
}

export function dibujarCartel(canvas, spec, fotos = new Map()) {
  const S = 1080;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const p = { ...(PALETAS[spec.estilo] || PALETAS.calido) };
  // Con color propio: encabezado, toldo y botón llevan el suyo. El precio sigue en amarillo: es lo que más se lee.
  if (spec.color) Object.assign(p, { boton: spec.color, toldo: [spec.color, '#FFFFFF'] }, spec.estilo === 'noche' ? {} : { acento: spec.color, suave: spec.colorSuave });
  const M = 80;

  ctx.fillStyle = p.fondo;
  ctx.fillRect(0, 0, S, S);

  // Marco
  ctx.strokeStyle = p.acento;
  ctx.lineWidth = 6;
  ctx.strokeRect(28, 28, S - 56, S - 56);

  toldo(ctx, p.toldo, 28, 110, p.acento === '#FFD24D' ? '#0B1130' : p.acento);

  const logo = fotos.get(spec.logo);
  if (logo) ponerFoto(ctx, logo, S / 2 - 54, 34, 108, 54, '#FFFFFF');

  // Nombre del negocio
  let y = 182;
  ctx.textAlign = 'center';
  ctx.fillStyle = p.acento;
  ajustar(ctx, spec.nombre.toUpperCase(), S - 2 * M, 46, SERIF, '800');
  ctx.fillText(spec.nombre.toUpperCase(), S / 2, y);

  // Titular
  y += 84;
  ctx.fillStyle = p.tinta;
  const tt = ajustar(ctx, spec.titular, S - 2 * M, 96, SERIF, '800', 56);
  ctx.fillText(spec.titular, S / 2, y);
  y += Math.max(30, tt * 0.35);

  if (spec.lema) {
    y += 22;
    ctx.fillStyle = p.texto2;
    ctx.font = `700 32px ${SANS}`;
    ctx.fillText(spec.lema, S / 2, y);
  }

  // Productos
  const n = spec.lineas.length;
  const altoFila = n === 1 ? 210 : n === 2 ? 175 : spec.mas ? 116 : 140; // con «y N más» se aprieta para que quepa el pie
  y += n === 1 ? 70 : 50;
  for (const l of spec.lineas) {
    const cy = y + altoFila / 2;
    ctx.fillStyle = p.suave;
    redondo(ctx, M, y, S - 2 * M, altoFila - 18, 22);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let x = M + 28;
    const foto = fotos.get(l.foto);
    if (foto) {
      const lado = altoFila - 38;
      ponerFoto(ctx, foto, M + 10, y + 10, lado, 16);
      x = M + lado + 34;
    } else if (l.emoji) {
      ctx.font = `${n === 1 ? 96 : n === 2 ? 76 : 64}px ${EMOJI}`;
      ctx.fillText(l.emoji, x, cy - 9);
      x += n === 1 ? 124 : n === 2 ? 100 : 88;
    }
    // precio a la derecha
    ctx.textAlign = 'right';
    ctx.font = `800 ${n === 1 ? 84 : n === 2 ? 70 : 58}px ${SERIF}`;
    const pt = precio(l.precio);
    const pw = ctx.measureText(pt).width;
    const alto = n === 1 ? 96 : n === 2 ? 82 : 70;
    ctx.fillStyle = p.etiqueta;
    redondo(ctx, S - M - 28 - pw - 18, cy - 14 - alto / 2 - 6, pw + 36, alto, 18);
    ctx.fill();
    ctx.fillStyle = '#172448';
    ctx.fillText(pt, S - M - 28, cy - 12);
    const bajo = [l.precioAntes && `antes ${precio(l.precioAntes)}`, l.unidad && l.unidad !== 'pieza' && `el ${l.unidad}`].filter(Boolean).join(' · ');
    if (bajo) {
      ctx.font = `600 ${spec.mas ? 20 : 24}px ${SANS}`;
      ctx.fillStyle = p.texto2;
      ctx.fillText(bajo, S - M - 28, cy + (spec.mas ? 28 : 46));
    }
    // nombre
    ctx.textAlign = 'left';
    ctx.fillStyle = p.tinta;
    const maxNombre = S - M - 28 - pw - 30 - x;
    ajustar(ctx, l.nombre, maxNombre, n === 1 ? 62 : n === 2 ? 54 : 46, SERIF, '800', 26);
    ctx.fillText(l.nombre, x, cy + (l.destacado ? 12 : -9));
    if (l.destacado) {
      ctx.font = `800 ${n === 1 ? 32 : 26}px ${SANS}`;
      ctx.fillStyle = spec.estilo === 'noche' ? p.acento : p.boton;
      ctx.fillText(DESTACADOS[l.destacado].join(' '), x, cy - (n === 1 ? 48 : 36), maxNombre);
    }
    ctx.textBaseline = 'alphabetic';
    y += altoFila;
  }

  // Cuándo / entrega / contacto
  ctx.textAlign = 'center';
  const pie = [];
  if (spec.mas) pie.push({ t: `…y ${spec.mas} más en el menú`, peso: '700', tam: 32, color: p.acento });
  if (spec.cuando) pie.push({ t: spec.cuando, peso: '700', tam: 40, color: p.tinta });
  if (spec.entrega) pie.push({ t: spec.entrega, peso: '500', tam: 32, color: p.texto2 });
  const espacio = S - 60 - y;
  let yy = y + Math.max(40, (espacio - (pie.length * 52 + 110)) / 2) + 20;
  for (const f of pie) {
    ctx.fillStyle = f.color;
    // Si no cabe en dos renglones se achica la letra: nunca se corta («Aparta antes del…» sin la fecha).
    let tam = f.tam;
    let partes;
    do {
      ctx.font = `${f.peso} ${tam}px ${SANS}`;
      partes = lineas(ctx, f.t, S - 2 * M);
    } while (partes.length > 2 && (tam -= 2) >= 24);
    for (const ln of partes.slice(0, 3)) {
      ctx.fillText(ln, S / 2, yy);
      yy += tam + 14;
    }
  }

  // Botón de contacto
  const canal = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', telefono: 'Teléfono' }[spec.canal] || 'mensaje';
  const cta = spec.contacto ? `Pide por ${canal}: ${spec.contacto}` : `Pide por ${canal}`;
  ctx.font = `800 36px ${SANS}`;
  const bw = Math.min(S - 2 * M, ctx.measureText(cta).width + 80);
  const by = Math.min(S - 140, yy + 6);
  ctx.fillStyle = p.boton;
  redondo(ctx, (S - bw) / 2, by, bw, 74, 37);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ajustar(ctx, cta, bw - 50, 36, SANS, '800', 22);
  ctx.textBaseline = 'middle';
  ctx.fillText(cta, S / 2, by + 39);
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = p.texto2;
  ctx.font = `600 22px ${SANS}`;
  ctx.fillText(spec.zona ? `📍 ${spec.zona} · Hecho en casa` : 'Hecho en casa', S / 2, S - 50);
  return canvas;
}

function redondo(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
