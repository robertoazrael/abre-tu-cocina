// Renderiza el cartel cuadrado (1080×1080) en un <canvas> a partir de la especificación. Sin IA de imágenes.

const PALETAS = {
  calido: { fondo: '#F7E6CC', tinta: '#3A2213', acento: '#C8402B', suave: '#E9C99D', banda: ['#C8402B', '#E58F2A', '#2F6B4F', '#D9467A', '#3D6FB6'], texto2: '#6B4A33' },
  fresco: { fondo: '#EAF5EC', tinta: '#1F3B2C', acento: '#2F7A55', suave: '#CFE7D6', banda: ['#2F7A55', '#F0A6B8', '#F6C453', '#7FB6E0', '#2F7A55'], texto2: '#476353' },
  noche: { fondo: '#1C1714', tinta: '#FFF4E6', acento: '#F2B33D', suave: '#3A302A', banda: ['#F2B33D', '#E2543A', '#F2B33D', '#E2543A', '#F2B33D'], texto2: '#D9C6AE' },
};

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';
const SERIF = 'Georgia, "Times New Roman", "Noto Serif", serif';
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

function papelPicado(ctx, colores, y, alto) {
  const n = 9;
  const w = 1080 / n;
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,.15)';
  ctx.beginPath();
  ctx.moveTo(0, y + 6);
  ctx.lineTo(1080, y + 6);
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colores[i % colores.length];
    const x = i * w + 6;
    ctx.beginPath();
    ctx.moveTo(x, y + 6);
    ctx.lineTo(x + w - 12, y + 6);
    ctx.lineTo(x + w - 12, y + alto - 20);
    for (let k = 4; k >= 0; k--) {
      const px = x + ((w - 12) / 4) * k;
      ctx.lineTo(px, y + alto - (k % 2 ? 4 : 20));
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath();
    ctx.arc(x + (w - 12) / 2, y + alto / 2 - 2, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function dibujarCartel(canvas, spec) {
  const S = 1080;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const p = PALETAS[spec.estilo] || PALETAS.calido;
  const M = 80;

  ctx.fillStyle = p.fondo;
  ctx.fillRect(0, 0, S, S);

  // Marco
  ctx.strokeStyle = p.acento;
  ctx.lineWidth = 6;
  ctx.strokeRect(28, 28, S - 56, S - 56);

  papelPicado(ctx, p.banda, 28, 96);

  // Nombre del negocio
  let y = 182;
  ctx.textAlign = 'center';
  ctx.fillStyle = p.acento;
  ajustar(ctx, spec.nombre.toUpperCase(), S - 2 * M, 46, SANS, '800');
  ctx.fillText(spec.nombre.toUpperCase(), S / 2, y);

  // Titular
  y += 84;
  ctx.fillStyle = p.tinta;
  const tt = ajustar(ctx, spec.titular, S - 2 * M, 88, SERIF, '700', 56);
  ctx.fillText(spec.titular, S / 2, y);
  y += Math.max(30, tt * 0.35);

  if (spec.lema) {
    y += 22;
    ctx.fillStyle = p.texto2;
    ctx.font = `italic 400 32px ${SERIF}`;
    ctx.fillText(spec.lema, S / 2, y);
  }

  // Productos
  const n = spec.lineas.length;
  const altoFila = n === 1 ? 210 : n === 2 ? 175 : 140;
  y += n === 1 ? 70 : 50;
  for (const l of spec.lineas) {
    const cy = y + altoFila / 2;
    ctx.fillStyle = p.suave;
    redondo(ctx, M, y, S - 2 * M, altoFila - 18, 22);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let x = M + 28;
    if (l.emoji) {
      ctx.font = `${n === 1 ? 96 : n === 2 ? 76 : 64}px ${EMOJI}`;
      ctx.fillText(l.emoji, x, cy - 9);
      x += n === 1 ? 124 : n === 2 ? 100 : 88;
    }
    // precio a la derecha
    ctx.textAlign = 'right';
    ctx.fillStyle = p.acento;
    ctx.font = `800 ${n === 1 ? 92 : n === 2 ? 76 : 64}px ${SANS}`;
    const pt = precio(l.precio);
    const pw = ctx.measureText(pt).width;
    ctx.fillText(pt, S - M - 28, cy - 14);
    if (l.unidad && l.unidad !== 'pieza') {
      ctx.font = `600 24px ${SANS}`;
      ctx.fillStyle = p.texto2;
      ctx.fillText(`el ${l.unidad}`, S - M - 28, cy + 32);
    }
    // nombre
    ctx.textAlign = 'left';
    ctx.fillStyle = p.tinta;
    const maxNombre = S - M - 28 - pw - 30 - x;
    ajustar(ctx, l.nombre, maxNombre, n === 1 ? 60 : n === 2 ? 52 : 44, SANS, '700', 26);
    ctx.fillText(l.nombre, x, cy - 9);
    ctx.textBaseline = 'alphabetic';
    y += altoFila;
  }

  // Cuándo / entrega / contacto
  ctx.textAlign = 'center';
  const pie = [];
  if (spec.cuando) pie.push({ t: '📅 ' + spec.cuando, peso: '700', tam: 40, color: p.tinta });
  if (spec.entrega) pie.push({ t: spec.entrega, peso: '500', tam: 32, color: p.texto2 });
  const espacio = S - 60 - y;
  let yy = y + Math.max(40, (espacio - (pie.length * 52 + 110)) / 2) + 20;
  for (const f of pie) {
    ctx.fillStyle = f.color;
    ctx.font = `${f.peso} ${f.tam}px ${SANS}`;
    for (const ln of lineas(ctx, f.t, S - 2 * M).slice(0, 2)) {
      ctx.fillText(ln, S / 2, yy);
      yy += f.tam + 14;
    }
  }

  // Botón de contacto
  const canal = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', telefono: 'Teléfono' }[spec.canal] || 'mensaje';
  const cta = spec.contacto ? `Pide por ${canal}: ${spec.contacto}` : `Pide por ${canal}`;
  ctx.font = `800 36px ${SANS}`;
  const bw = Math.min(S - 2 * M, ctx.measureText(cta).width + 80);
  const by = Math.min(S - 140, yy + 6);
  ctx.fillStyle = p.acento;
  redondo(ctx, (S - bw) / 2, by, bw, 74, 37);
  ctx.fill();
  ctx.fillStyle = spec.estilo === 'noche' ? '#1C1714' : '#FFFFFF';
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
