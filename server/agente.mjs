// Agente de "Abre tu cocina".
// Gemini decide qué herramienta llamar; las herramientas son código real y determinista.
// Fase 1 "entender": relato → registro estructurado + faltantes + preguntas.
// Fase 2 "generar": registro aprobado → precios, textos, menú público y cartel.

import { normalizarRegistro, faltantesPublicacion, menuPublico, textoCuando, codificar, specCartel, ESTILOS_CARTEL, PAGOS, MAX_PRODUCTOS } from '../public/lib/esquema.js';
import { analizarProducto, mxn } from '../public/lib/costos.js';
import { modeloEjemplo } from './ejemplo.mjs';

export const MAX_RELATO = 1200;
export const MAX_REGISTRO_BYTES = 120000;
const MAX_VUELTAS = 6;

// ---------- Declaraciones de herramientas (formato Gemini) ----------

const S = (type, extra = {}) => ({ type, ...extra });
const ESQ_PRODUCTO = S('OBJECT', {
  properties: {
    nombre: S('STRING'),
    descripcion: S('STRING', { description: 'Una línea apetitosa, sin precios.' }),
    emoji: S('STRING', { description: 'Un solo emoji de comida.' }),
    unidad: S('STRING', { description: 'pieza, litro, orden, docena…' }),
    ingredientes: S('ARRAY', {
      items: S('OBJECT', {
        properties: {
          nombre: S('STRING'),
          costo: S('NUMBER', { nullable: true, description: 'MXN de lo que se usa en UNA tanda. null si la persona no lo dijo.' }),
        },
        required: ['nombre'],
      }),
    }),
    rendimiento: S('NUMBER', { nullable: true, description: 'Porciones por tanda. null si no lo dijo.' }),
    empaque: S('NUMBER', { nullable: true, description: 'MXN de empaque por porción. null si no lo dijo.' }),
    otrosCostos: S('NUMBER', { nullable: true, description: 'Gas/luz por tanda en MXN. null si no lo dijo.' }),
    precioManual: S('NUMBER', { nullable: true, description: 'Solo si la persona dijo a cuánto lo quiere vender.' }),
    opciones: S('ARRAY', {
      description: 'Variantes del mismo producto: rellenos, sabores o extras (máximo 20).',
      items: S('OBJECT', { properties: { nombre: S('STRING'), precioExtra: S('NUMBER', { nullable: true, description: 'MXN que se suman al precio base. 0 si cuesta igual.' }) }, required: ['nombre'] }),
    }),
  },
  required: ['nombre'],
});

const ESQ_REGISTRO = S('OBJECT', {
  properties: {
    negocio: S('OBJECT', {
      properties: { nombre: S('STRING', { description: 'Si no lo dijo, uno sencillo con su comida, como «Gorditas caseras». NUNCA inventes el nombre de una persona.' }), lema: S('STRING'), zona: S('STRING', { description: 'Colonia o ciudad, SOLO si la persona la dijo; si no, cadena vacía. No pongas el país. NUNCA calle ni número.' }) },
    }),
    horario: S('OBJECT', {
      properties: {
        tipo: S('STRING', { enum: ['semanal', 'temporada'] }),
        dias: S('ARRAY', { items: S('STRING', { enum: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] }) }),
        horas: S('STRING', { description: 'Solo horas. Ej. "6 a 10 pm". Vacío si no dijo a qué horas.' }),
        fecha: S('STRING', { description: 'Solo temporada: el día en que entrega, con número y mes. Ej. "15 de septiembre". «Para el Día de Muertos, vendo el primero» es "1 de noviembre".' }),
        apartarHasta: S('STRING'),
      },
    }),
    entrega: S('OBJECT', {
      properties: { recoger: S('BOOLEAN'), domicilio: S('BOOLEAN'), costoEnvio: S('NUMBER', { nullable: true }), notaEntrega: S('STRING') },
    }),
    pedido: S('OBJECT', {
      properties: {
        canal: S('STRING', { enum: ['whatsapp', 'instagram', 'facebook', 'telefono', 'otro'] }),
        contacto: S('STRING'),
        anticipacion: S('STRING'),
        pagos: S('ARRAY', { items: S('STRING', { enum: PAGOS }) }),
      },
    }),
    productos: S('ARRAY', { items: ESQ_PRODUCTO, description: `Máximo ${MAX_PRODUCTOS}.` }),
  },
  required: ['negocio', 'productos'],
});

const HERRAMIENTAS_ENTENDER = [
  {
    name: 'registrar_negocio',
    description: 'Guarda el borrador estructurado de la cocina. El servidor lo valida contra el esquema y devuelve errores si algo no cumple.',
    parameters: ESQ_REGISTRO,
  },
  {
    name: 'calcular_costo',
    description: 'Calcula de forma determinista el costo por porción y el precio de referencia de un producto ya registrado. Devuelve qué datos faltan.',
    parameters: S('OBJECT', { properties: { producto_id: S('STRING') }, required: ['producto_id'] }),
  },
  {
    name: 'pedir_datos',
    description: 'Registra las preguntas cortas (máximo 4) que la persona debe contestar en la entrevista porque faltan datos importantes.',
    parameters: S('OBJECT', {
      properties: {
        preguntas: S('ARRAY', {
          items: S('OBJECT', {
            properties: {
              campo: S('STRING', { description: 'Ruta del dato, ej. productos.0.empaque o horario.horas' }),
              pregunta: S('STRING', { description: 'Pregunta amable, en tú, de máximo 90 caracteres.' }),
              ejemplo: S('STRING'),
            },
            required: ['campo', 'pregunta'],
          }),
        }),
      },
      required: ['preguntas'],
    }),
  },
];

const HERRAMIENTAS_GENERAR = [
  {
    name: 'calcular_precios',
    description: 'Calcula costo por porción, precio de referencia y precio de venta de todos los productos. Indica si algún resultado es parcial.',
    parameters: S('OBJECT', { properties: {} }),
  },
  {
    name: 'redactar_textos',
    description:
      'Guarda el texto del anuncio y las preguntas frecuentes. PROHIBIDO escribir precios, cifras de dinero, días u horarios: el sistema los inserta desde el registro para que coincidan.',
    parameters: S('OBJECT', {
      properties: {
        anuncio: S('STRING', { description: 'Gancho de 1–2 frases, cálido, máximo 200 caracteres, sin precios ni horarios.' }),
        cierre: S('STRING', { description: 'Llamado a pedir, máximo 80 caracteres, sin precios.' }),
        lema: S('STRING', { description: 'Lema corto del negocio si no tiene, máximo 60 caracteres.' }),
        faq: S('ARRAY', {
          items: S('OBJECT', { properties: { p: S('STRING'), r: S('STRING') }, required: ['p', 'r'] }),
          description: '3 a 5 preguntas frecuentes basadas SOLO en datos del registro.',
        }),
        descripciones: S('ARRAY', {
          items: S('OBJECT', { properties: { producto_id: S('STRING'), descripcion: S('STRING'), emoji: S('STRING') }, required: ['producto_id'] }),
          description: 'Descripción apetitosa para productos que no tienen una.',
        }),
      },
      required: ['anuncio', 'faq'],
    }),
  },
  {
    name: 'armar_menu_publico',
    description: 'Construye el menú público (sin costos ni domicilio) y su enlace compartible a partir del registro.',
    parameters: S('OBJECT', { properties: {} }),
  },
  {
    name: 'generar_cartel',
    description: 'Genera la especificación del cartel cuadrado 1080×1080 con los mismos precios y horarios del menú.',
    parameters: S('OBJECT', {
      properties: {
        estilo: S('STRING', { enum: ESTILOS_CARTEL, description: 'calido = antojitos/tradicional, fresco = saludable/postres, noche = hamburguesas/cenas' }),
        titular: S('STRING', { description: 'Frase grande, máximo 32 caracteres, sin precios.' }),
      },
      required: ['estilo', 'titular'],
    }),
  },
];

const SISTEMA_ENTENDER = `Eres el asistente de "Abre tu cocina": ayudas a personas sin experiencia en tecnología (mamás, abuelitas, tías que cocinan delicioso) a convertir su sazón en un negocio desde casa.
Recibes un relato libre. Tu trabajo:
1. Llama registrar_negocio con lo que la persona dijo. NO inventes costos, rendimientos, precios, teléfonos ni horarios: si no lo dijo, usa null o déjalo vacío. Tampoco inventes la zona. Sí puedes proponer descripciones y un nombre sencillo para el negocio, sin nombres de personas (no «Doña Lucha»), si no los dio. Máximo ${MAX_PRODUCTOS} productos. Si vende lo mismo de varios rellenos, guisos o sabores (tortas de jamón, de milanesa y de pastor; quesadillas de 10 guisados) es UN solo producto con opciones, no varios. Si dijo un precio para cada uno, precioManual es el más bajo y cada opción lleva en precioExtra la diferencia: de queso a 25 y de rajas a 28 → precioManual 25, queso 0, rajas 3. Si dijo a qué horas, cópialas siempre en horario.horas. Todo ingrediente que la persona mencione va en la lista aunque no diga su costo (con costo null): nunca lo omitas. Si un producto es "igual que otro pero con X", copia los ingredientes del otro y agrega X (costo null si no lo dijo). Ojo con el español de México: "me sale en", "me cuesta", "gasto" = COSTO (va en otrosCostos o en ingredientes, nunca en precioManual); "lo vendo en", "lo doy a", "lo quiero dar en", "cobro" = PRECIO de venta (precioManual). Si dice un costo total de la tanda sin desglosar, ponlo en otrosCostos y deja los ingredientes con costo null. Zona solo general (colonia/ciudad), nunca domicilio. Si el relato menciona una fecha especial (15 de septiembre, 2 de febrero, Navidad, Día de Muertos) usa horario.tipo = "temporada".
2. Si registrar_negocio devuelve errores, corrige y vuelve a llamarlo.
3. Llama calcular_costo para cada producto, todos en la misma respuesta. Si son más de 6, solo para los 6 primeros.
4. Llama pedir_datos con máximo 4 preguntas sobre lo que más afecta el precio o la publicación (costos faltantes, rendimiento, empaque, horario, contacto). Si das un ejemplo de teléfono usa siempre "999 000 0000", nunca un número que parezca real.
5. Termina con UNA frase corta de ánimo en español de México, sin listas.`;

const SISTEMA_GENERAR = `Eres el asistente de "Abre tu cocina". La persona ya revisó y aprobó su registro. Haz exactamente esto, en orden:
1. calcular_precios.
2. redactar_textos: anuncio cálido y breve en español de México, sin precios, cifras de dinero, días ni horarios (el sistema los agrega). FAQ de 3 a 5 preguntas usando solo datos del registro (entrega, anticipación, pagos, zona). No prometas nada que no esté en el registro.
3. armar_menu_publico.
4. generar_cartel con el estilo que mejor vaya con la comida.
5. Termina con una frase corta de ánimo.`;

// ---------- Ejecución de herramientas (código real) ----------

function resumen(obj, max = 220) {
  const s = typeof obj === 'string' ? obj : JSON.stringify(obj);
  return s.length > max ? s.slice(0, max) + '…' : s;
}

const RE_DINERO = /\$\s?\d|\d+\s?(pesos|mxn)\b/i;
const RE_HORA = /\b\d{1,2}\s?(:\d{2})?\s?(am|pm|a\.m\.|p\.m\.|hrs?)\b/i;

function crearHerramientas(estado) {
  return {
    registrar_negocio(args) {
      const { registro, errores } = normalizarRegistro(args);
      if (!registro.productos.length) errores.push('Debe haber al menos un producto.');
      if (/\b(calle|av\.?|avenida|n[uú]m(ero)?\.?|#)\s*\d/i.test(args?.negocio?.zona || '')) {
        errores.push('La zona parece un domicilio; usa solo colonia o ciudad.');
        registro.negocio.zona = '';
      }
      // Una sola opción no es opción: es el producto mismo. Quitarla evita cobrar dos veces la diferencia.
      for (const p of registro.productos) if (p.opciones.length === 1) p.opciones = [];
      // En «horas» solo van horas: a veces el modelo mete ahí una explicación del día, y sale en el cartel.
      if (!/\d|mañana|mediod[ií]a|tarde|noche|temprano|desayuno|comida|cena|todo el d[ií]a/i.test(registro.horario.horas)) registro.horario.horas = '';
      // Si dijo a qué horas vende y el modelo no las copió, se le pide una vez que corrija.
      if (!registro.horario.horas && RE_HORAS.test(estado.relato || '') && !estado.pidioHoras) {
        estado.pidioHoras = true;
        errores.push('La persona sí dijo a qué horas vende. Llama de nuevo registrar_negocio con los mismos datos y las horas en horario.horas.');
      }
      // Cuando no le dicen dónde, el modelo a veces contesta con el país: eso no es una colonia.
      if (/^(m[eé]xico|rep[uú]blica mexicana)\.?$/i.test(registro.negocio.zona)) registro.negocio.zona = '';
      estado.registro = registro;
      return {
        ok: errores.length === 0,
        errores,
        productos: registro.productos.map((p) => ({ id: p.id, nombre: p.nombre })),
        faltan_para_publicar: faltantesPublicacion(registro).map((f) => f.motivo),
      };
    },
    calcular_costo({ producto_id } = {}) {
      if (!estado.registro) return { ok: false, error: 'Primero llama registrar_negocio.' };
      const p = estado.registro.productos.find((x) => x.id === producto_id);
      if (!p) return { ok: false, error: `No existe ${producto_id}. Ids: ${estado.registro.productos.map((x) => x.id).join(', ')}` };
      const a = analizarProducto(p, estado.registro.meta);
      return {
        ok: true,
        producto: p.nombre,
        estado: a.parcial ? 'PARCIAL' : 'COMPLETO',
        costo_por_porcion: a.costeo.costoUnitario,
        precio_referencia: a.referencia?.ok ? a.referencia.redondeado : null,
        faltantes: a.costeo.faltantes,
      };
    },
    pedir_datos({ preguntas } = {}) {
      // Coherencia: no se puede preguntar por el costo de un ingrediente que no quedó registrado.
      const incoherentes = [];
      for (const q of Array.isArray(preguntas) ? preguntas : []) {
        const m = String(q?.campo || '').match(/^productos\.(\d+)\.ingredientes/);
        const p = m && estado.registro?.productos[Number(m[1])];
        if (!p) continue;
        const nombres = p.ingredientes.map((g) => g.nombre.toLowerCase());
        const texto = String(q.pregunta || '').toLowerCase();
        const sinCosto = p.ingredientes.some((g) => g.costo === null);
        const mencionaFaltante = nombres.length === 0 || sinCosto;
        if (!mencionaFaltante && !nombres.some((n) => n && texto.includes(n.split(' ')[0]))) {
          incoherentes.push(`"${q.pregunta}" pregunta por un ingrediente que no está en ${p.nombre}. Agrégalo con costo null llamando de nuevo registrar_negocio y luego pregunta.`);
        }
      }
      if (incoherentes.length) return { ok: false, errores: incoherentes };
      const lista = (Array.isArray(preguntas) ? preguntas : [])
        .slice(0, 4)
        .map((q) => ({
          campo: String(q?.campo || '').slice(0, 60),
          pregunta: String(q?.pregunta || '').slice(0, 120),
          ejemplo: String(q?.ejemplo || '').slice(0, 60),
        }))
        .filter((q) => q.pregunta);
      estado.preguntas = lista;
      return { ok: true, registradas: lista.length };
    },
    calcular_precios() {
      const reg = estado.registro;
      const lista = reg.productos.map((p) => {
        const a = analizarProducto(p, reg.meta);
        return {
          id: p.id,
          producto: p.nombre,
          estado: a.parcial ? 'PARCIAL' : 'COMPLETO',
          costo_por_porcion: a.costeo.costoUnitario,
          precio_referencia: a.referencia?.ok ? a.referencia.redondeado : null,
          precio_venta: a.precioVenta,
          origen: a.origenPrecio,
          margen: a.estadoMargen === 'confirmado' ? `${a.margenReal}%` : a.estadoMargen,
        };
      });
      estado.precios = lista;
      return { ok: true, meta: reg.meta, productos: lista };
    },
    redactar_textos(args = {}) {
      const errores = [];
      const anuncio = String(args.anuncio || '').trim().slice(0, 240);
      const cierre = String(args.cierre || '').trim().slice(0, 100);
      for (const [k, v] of [['anuncio', anuncio], ['cierre', cierre]]) {
        if (RE_DINERO.test(v)) errores.push(`${k} contiene precios; quítalos, el sistema los inserta.`);
        if (RE_HORA.test(v)) errores.push(`${k} contiene horarios; quítalos, el sistema los inserta.`);
      }
      const faq = (Array.isArray(args.faq) ? args.faq : []).slice(0, 5);
      if (faq.length < 3) errores.push('Escribe al menos 3 preguntas frecuentes.');
      if (errores.length) return { ok: false, errores };
      const reg = estado.registro;
      reg.textos.anuncio = anuncio;
      reg.textos.cierre = cierre;
      reg.textos.faq = faq;
      if (!reg.negocio.lema && args.lema) reg.negocio.lema = String(args.lema).slice(0, 80);
      for (const d of Array.isArray(args.descripciones) ? args.descripciones : []) {
        const p = reg.productos.find((x) => x.id === d?.producto_id);
        if (!p) continue;
        if (!p.descripcion && d.descripcion) p.descripcion = String(d.descripcion);
        if (!p.emoji && d.emoji) p.emoji = String(d.emoji);
      }
      estado.registro = normalizarRegistro(reg).registro;
      return { ok: true, faq: estado.registro.textos.faq.length };
    },
    armar_menu_publico() {
      const { menu, omitidos } = menuPublico(estado.registro);
      if (!menu.productos.length) return { ok: false, error: 'Ningún producto tiene precio de venta.', omitidos };
      estado.menu = menu;
      const enlace = codificar(menu);
      return {
        ok: true,
        productos: menu.productos.map((p) => `${p.nombre} ${mxn(p.precio)}`),
        omitidos,
        cuando: menu.cuando,
        bytes_enlace: enlace.length,
        excluye: ['costos', 'ingredientes', 'margen', 'domicilio'],
      };
    },
    generar_cartel({ estilo, titular } = {}) {
      if (!estado.menu) return { ok: false, error: 'Primero llama armar_menu_publico.' };
      const t = String(titular || '').trim();
      const errores = [];
      if (!ESTILOS_CARTEL.includes(estilo)) errores.push(`estilo debe ser uno de ${ESTILOS_CARTEL.join(', ')}`);
      if (!t || t.length > 32) errores.push('titular obligatorio y de máximo 32 caracteres');
      if (RE_DINERO.test(t)) errores.push('titular sin precios');
      if (errores.length) return { ok: false, errores };
      estado.registro.cartel = { ...estado.registro.cartel, estilo, titular: t };
      estado.cartel = specCartel(estado.menu, estado.registro.cartel);
      return { ok: true, estilo, titular: t, lineas: estado.cartel.lineas.length, cuando: estado.cartel.cuando };
    },
  };
}

// ---------- Llamada a Gemini (REST, sin SDK) ----------

function configRazonamiento(modelo) {
  // Respuestas rápidas: poco razonamiento. Gemini 2.5 usa presupuesto; 3.x usa nivel.
  if (/gemini-2\.5/.test(modelo)) return { thinkingBudget: /pro/.test(modelo) ? 128 : 0 };
  return { thinkingLevel: 'low' };
}

async function llamarGemini({ apiKey, modelo, sistema, herramientas, contents, fetchImpl, senal, razonamiento = true }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;
  const generationConfig = { temperature: 0.3, maxOutputTokens: 8192 };
  if (razonamiento) generationConfig.thinkingConfig = configRazonamiento(modelo);
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      contents,
      tools: [{ functionDeclarations: herramientas }],
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
      generationConfig,
    }),
    signal: senal,
  });
  if (!res.ok) {
    const cuerpo = await res.text().catch(() => '');
    const err = new Error(`Gemini respondió ${res.status}`);
    err.status = res.status;
    err.upstream = true;
    err.detalle = cuerpo.slice(0, 300);
    throw err;
  }
  const data = await res.json();
  const content = data?.candidates?.[0]?.content;
  if (!content?.parts) throw Object.assign(new Error('Gemini no devolvió contenido.'), { status: 502 });
  return { content, uso: data.usageMetadata, modelo: data.modelVersion || modelo };
}

const RE_HORAS = /\bde \d{1,2}(:\d\d)?[^.,;]{0,20}? a \d{1,2}\b|\b\d{1,2}(:\d\d)?\s*(am|pm|hrs|horas|de la (ma[ñn]ana|tarde|noche))\b/i;
const REINTENTABLE = new Set([404, 408, 429, 500, 502, 503, 504]);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Llama a Gemini con modelos de respaldo y un presupuesto total de tiempo.
 * Si un modelo tarda más de RELEVO_MS, se le pregunta también al siguiente SIN cortar al primero: gana
 * el que conteste antes. (Antes se esperaba 11 s a cada uno, en fila, y a veces se acababa el tiempo.)
 * Antes del primer éxito puede cambiar de modelo; después se queda en el mismo (las firmas de razonamiento son por modelo).
 */
const RELEVO_MS = 5000;
function llamarConRespaldo(ctx, args) {
  const candidatos = ctx.fijo ? [ctx.fijo, ctx.fijo] : [...ctx.modelos];
  const cortes = [];
  return new Promise((ok, mal) => {
    let vivos = 0;
    let listo = false;
    let reloj;
    let ultimoError;
    const terminar = (fn, valor) => {
      listo = true;
      clearTimeout(reloj);
      cortes.forEach((c) => c.abort());
      fn(valor);
    };
    const lanzar = async () => {
      if (listo) return;
      clearTimeout(reloj);
      const restante = ctx.limite - Date.now();
      if (!candidatos.length || restante < 1500) {
        if (!vivos) terminar(mal, ultimoError || Object.assign(new Error('Sin tiempo para llamar a Gemini.'), { status: 504, upstream: true }));
        return;
      }
      const modelo = candidatos.shift();
      const corte = new AbortController();
      cortes.push(corte);
      vivos++;
      reloj = setTimeout(lanzar, ctx.relevoMs);
      const conRazonamiento = ctx.razonamiento;
      try {
        const r = await llamarGemini({ ...args, modelo, senal: AbortSignal.any([corte.signal, AbortSignal.timeout(restante)]), razonamiento: conRazonamiento });
        if (listo) return;
        ctx.fijo = modelo;
        ctx.version = r.modelo;
        ctx.intentos.push({ modelo, ok: true });
        terminar(ok, r);
      } catch (e) {
        if (listo) return;
        vivos--;
        const status = e.status || (e.name === 'TimeoutError' || e.name === 'AbortError' ? 408 : 0);
        ctx.intentos.push({ modelo, ok: false, status });
        ultimoError = Object.assign(e, { status, upstream: true });
        if (status === 400 && conRazonamiento && /thinking/i.test(e.detalle || '')) {
          ctx.razonamiento = false;
          candidatos.unshift(modelo);
          return lanzar();
        }
        if (!REINTENTABLE.has(status)) return terminar(mal, e);
        await espera(400);
        lanzar();
      }
    };
    lanzar();
  });
}

// ---------- Bucle del agente ----------

/**
 * @param {{accion:'entender'|'generar', relato?:string, registro?:object}} entrada
 * @param {{apiKey?:string, modelo?:string, ejemplo?:boolean, fetchImpl?:Function}} opciones
 */
export async function ejecutarAgente(entrada, opciones = {}) {
  const accion = entrada?.accion;
  if (accion !== 'entender' && accion !== 'generar') throw Object.assign(new Error('acción inválida'), { status: 400 });

  const estado = { relato: entrada.relato, registro: null, preguntas: [], precios: null, menu: null, cartel: null };
  let mensajeUsuario;

  if (accion === 'entender') {
    const relato = String(entrada.relato || '').trim();
    if (relato.length < 10) throw Object.assign(new Error('Cuéntanos un poco más (mínimo 10 caracteres).'), { status: 400 });
    if (relato.length > MAX_RELATO) throw Object.assign(new Error(`El relato es muy largo (máximo ${MAX_RELATO}).`), { status: 413 });
    mensajeUsuario = `Relato de la persona:\n"""${relato}"""`;
  } else {
    const bytes = JSON.stringify(entrada.registro || {}).length;
    if (bytes > MAX_REGISTRO_BYTES) throw Object.assign(new Error('Registro demasiado grande.'), { status: 413 });
    const { registro } = normalizarRegistro(entrada.registro);
    if (!registro.productos.length) throw Object.assign(new Error('Agrega al menos un producto.'), { status: 400 });
    estado.registro = registro;
    // Al modelo no le mandamos su teléfono ni sus datos de cobro: no los necesita para escribir.
    const { contacto, transferencia, ...pedido } = registro.pedido;
    const vista = {
      ...registro,
      pedido: { ...pedido, tiene_contacto: Boolean(contacto) },
      productos: registro.productos.map(({ ingredientes, ...p }) => ({ ...p, ingredientes: ingredientes.length })),
    };
    mensajeUsuario = `Registro aprobado (los costos de ingredientes se omiten aquí):\n${JSON.stringify(vista)}\nCuándo: ${textoCuando(registro)}`;
  }

  const modoEjemplo = opciones.ejemplo || !opciones.apiKey;
  const modelos = String(opciones.modelo || 'gemini-flash-lite-latest,gemini-flash-latest,gemini-2.5-flash-lite')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  const ctx = { modelos, fijo: null, version: null, limite: Date.now() + (opciones.limiteMs || 24000), razonamiento: true, relevoMs: opciones.relevoMs || RELEVO_MS, intentos: [] };
  const herramientas = accion === 'entender' ? HERRAMIENTAS_ENTENDER : HERRAMIENTAS_GENERAR;
  const sistema = accion === 'entender' ? SISTEMA_ENTENDER : SISTEMA_GENERAR;
  const impl = createHerramientasSafe(estado);
  const acciones = [];
  const contents = [{ role: 'user', parts: [{ text: mensajeUsuario }] }];
  let mensajeFinal = '';
  let tokens = 0;

  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
    const t0 = Date.now();
    let respuesta;
    try {
      respuesta = modoEjemplo
        ? modeloEjemplo({ accion, relato: entrada.relato, contents, estado })
        : await llamarConRespaldo(ctx, { apiKey: opciones.apiKey, sistema, herramientas, contents, fetchImpl: opciones.fetchImpl || fetch });
    } catch (e) {
      // Si ya entendió la cocina (o ya escribió los textos) y falla una vuelta posterior, se usa lo que hay:
      // lo que falte lo completa el código o lo llena ella. No se tira el trabajo hecho.
      const suficiente = accion === 'entender' ? estado.registro?.productos.length : acciones.some((a) => a.herramienta === 'redactar_textos' && a.ok);
      if (!suficiente) throw e;
      break;
    }
    const { content, uso } = respuesta;
    tokens += uso?.totalTokenCount || 0;
    contents.push({ role: 'model', parts: content.parts });

    const llamadas = content.parts.filter((p) => p.functionCall);
    const texto = content.parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join(' ').trim();
    if (texto) mensajeFinal = texto;
    if (!llamadas.length) break;

    const respuestas = [];
    for (const parte of llamadas) {
      const { name, args, id } = parte.functionCall;
      const t1 = Date.now();
      const resultado = impl[name] ? impl[name](args || {}) : { ok: false, error: `Herramienta desconocida: ${name}` };
      acciones.push({
        vuelta: vuelta + 1,
        herramienta: name,
        entrada: resumen(args || {}),
        salida: resumen(resultado),
        ok: resultado.ok !== false,
        ms: Date.now() - t1,
        msModelo: Date.now() - t0,
      });
      respuestas.push({ functionResponse: { name, ...(id ? { id } : {}), response: resultado } });
    }
    contents.push({ role: 'user', parts: respuestas });
  }

  if (!estado.registro) throw Object.assign(new Error('El agente no pudo estructurar el relato. Intenta con más detalle.'), { status: 502 });

  // Red de seguridad determinista: si el modelo se saltó un paso obligatorio, se ejecuta en código y se reporta.
  const forzadas = [];
  const llamadas = new Set(acciones.map((a) => a.herramienta));
  if (accion === 'generar' && !(llamadas.has('armar_menu_publico') && !estado.menu)) {
    if (!estado.precios) forzadas.push(['calcular_precios', {}]);
    if (!estado.menu) forzadas.push(['armar_menu_publico', {}]);
    if (!estado.cartel) forzadas.push(['generar_cartel', { estilo: estado.registro.cartel.estilo || 'calido', titular: estado.registro.negocio.nombre.slice(0, 32) || 'Hecho en casa' }]);
  }
  for (const [name, args] of forzadas) {
    const r = impl[name](args);
    acciones.push({ vuelta: 'código', herramienta: name, entrada: resumen(args), salida: resumen(r), ok: r.ok !== false, ms: 0, forzada: true });
  }

  return {
    accion,
    modo: modoEjemplo ? 'ejemplo' : 'gemini',
    modelo: modoEjemplo ? 'modo de ejemplo (guion, sin IA)' : ctx.version || ctx.fijo,
    intentos: modoEjemplo ? [] : ctx.intentos,
    tokens,
    registro: estado.registro,
    preguntas: estado.preguntas,
    faltantesPublicacion: faltantesPublicacion(estado.registro),
    menu: estado.menu,
    cartel: estado.cartel,
    mensaje: mensajeFinal,
    acciones,
  };
}

function createHerramientasSafe(estado) {
  const h = crearHerramientas(estado);
  const seguro = {};
  for (const [k, fn] of Object.entries(h)) {
    seguro[k] = (args) => {
      try {
        return fn(args);
      } catch (e) {
        return { ok: false, error: `Error interno en ${k}: ${e.message}` };
      }
    };
  }
  return seguro;
}
