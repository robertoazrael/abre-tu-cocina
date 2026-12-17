// Fotos de productos y logo: se acomodan y se hacen chicas en el celular antes de subirlas.
// Todas salen cuadradas y del mismo tamaño, así el menú se ve parejo. De paso se van sin los datos
// de dónde se tomaron, porque se vuelven a dibujar.
import { coloresDe } from './color.js';

const LADO = 800;
export const urlFoto = (id) => `/api/foto/${id}.jpg`;

const abrir = (archivo) => new Promise((ok, mal) => {
  const url = URL.createObjectURL(archivo);
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => mal(new Error('No pudimos leer esa foto. Prueba con otra o con una captura de pantalla.'));
  img.src = url;
});

/** Deja mover y acercar la foto. Devuelve { imagen, colores }, o null si cancela. */
export async function acomodarFoto(archivo, ventana, { logo = false } = {}) {
  const img = await abrir(archivo);
  const [w, h] = [img.naturalWidth, img.naturalHeight];
  const lleno = LADO / Math.min(w, h);
  const minimo = logo ? Math.min(w, h) / Math.max(w, h) : 1; // el logo puede verse entero, con blanco alrededor
  let k = minimo, dx = 0, dy = 0;
  return new Promise((ok) => {
    const v = ventana(`<h3>${logo ? 'Acomoda tu logo' : 'Acomoda tu foto'}</h3><p>Muévela con el dedo.</p>
      <canvas class="acomodar" width="${LADO}" height="${LADO}"></canvas>
      <label class="zoom"><span aria-hidden="true">🔍</span><input class="rango" type="range" min="${minimo}" max="3" step="0.01" value="${k}" aria-label="Acercar"></label>
      <button type="button" class="btn prim ancho grande" data-usar>Usar esta ${logo ? 'imagen' : 'foto'}</button>`, 'Cancelar');
    const lienzo = v.querySelector('canvas');
    const ctx = lienzo.getContext('2d', { willReadFrequently: true });
    const pintar = () => {
      const [aw, ah] = [w * lleno * k, h * lleno * k];
      const tope = (d, t) => Math.max(-Math.max(0, (t - LADO) / 2), Math.min(Math.max(0, (t - LADO) / 2), d));
      dx = tope(dx, aw);
      dy = tope(dy, ah);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, LADO, LADO);
      ctx.drawImage(img, (LADO - aw) / 2 + dx, (LADO - ah) / 2 + dy, aw, ah);
    };
    pintar();
    let de = null;
    lienzo.addEventListener('pointerdown', (e) => { de = [e.clientX, e.clientY]; lienzo.setPointerCapture(e.pointerId); });
    lienzo.addEventListener('pointermove', (e) => {
      if (!de) return;
      const esc = LADO / lienzo.clientWidth;
      dx += (e.clientX - de[0]) * esc;
      dy += (e.clientY - de[1]) * esc;
      de = [e.clientX, e.clientY];
      pintar();
    });
    for (const t of ['pointerup', 'pointercancel']) lienzo.addEventListener(t, () => (de = null));
    v.querySelector('input').addEventListener('input', (e) => {
      const antes = k;
      k = Number(e.target.value);
      dx *= k / antes;
      dy *= k / antes;
      pintar();
    });
    let r = null;
    v.querySelector('[data-usar]').addEventListener('click', () => {
      let calidad = 0.84, imagen;
      do imagen = lienzo.toDataURL('image/jpeg', calidad).split(',')[1]; while (imagen.length > 600_000 && (calidad -= 0.12) > 0.2);
      r = { imagen, colores: logo ? coloresDe(ctx.getImageData(0, 0, LADO, LADO).data) : [] };
      v.close();
    });
    v.addEventListener('close', () => {
      URL.revokeObjectURL(img.src);
      ok(r);
    });
  });
}

/** Las fotos de un menú ya cargadas, para dibujarlas en el cartel. La que falle se queda con su ícono. */
export async function cargarFotos(menu) {
  const ids = [...new Set([menu.logo, ...menu.productos.map((p) => p.foto)].filter(Boolean))];
  const fotos = new Map();
  await Promise.all(ids.map((id) => new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(fotos.set(id, img));
    img.onerror = () => ok();
    img.src = urlFoto(id);
  })));
  return fotos;
}

/** Dibuja una foto cuadrada con esquinas redondas (o en círculo, con su aro). */
export function ponerFoto(ctx, img, x, y, lado, radio, aro = '') {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, lado, lado, radio);
  if (aro) {
    ctx.strokeStyle = aro;
    ctx.lineWidth = 12;
    ctx.stroke();
  }
  ctx.clip();
  ctx.drawImage(img, x, y, lado, lado);
  ctx.restore();
}
