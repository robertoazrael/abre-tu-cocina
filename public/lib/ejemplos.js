// Ejemplos 100% ficticios. Ningún dato real de clientes ni números reales.
// Los relatos se ofrecen como botones en la pantalla inicial.

export const EJEMPLOS = [
  {
    id: 'hamburguesas',
    etiqueta: '🍔 Hamburguesas los fines',
    relato:
      'Quiero vender hamburguesas gourmet los viernes y sábados de 6 a 10 pm desde mi casa en Playa del Carmen. Se llamaría Patio Burger. ' +
      'La clásica lleva carne de res (1.2 kg me cuesta $264), 10 panes brioche $85, queso cheddar $70 y lechuga, jitomate y cebolla $45; salen 10. ' +
      'También quiero la BBQ con tocino, igual pero con tocino y salsa BBQ, todavía no sé cuánto me cuesta el tocino. ' +
      'La caja cuesta como $6. Pueden pasar a recoger o se las llevo cerca. Pedidos por WhatsApp.',
  },
  {
    id: 'pozole',
    etiqueta: '🇲🇽 Pozole para el 15 de sep',
    relato:
      'Mi mamá hace un pozole rojo buenísimo. Quiero venderlo por litro para el 15 de septiembre en Mérida: que lo aparten antes del 12 y pasen a recogerlo de 2 a 8 pm. ' +
      'Para una olla de 10 litros uso maíz pozolero $120, carne de cerdo $480, chiles y especias $60 y la guarnición (lechuga, rábano, orégano y tostadas) $150. ' +
      'El gas de la olla sale como $40 y cada litro va en un recipiente de $8.',
  },
  {
    id: 'tamales',
    etiqueta: '🫔 Tamales del 2 de febrero',
    relato:
      'Mi tía y yo hacemos tamales de puerco en salsa verde y de rajas con queso para el Día de la Candelaria, el 2 de febrero, en Guadalajara. ' +
      'Para 50 de puerco: masa y manteca $400, carne $350, salsa verde $80 y hojas $60. Para 50 de rajas: masa y manteca $400, queso $300, rajas y jitomate $90 y hojas $60. ' +
      'Se pagan por transferencia o efectivo y se recogen en la mañana.',
  },
];

// Registros que el "modo de ejemplo" devuelve para cada relato. Reflejan SOLO lo que el relato dice:
// lo que no se dijo queda en null para que la entrevista lo pregunte.
export const PRESETS = {
  hamburguesas: {
    negocio: { nombre: 'Patio Burger', lema: '', zona: 'Playa del Carmen' },
    horario: { tipo: 'semanal', dias: ['viernes', 'sábado'], horas: '6 a 10 pm' },
    entrega: { recoger: true, domicilio: true, costoEnvio: null, notaEntrega: 'Envío solo a zonas cercanas' },
    pedido: { canal: 'whatsapp', contacto: '', anticipacion: '', pagos: ['efectivo'] },
    productos: [
      {
        nombre: 'Clásica',
        descripcion: 'Res a la plancha, cheddar fundido y verduras frescas en pan brioche.',
        emoji: '🍔',
        unidad: 'pieza',
        ingredientes: [
          { nombre: 'Carne de res (1.2 kg)', costo: 264 },
          { nombre: 'Pan brioche (10)', costo: 85 },
          { nombre: 'Queso cheddar', costo: 70 },
          { nombre: 'Lechuga, jitomate y cebolla', costo: 45 },
        ],
        rendimiento: 10,
        empaque: 6,
        otrosCostos: null,
      },
      {
        nombre: 'BBQ con tocino',
        descripcion: 'La clásica con tocino crujiente y salsa BBQ.',
        emoji: '🥓',
        unidad: 'pieza',
        ingredientes: [
          { nombre: 'Carne de res (1.2 kg)', costo: 264 },
          { nombre: 'Pan brioche (10)', costo: 85 },
          { nombre: 'Queso cheddar', costo: 70 },
          { nombre: 'Lechuga, jitomate y cebolla', costo: 45 },
          { nombre: 'Tocino', costo: null },
          { nombre: 'Salsa BBQ', costo: null },
        ],
        rendimiento: 10,
        empaque: 6,
        otrosCostos: null,
      },
    ],
    preguntas: [
      { campo: 'productos.1.ingredientes', pregunta: '¿Cuánto te cuesta el tocino y la salsa BBQ para 10 hamburguesas?', ejemplo: 'Tocino $90, salsa $35' },
      { campo: 'productos.0.otrosCostos', pregunta: '¿Cuánto gastas de gas o carbón por cada tanda de 10?', ejemplo: '$30' },
      { campo: 'pedido.contacto', pregunta: '¿A qué WhatsApp te escriben para pedir?', ejemplo: '999 000 0000 (ejemplo)' },
      { campo: 'entrega.costoEnvio', pregunta: '¿Cobras el envío? ¿Cuánto?', ejemplo: '$25' },
    ],
  },
  pozole: {
    negocio: { nombre: 'El Pozole de Mamá', lema: '', zona: 'Mérida' },
    horario: { tipo: 'temporada', dias: [], horas: '2 a 8 pm', fecha: '15 de septiembre', apartarHasta: '12 de septiembre' },
    entrega: { recoger: true, domicilio: false, costoEnvio: null, notaEntrega: '' },
    pedido: { canal: 'whatsapp', contacto: '', anticipacion: 'Aparta antes del 12 de septiembre', pagos: ['efectivo'] },
    productos: [
      {
        nombre: 'Pozole rojo',
        descripcion: 'Receta de casa, con su guarnición de lechuga, rábano, orégano y tostadas.',
        emoji: '🍲',
        unidad: 'litro',
        ingredientes: [
          { nombre: 'Maíz pozolero', costo: 120 },
          { nombre: 'Carne de cerdo', costo: 480 },
          { nombre: 'Chiles y especias', costo: 60 },
          { nombre: 'Guarnición', costo: 150 },
        ],
        rendimiento: 10,
        empaque: 8,
        otrosCostos: 40,
      },
    ],
    preguntas: [
      { campo: 'pedido.contacto', pregunta: '¿A qué WhatsApp te escriben para apartar?', ejemplo: '999 000 0000 (ejemplo)' },
      { campo: 'pedido.pagos', pregunta: '¿Aceptas transferencia además de efectivo?', ejemplo: 'Sí, transferencia' },
    ],
  },
  tamales: {
    negocio: { nombre: 'Tamales La Candelaria', lema: '', zona: 'Guadalajara' },
    horario: { tipo: 'temporada', dias: [], horas: 'en la mañana', fecha: '2 de febrero', apartarHasta: '' },
    entrega: { recoger: true, domicilio: false, costoEnvio: null, notaEntrega: '' },
    pedido: { canal: 'whatsapp', contacto: '', anticipacion: '', pagos: ['transferencia', 'efectivo'] },
    productos: [
      {
        nombre: 'Tamal de puerco en salsa verde',
        descripcion: '',
        emoji: '🫔',
        unidad: 'pieza',
        ingredientes: [
          { nombre: 'Masa y manteca', costo: 400 },
          { nombre: 'Carne de puerco', costo: 350 },
          { nombre: 'Salsa verde', costo: 80 },
          { nombre: 'Hojas', costo: 60 },
        ],
        rendimiento: 50,
        empaque: null,
        otrosCostos: null,
      },
      {
        nombre: 'Tamal de rajas con queso',
        descripcion: '',
        emoji: '🌶️',
        unidad: 'pieza',
        ingredientes: [
          { nombre: 'Masa y manteca', costo: 400 },
          { nombre: 'Queso', costo: 300 },
          { nombre: 'Rajas y jitomate', costo: 90 },
          { nombre: 'Hojas', costo: 60 },
        ],
        rendimiento: 50,
        empaque: null,
        otrosCostos: null,
      },
    ],
    preguntas: [
      { campo: 'productos.0.empaque', pregunta: '¿Cuánto te cuesta la bolsa o charola por tamal? (pon 0 si no usas)', ejemplo: '$0.50' },
      { campo: 'productos.0.otrosCostos', pregunta: '¿Cuánto gas gastas por cada vaporera de 50?', ejemplo: '$45' },
      { campo: 'horario.horas', pregunta: '¿De qué hora a qué hora pueden pasar a recoger?', ejemplo: '7 a 11 am' },
      { campo: 'pedido.contacto', pregunta: '¿A qué WhatsApp te piden?', ejemplo: '999 000 0000 (ejemplo)' },
    ],
  },
};
