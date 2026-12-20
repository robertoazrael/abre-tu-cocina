// Entrar con el correo: se pide, llega un código de 6 números y con él se abre la cuenta. Sin contraseña.
//
//   codigos/<huella>   código vigente de un correo (solo su huella), intentos y cuántos se han mandado
//                      y, si ya hay cuenta, un enlace que abre lo mismo con un toque. Cada uno sirve una vez: el botón puede
//                      abrirse dentro de la app de correo, y el código le queda para entrar en su navegador.
//   codigos/pase-<id>  prueba (solo huella) de que alguien sin cuenta ya comprobó su correo; sirve para registrarse
//
// Saber el WhatsApp de una cocina nunca abre su cuenta: solo hace que el código llegue al correo de su dueña.
// Si perdió ese correo, lo cambia Roberto después de comprobar que es ella (scripts/cambiar-correo.mjs):
// se avisa al correo anterior, hay 24 horas para detenerlo y hasta entonces el nuevo no abre.

import { randomBytes, randomInt, randomUUID, createHash } from 'node:crypto';
import { leer, guardar, borrar, cambiar, crear } from './almacen.mjs';
import { mandar, enlaceConfiable, SOPORTE } from './correo.mjs';
import { abrirSesion, buscarContacto, datosCuenta, limpiarCorreo, normalizarWhatsApp, ponerCorreo, registrar, rondaDe, soltarContacto, apartarContacto } from './prospectos.mjs';

const VIVE_MS = 10 * 60 * 1000;
const PASE_MS = 60 * 60 * 1000;
const ESPERA_MS = 30 * 1000; // entre un envío y otro
const POR_HORA = 8;
const INTENTOS = 5;
export const ESPERA_CAMBIO_MS = 24 * 3600 * 1000;

const falla = (mensaje, status = 400, extra = {}) => Object.assign(new Error(mensaje), { status, extra });
const sha = (t) => createHash('sha256').update(t).digest('hex');
const claveDe = (uso, correo) => sha(`${uso}:${correo}`).slice(0, 40);

/** «lu•••@gmail.com»: alcanza para que ella lo reconozca, no para que otro lo adivine. */
export function pista(correo) {
  const [n, d] = correo.split('@');
  return `${n.slice(0, n.length > 3 ? 2 : 1)}•••@${d}`;
}
const fechaHora = (ms) => new Date(ms).toLocaleString('es-MX', { timeZone: 'America/Cancun', weekday: 'long', hour: 'numeric', minute: '2-digit' });

export async function mandarCodigo(uso, correo, sitio) {
  const clave = claveDe(uso, correo);
  const ahora = Date.now();
  const codigo = String(randomInt(1_000_000)).padStart(6, '0');
  const sal = randomUUID();
  // El enlace es solo para quien ya tiene cuenta: puede abrirse en otro navegador y ahí no estaría el menú
  // que alguien nuevo acaba de armar.
  const c = uso === 'entrar' && sitio && enlaceConfiable(sitio) ? await buscarContacto('correo', correo) : null;
  const secreto = c && c.desde <= ahora ? randomBytes(24).toString('base64url') : '';
  const nuevo = (x) => {
    const envios = (x?.envios || []).filter((t) => ahora - t < 3600e3);
    if (envios.length && ahora - envios.at(-1) < ESPERA_MS) throw falla('Ya te mandamos un código. Espera medio minuto para pedir otro.', 429);
    if (envios.length >= POR_HORA) throw falla('Ya pediste varios códigos. Espera una hora e intenta otra vez.', 429);
    return { huella: sha(sal + codigo), sal, vence: ahora + VIVE_MS, intentos: 0, ...(secreto ? { enlace: sha(secreto), cuenta: c.cuenta } : {}), envios: [...envios, ahora] };
  };
  if (!(await crear('codigos', clave, nuevo(null)))) await cambiar('codigos', clave, nuevo);
  await mandar({
    para: correo,
    asunto: `${codigo} es tu código de Abre tu Cocina`,
    lineas: [uso === 'entrar' ? secreto ? 'Toca el botón para entrar a tu cocina en este celular:' : 'Este es tu código para entrar a tu cocina:' : 'Este es tu código para confirmar tu correo:', secreto ? 'El botón y el código sirven una vez cada uno, por 10 minutos.' : 'Escríbelo en la página donde lo pediste. Sirve por 10 minutos.', 'No compartas este correo con nadie. Si no lo pediste tú, no hagas nada.'],
    destacado: codigo,
    boton: secreto ? { texto: 'Entrar a mi cocina', url: `${sitio}/#entrar=${clave}.${secreto}`, luego: 'Si quieres entrar donde pediste este correo, escribe allá este código:' } : null,
  });
}

/** Comprueba el código y lo gasta. Cinco intentos y hay que pedir otro. */
export async function comprobar(uso, correo, dado) {
  const d = String(dado || '').replace(/\D/g, '');
  if (d.length !== 6) throw falla('El código son 6 números.');
  let bien = false;
  let motivo = 'Ese código ya no sirve. Pide otro.';
  await cambiar('codigos', claveDe(uso, correo), (x) => {
    bien = false;
    if (!x.huella || x.vence < Date.now() || x.intentos >= INTENTOS) return null;
    bien = x.huella === sha(x.sal + d);
    if (!bien) motivo = x.intentos + 1 >= INTENTOS ? 'Fallaste varias veces. Pide otro código.' : 'Ese código no es. Revisa los 6 números.';
    return bien ? { ...x, huella: '', envios: [] } : { ...x, intentos: x.intentos + 1 };
  });
  if (!bien) throw falla(motivo);
}

/** A qué correo va: el que escribió o, si no se acuerda, el de la cuenta con ese WhatsApp. */
async function destino(e) {
  if (e?.whatsapp) {
    const wa = normalizarWhatsApp(e.whatsapp);
    if (!wa) throw falla('Ese WhatsApp no parece completo (10 dígitos).');
    const c = await buscarContacto('whatsapp', wa);
    const p = c && (await leer('prospectos', c.cuenta));
    if (!p) throw falla('No encontramos una cuenta con ese WhatsApp.', 404);
    if (!p.correo) throw falla('Esa cuenta todavía no tiene correo. Pide ayuda y te contestamos.', 409, { sinCorreo: true });
    return p.correo;
  }
  const correo = limpiarCorreo(e?.correo);
  if (!correo) throw falla('Ese correo no parece completo. Revisa que lleve @ y termine como .com');
  return correo;
}

/** `sitio`: dirección propia para el enlace. Viene de la configuración, nunca de lo que diga la solicitud. */
export async function pedirCodigo(e, sitio) {
  const correo = await destino(e);
  await mandarCodigo('entrar', correo, sitio);
  return { ok: true, para: e.whatsapp ? pista(correo) : correo };
}

/** El botón del correo: «<huella del correo>.<secreto>». */
export async function entrarConEnlace(dado) {
  const [clave, secreto] = String(dado || '').slice(0, 120).split('.');
  let cuenta = '';
  if (/^[a-f0-9]{40}$/.test(clave) && secreto) {
    await cambiar('codigos', clave, (x) => {
      cuenta = '';
      if (!x.enlace || x.vence < Date.now() || x.enlace !== sha(secreto)) return null;
      cuenta = x.cuenta;
      return { ...x, enlace: '', envios: [] };
    });
  }
  const p = cuenta && (await leer('prospectos', cuenta));
  const correo = p && [p.correo, p.cambio?.correo].find((c) => c && claveDe('entrar', c) === clave);
  if (!correo) throw falla('Ese enlace ya no sirve. Pide otro y te llega en un momento.');
  return abrirPorCorreo(correo);
}

export async function entrarConCodigo(e) {
  const correo = await destino(e);
  await comprobar('entrar', correo, e.codigo);
  const c = await buscarContacto('correo', correo);
  if (!c) {
    const pase = randomUUID();
    await guardar('codigos', `pase-${pase}`, { huella: sha(pase + correo), vence: Date.now() + PASE_MS });
    return { ok: true, nueva: true, pase, correo };
  }
  return abrirPorCorreo(correo);
}

/** Ya demostró que recibe ese correo: se abre su cuenta. */
async function abrirPorCorreo(correo) {
  const c = await buscarContacto('correo', correo);
  if (!c) throw falla('Ese correo ya no tiene cuenta.');
  if (c.desde > Date.now()) throw falla(`Por seguridad, tu correo nuevo abre tu cuenta a partir del ${fechaHora(c.desde)}.`, 409);
  let p = await leer('prospectos', c.cuenta);
  // Recibió el código: ese correo es suyo. Si es el que cambió soporte, ahora sí se hace el cambio.
  const cambio = p.cambio?.correo === correo;
  if (cambio || !p.correoVerificado) p = await ponerCorreo(c.cuenta, correo, { cerrarTodo: cambio });
  return { ok: true, token: await abrirSesion(c.cuenta, rondaDe(p)), ...datosCuenta(p) };
}

/** Cuenta nueva, con el correo que ya comprobó. */
export async function registrarConPase(e) {
  const id = String(e?.pase || '').slice(0, 40);
  const clave = `pase-${id}`;
  const correo = limpiarCorreo(e?.correo);
  const pase = await leer('codigos', clave);
  if (!pase || pase.vence < Date.now() || pase.huella !== sha(id + correo)) throw falla('Confirma otra vez tu correo para terminar.', 400, { sinPase: true });
  const r = await registrar({ ...e, correo });
  if (r.ok) await borrar('codigos', clave);
  else if (r.duena) {
    const p = await leer('prospectos', r.duena);
    delete r.duena;
    r.conCorreo = Boolean(p?.correo);
    r.errores = [p?.correo ? `Ese WhatsApp ya tiene cuenta con el correo ${pista(p.correo)}.` : 'Ese WhatsApp ya tiene una cuenta. Pide ayuda para entrar.'];
  }
  return r;
}

// ---------- Cambiar el correo desde adentro ----------

export async function pedirCambioCorreo(s, e) {
  const correo = await destino({ correo: e?.correo });
  const c = await buscarContacto('correo', correo);
  if (c && c.cuenta !== s.clave) throw falla('Ese correo ya está en otra cuenta.', 409);
  if (correo === s.prospecto.correo && s.prospecto.correoVerificado) throw falla('Ese ya es tu correo.');
  await mandarCodigo(`cambio:${s.clave}`, correo);
  return { ok: true, para: correo };
}

export async function confirmarCambioCorreo(s, e) {
  const correo = await destino({ correo: e?.correo });
  await comprobar(`cambio:${s.clave}`, correo, e?.codigo);
  const previo = s.prospecto.correo;
  const p = await ponerCorreo(s.clave, correo);
  if (!p) throw falla('Ese correo ya está en otra cuenta.', 409);
  if (previo && previo !== correo && s.prospecto.correoVerificado) await avisarCambio(previo, `Cambiaron el correo de tu cuenta a ${pista(correo)}.`);
  return { ok: true, ...datosCuenta(p) };
}

const avisarCambio = (para, que) =>
  mandar({ para, asunto: 'Cambio de correo en tu cuenta de Abre tu Cocina', lineas: [que, `Si fuiste tú, no hagas nada. Si no fuiste tú, contesta este mensaje o escribe a ${SOPORTE()} lo antes posible.`], responderA: SOPORTE() }).catch(() => {});

// ---------- Ya no tiene ese correo ----------

/** Le llega a soporte. La respuesta es igual exista o no la cuenta. */
export async function pedirAyuda(e) {
  const wa = normalizarWhatsApp(e?.whatsapp);
  const correo = limpiarCorreo(e?.correo);
  if (!wa) throw falla('Escribe tu WhatsApp a 10 dígitos, el de tu cocina.');
  if (!correo) throw falla('Escribe un correo que sí puedas abrir.');
  const c = await buscarContacto('whatsapp', wa);
  const p = c && (await leer('prospectos', c.cuenta));
  await mandar({
    para: SOPORTE(),
    responderA: correo,
    asunto: 'Ayuda para entrar a una cocina',
    lineas: [
      `WhatsApp: ${wa}\nCorreo nuevo que pide: ${correo}\nMensaje: ${String(e?.mensaje || '(sin mensaje)').replace(/[\u0000-\u001f]/g, ' ').slice(0, 400)}`,
      p ? `La cuenta existe: ${p.alias}. Correo actual: ${p.correo ? pista(p.correo) : 'ninguno'}. Creada: ${p.creado.slice(0, 10)}.` : 'NO hay ninguna cuenta con ese WhatsApp.',
      'Antes de cambiarlo, llama al número registrado (no a otro que te den) y pregunta algo que solo ella sepa: sus últimos pedidos, sus precios o lo que le cuesta un ingrediente. Quien entre puede cambiar la cuenta donde le pagan.',
      `Para cambiarlo: node scripts/cambiar-correo.mjs ${wa} ${correo}`,
    ],
  });
  return { ok: true };
}

/** Solo el dueño del proyecto. Se activa en 24 horas, salvo que la cuenta no tuviera un correo comprobado. */
export async function cambiarPorSoporte({ contacto, correo: nuevo }) {
  const correo = limpiarCorreo(nuevo);
  const esCorreo = String(contacto || '').includes('@');
  const c = await buscarContacto(esCorreo ? 'correo' : 'whatsapp', esCorreo ? limpiarCorreo(contacto) : normalizarWhatsApp(contacto));
  const p = c && (await leer('prospectos', c.cuenta));
  if (!p) throw falla('No hay una cuenta con ese contacto.', 404);
  if (!correo) throw falla('El correo nuevo no es válido.');
  if (correo === p.correo) throw falla('Ese ya es su correo.');
  const desde = p.correoVerificado ? Date.now() + ESPERA_CAMBIO_MS : 0;
  await quitarCambio(c.cuenta);
  if (!(await apartarContacto('correo', correo, c.cuenta, desde))) throw falla('Ese correo ya está en otra cuenta.', 409);
  await cambiar('prospectos', c.cuenta, (x) => ({ ...x, cambio: { correo, desde } }));
  if (desde) await avisarCambio(p.correo, `Nos pidieron cambiar el correo de tu cuenta a ${pista(correo)}. El cambio se hace el ${fechaHora(desde)}.`);
  await mandar({ para: correo, asunto: 'Tu correo nuevo en Abre tu Cocina', lineas: [desde ? `Ya aprobamos tu cambio. Por seguridad, podrás entrar con este correo a partir del ${fechaHora(desde)}.` : 'Ya puedes entrar a tu cocina con este correo.', 'Entra a abretucocina.com, toca «Entrar» y escribe este correo.'] });
  return { ok: true, alias: p.alias, desde: desde ? new Date(desde).toISOString() : null };
}

/** «No fui yo»: se detiene el cambio desde cualquier celular donde la cuenta esté abierta. */
export async function quitarCambio(cuenta) {
  const p = await leer('prospectos', cuenta);
  if (p?.cambio && p.cambio.correo !== p.correo) await soltarContacto('correo', p.cambio.correo, cuenta);
  return cambiar('prospectos', cuenta, ({ cambio, ...x }) => (cambio ? x : null));
}
