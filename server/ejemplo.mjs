// MODO DE EJEMPLO: sustituye SOLO al modelo de lenguaje con un guion fijo, para probar sin gastar cuota.
// Las herramientas que se llaman son las mismas y se ejecutan de verdad. La interfaz lo etiqueta como "modo de ejemplo".

import { EJEMPLOS, PRESETS } from '../public/lib/ejemplos.js';

const COMIDAS = [
  'hamburguesas', 'hamburguesa', 'pozole', 'tamales', 'tamal', 'arepas', 'arepa', 'birria', 'quesadillas', 'chiles rellenos',
  'agua de horchata', 'horchata', 'pastel', 'galletas', 'tacos', 'cochinita', 'salbutes', 'panuchos', 'empanadas', 'bacalao',
  'romeritos', 'flan', 'gelatinas', 'pan de muerto', 'mole', 'enchiladas', 'tortas', 'sopes', 'gorditas', 'menudo', 'brownies',
];
const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const FECHAS = [
  [/15 de septiembre|fiestas patrias/i, '15 de septiembre'],
  [/2 de febrero|candelaria/i, '2 de febrero'],
  [/navidad|24 de diciembre|nochebuena/i, '24 de diciembre'],
  [/d[ií]a de muertos|2 de noviembre/i, '2 de noviembre'],
];

function cap(s) {
  return s[0].toUpperCase() + s.slice(1);
}

function detectarPreset(relato) {
  const t = String(relato || '').trim();
  const exacto = EJEMPLOS.find((e) => e.relato === t);
  if (exacto) return exacto.id;
  return null;
}

/** Extracción mínima por palabras clave: solo lo evidente; todo lo demás queda vacío para preguntarlo. */
function registroGenerico(relato) {
  const t = String(relato || '').toLowerCase();
  const vistos = [];
  for (const c of COMIDAS) {
    if (t.includes(c) && !vistos.some((v) => v.includes(c) || c.includes(v))) vistos.push(c);
  }
  const productos = (vistos.length ? vistos : ['platillo de la casa']).slice(0, 3).map((c) => ({
    nombre: cap(c),
    descripcion: '',
    emoji: '',
    unidad: 'pieza',
    ingredientes: [],
    rendimiento: null,
    empaque: null,
    otrosCostos: null,
  }));
  let dias = DIAS.filter((d) => t.includes(d) || t.includes(d.normalize('NFD').replace(/[̀-ͯ]/g, '')));
  if (/fin(es)? de semana/.test(t)) dias = [...new Set([...dias, 'sábado', 'domingo'])];
  const fecha = FECHAS.find(([re]) => re.test(relato));
  return {
    negocio: { nombre: `Cocina de ${productos[0].nombre.toLowerCase()}`, lema: '', zona: '' },
    horario: fecha ? { tipo: 'temporada', dias: [], horas: '', fecha: fecha[1] } : { tipo: 'semanal', dias, horas: '' },
    entrega: { recoger: true, domicilio: /domicilio|llevo|entrego/.test(t) },
    pedido: { canal: /instagram/.test(t) ? 'instagram' : /facebook/.test(t) ? 'facebook' : 'whatsapp', contacto: '', pagos: ['efectivo'] },
    productos,
    preguntas: [
      { campo: 'productos.0.ingredientes', pregunta: `¿Qué ingredientes usas para una tanda de ${productos[0].nombre.toLowerCase()} y cuánto cuestan?`, ejemplo: 'Carne $300, tortillas $40' },
      { campo: 'productos.0.rendimiento', pregunta: '¿Cuántas porciones salen de esa tanda?', ejemplo: '20' },
      { campo: 'horario.horas', pregunta: '¿En qué horario entregas o pasan a recoger?', ejemplo: '1 a 5 pm' },
      { campo: 'pedido.contacto', pregunta: '¿A qué WhatsApp te escriben para pedir?', ejemplo: '999 000 0000 (ejemplo)' },
    ],
  };
}

function llamada(name, args) {
  return { functionCall: { name, args } };
}

function respuestasPrevias(contents) {
  return contents.filter((c) => c.role === 'user' && c.parts.some((p) => p.functionResponse)).length;
}

function ultimaRespuesta(contents) {
  const u = [...contents].reverse().find((c) => c.role === 'user' && c.parts.some((p) => p.functionResponse));
  return u?.parts.map((p) => p.functionResponse) || [];
}

export function modeloEjemplo({ accion, relato, contents, estado }) {
  const paso = respuestasPrevias(contents);
  const uso = { totalTokenCount: 0 };

  if (accion === 'entender') {
    const id = detectarPreset(relato);
    const base = id ? PRESETS[id] : registroGenerico(relato);
    const { preguntas, ...registro } = structuredClone(base);
    if (paso === 0) return { content: { parts: [llamada('registrar_negocio', registro)] }, uso };
    if (paso === 1) {
      const ids = (estado.registro?.productos || []).map((p) => p.id);
      return { content: { parts: ids.map((pid) => llamada('calcular_costo', { producto_id: pid })) }, uso };
    }
    if (paso === 2) return { content: { parts: [llamada('pedir_datos', { preguntas })] }, uso };
    return { content: { parts: [{ text: '¡Ya casi! Revisa los datos marcados y tu cocina queda lista para vender.' }] }, uso };
  }

  // generar
  const reg = estado.registro;
  const nombres = reg.productos.map((p) => p.nombre.toLowerCase()).join(', ');
  const lista = reg.productos.map((p) => p.nombre).join(reg.productos.length > 2 ? ', ' : ' y ');
  const noche = /hamburguesa|burger|tacos|alitas|pizza/i.test(nombres + reg.negocio.nombre);
  const fresco = /pastel|galleta|flan|gelatina|horchata|ensalada|brownie/i.test(nombres);
  const temporada = reg.horario.tipo === 'temporada';
  if (paso === 0) return { content: { parts: [llamada('calcular_precios', {})] }, uso };
  if (paso === 1) {
    const faq = [
      {
        p: '¿Cómo hago mi pedido?',
        r: reg.pedido.contacto ? `Escríbenos por ${reg.pedido.canal === 'whatsapp' ? 'WhatsApp' : reg.pedido.canal} con tu nombre, qué quieres y a qué hora.` : 'Mándanos mensaje con tu nombre, qué quieres y a qué hora.',
      },
      {
        p: reg.entrega.domicilio ? '¿Llevan a domicilio?' : '¿Dónde lo recojo?',
        r: reg.entrega.domicilio
          ? `Sí${reg.entrega.notaEntrega ? ', ' + reg.entrega.notaEntrega.toLowerCase() : ''}. También puedes pasar a recoger.`
          : `Se recoge en ${reg.negocio.zona || 'nuestra cocina'}; te compartimos la ubicación al confirmar tu pedido.`,
      },
      { p: '¿Cómo puedo pagar?', r: `Aceptamos ${reg.pedido.pagos.join(' y ')}.` },
    ];
    if (temporada) faq.push({ p: '¿Hasta cuándo puedo apartar?', r: reg.horario.apartarHasta ? `Hasta el ${reg.horario.apartarHasta} o hasta agotar.` : 'Hasta agotar; aparta con tiempo.' });
    return {
      content: {
        parts: [
          llamada('redactar_textos', {
            anuncio: temporada
              ? `Este año no te quedes sin tu ${lista}. Hecho en casa, con receta de familia y mucho cariño.`
              : `Antojo resuelto: ${lista}. Todo hecho en casa, con ingredientes frescos y sazón de verdad.`,
            cierre: temporada ? 'Aparta el tuyo hoy mismo.' : 'Haz tu pedido y te lo tenemos listo.',
            lema: temporada ? 'Receta de familia, hecha en casa' : 'Hecho en casa, con sazón de verdad',
            faq,
            descripciones: reg.productos.map((p) => ({
              producto_id: p.id,
              descripcion: p.descripcion || `${p.nombre} hecho en casa, como en las fiestas de la familia.`,
              emoji: p.emoji || '🍽️',
            })),
          }),
        ],
      },
      uso,
    };
  }
  if (paso === 2) return { content: { parts: [llamada('armar_menu_publico', {})] }, uso };
  if (paso === 3) {
    const prev = ultimaRespuesta(contents)[0]?.response;
    if (prev && prev.ok === false) return { content: { parts: [{ text: 'Falta poner precio a tus productos para publicar el menú.' }] }, uso };
    const titular = temporada ? `Llegó el ${reg.horario.fecha}`.slice(0, 32) : noche ? '¡Ya es fin de semana!' : '¡Hecho en casa!';
    return { content: { parts: [llamada('generar_cartel', { estilo: noche ? 'noche' : fresco ? 'fresco' : 'calido', titular })] }, uso };
  }
  return { content: { parts: [{ text: '¡Listo! Tu menú, tu cartel y tu ficha de costos ya están armados. A vender.' }] }, uso };
}
