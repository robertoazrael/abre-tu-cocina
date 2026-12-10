// Recursos externos para aprender más.
// Regla: solo enlaces verificados (respondían 200 el 10 de diciembre de 2026).
// Los videos se ofrecen como BÚSQUEDAS de YouTube y no como videos concretos: así nunca apuntamos
// a un video borrado ni recomendamos a una persona sin haber revisado su contenido.

const yt = (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;

export const RECURSOS = {
  whatsapp: [
    { titulo: 'WhatsApp Business: descarga y funciones (oficial)', url: 'https://www.whatsapp.com/business/?lang=es_LA', tipo: 'oficial' },
    { titulo: 'Información sobre el catálogo (ayuda oficial de WhatsApp)', url: 'https://faq.whatsapp.com/405903568419894/?locale=es_LA', tipo: 'oficial' },
    { titulo: 'Guía del catálogo de WhatsApp Business (oficial)', url: 'https://whatsappbusiness.com/es-la/resources/resource-library/whatsapp-business-app-resources-whatsapp-business-catalog/', tipo: 'oficial' },
    { titulo: 'Cómo hacer un catálogo en WhatsApp en 7 pasos (Tiendanube)', url: 'https://www.tiendanube.com/blog/mx/como-hacer-un-catalogo-en-whatsapp/', tipo: 'blog' },
    { titulo: 'Videos: configurar WhatsApp Business paso a paso', url: yt('cómo configurar WhatsApp Business catálogo paso a paso'), tipo: 'video' },
  ],
  publicidad: [
    { titulo: 'Meta Blueprint: cursos gratis de anuncios en Facebook e Instagram (oficial)', url: 'https://www.facebook.com/business/learn', tipo: 'oficial' },
    { titulo: 'Servicio de ayuda para empresas de Meta (oficial)', url: 'https://www.facebook.com/business/help/', tipo: 'oficial' },
    { titulo: 'Cómo hacer tu primera campaña de anuncios en redes sociales (Mercado Pago)', url: 'https://www.mercadopago.com.mx/blog/primera-campana-anuncios-redes-sociales', tipo: 'blog' },
    { titulo: 'Cómo hacer publicidad en Facebook: guía para empezar (Tiendanube)', url: 'https://www.tiendanube.com/blog/mx/como-hacer-publicidad-en-facebook', tipo: 'blog' },
    { titulo: 'Videos: anuncios de Facebook para negocio local con poco presupuesto', url: yt('anuncios facebook negocio local poco presupuesto tutorial'), tipo: 'video' },
  ],
  costos: [
    { titulo: 'Costo de recetas y menús (libro abierto de producción de alimentos)', url: 'https://espanol.libretexts.org/Bookshelves/Vocacional/Produccion_de_alimentos_servicio_y_artes_culinarias/Introducci%C3%B3n_a_la_Producci%C3%B3n_y_Servicio_de_Alimentos_(Egan)/02%3A_Men%C3%BAs_y_Recetas/2.04%3A_Costo_de_recetas_y_men%C3%BAs', tipo: 'academico' },
    { titulo: 'Precios de menú y receta: porcentaje de costo y factor de margen (libro abierto)', url: 'https://espanol.libretexts.org/Bookshelves/Vocacional/Produccion_de_alimentos_servicio_y_artes_culinarias/Introducci%C3%B3n_a_la_Producci%C3%B3n_y_Servicio_de_Alimentos_(Egan)/02%3A_Men%C3%BAs_y_Recetas/2.05%3A_Precios_de_Men%C3%BA_y_Receta', tipo: 'academico' },
    { titulo: 'Cómo calcular el precio de venta de un producto casero (Tiendanube)', url: 'https://www.tiendanube.com/blog/mx/como-calcular-el-precio-de-venta-de-un-producto/', tipo: 'blog' },
    { titulo: 'Videos: cocineras y chefs explicando cómo costear una receta', url: yt('cómo costear una receta para vender comida casera'), tipo: 'video' },
  ],
  formal: [
    { titulo: 'NOM-251-SSA1-2009, prácticas de higiene (Diario Oficial de la Federación)', url: 'https://dof.gob.mx/normasOficiales/3980/salud/salud.htm', tipo: 'oficial' },
    { titulo: 'NOM-251 en PDF (gob.mx)', url: 'https://www.gob.mx/cms/uploads/attachment/file/130964/NOM-251.pdf', tipo: 'oficial' },
    { titulo: 'Portal del SAT (oficial)', url: 'https://www.sat.gob.mx/', tipo: 'oficial' },
    { titulo: 'RESICO para personas físicas: qué es y cómo declarar (Mercado Pago)', url: 'https://www.mercadopago.com.mx/blog/resico-personas-fisicas-que-es-como-declarar', tipo: 'blog' },
    { titulo: 'Videos: manejo higiénico de alimentos para vender', url: yt('manejo higiénico de alimentos NOM-251 curso básico'), tipo: 'video' },
  ],
  pedidos: [
    { titulo: 'Crear un formulario con Google Forms (ayuda oficial)', url: 'https://support.google.com/docs/answer/6281888?hl=es', tipo: 'oficial' },
  ],
};

export const ETIQUETA_TIPO = { oficial: 'Oficial', blog: 'Guía', academico: 'Libro abierto', video: 'Buscar en YouTube' };

/** HTML de una lista de recursos (sin dependencias del DOM para poder usarla en cualquier página). */
export function listaRecursos(lista) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  return `<ul class="recursos">${lista
    .map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.titulo)}</a> <span class="tipo tipo-${r.tipo}">${ETIQUETA_TIPO[r.tipo]}</span></li>`)
    .join('')}</ul>`;
}
