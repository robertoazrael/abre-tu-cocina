# Roadmap

Ideas y pendientes, de lo más próximo a lo más lejano. En la Fase 4 del panel esta lista pasa a /admin, para moverla desde ahí.
Regla de fondo: el kit es gratis y sirve de demo; se cobra por ayudantes que ahorran trabajo.

## Ya
- Panel /admin: buscar y borrar, límites (2 cocinas, 10 productos) con excepciones por cuenta, salud técnica y uso (IA, correos, asistentes, espacio).
- Fotos en Cloudflare R2, en carpetas por cocina. Las de antes se pasan desde el panel.
- Dictar el relato también en la computadora; relato de hasta 2500 caracteres.

## Siguiente
- **Cuántos puedes vender en cada venta** (existencias desde el inicio). Hoy en Mis pedidos un solo botón dice «Se acabó o quedan pocos» y confunde. Separarlo en dos: **«Se acabó»** (cierra ese platillo) y **«Cuántos tengo»** (existencias). Y al armar el menú preguntar, para cada platillo, cuántos puede hacer **por venta** (un solo día, cada día o cada horario), con un valor sugerido para que no quede infinito. Con eso van los avisos mientras cocina, también en el modo *Atiende tu cocina en vivo*: «De los 20 que dijiste, ya quedan 3». Al llegar a 0, el menú lo marca agotado solo. Idea de Roberto tras la prueba del 22 de diciembre de 2026.
- **Entrar sin contraseña de correo**: con la huella o la cara del teléfono (llaves de acceso), o abriendo un teléfono nuevo desde el que ya tiene sesión (código QR). El correo queda solo para recuperar la cuenta. El primer cocinero real no pudo entrar porque no recordaba la contraseña de su correo, y además baja el gasto de Resend (100 correos al día).
- **Roadmap dentro del panel** (Fase 4): esta lista, editable y con estado.
- **Video tutorial con una persona a cuadro** (Roberto) explicando paso a paso: los usuarios no son técnicos. No hace falta demo: lo gratis es la demo.
- **Guía de estilo de su cocina** (gratis): con sus colores, su nombre y sus platillos se le arman instrucciones listas para copiar a Meta AI en WhatsApp, Gemini o ChatGPT (versiones gratis), con tamaño cuadrado y fondo, para que genere fotos de sus platillos y las suba.
- **Mejorar la foto con IA**: con la foto que ella tomó, mejorar la luz, el fondo y el encuadre. Probar primero la generación de imágenes de Gemini y medir su costo; si sale caro, es de pago. Va después de armar el menú.

## Pagado (ayudantes)
- **App de voz** como canal principal: siempre escuchando y contestando con voz; crear y cambiar todo platicando, incluso generar imágenes.
- **Revisar pagos**: primero leyendo la foto del comprobante; después con los correos de aviso del banco (Santander, Banco Azteca, BBVA, Nu).
- **Más de 2 cocinas o más de 10 productos**, y ver sus ventas con más detalle.

## Asistentes y canales
- **Muse u otro asistente arma la cocina platicando**: crear, cambiar y borrar menús y productos, y preguntar lo que falte. Hoy la API (`/api/v1`) solo deja ver el menú y los pedidos, anotar y avanzar pedidos, cambiar precio, destacar, poner existencias y pausar.
- **Canal de WhatsApp** (en prueba).
- **Ser proveedor de tecnología de Meta** (Tech Provider) para conectar WhatsApp de las cocineras sin que hagan trámites.

## Panel
- Pasar al panel lo que hoy usa `CLAVE_ADMIN` (exportar CSV, soporte por correo) y quitar esa variable.
