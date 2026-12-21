# Manual del administrador

El panel vive en **`/admin`** del mismo sitio (producción: `abretucocina.com/admin`; pruebas: `abre-tu-cocina-stg.netlify.app/admin`). Lo usa solo el dueño del proyecto o quien tenga su correo en `ADMIN_CORREOS`.

## Entrar

1. Escribe tu correo. Si está en `ADMIN_CORREOS` te llega un código de 6 números; si no, la pantalla dice lo mismo pero no se manda nada (así nadie averigua qué correos son administradores).
2. La sesión dura **12 horas** y deja de servir si quitan tu correo de la lista.
3. Hay un límite de 10 intentos cada 10 minutos por IP.

Para dar acceso a alguien: agrega su correo a `ADMIN_CORREOS` en Netlify (separados por coma o punto y coma) y vuelve a publicar.

## Pestañas del panel

| Pestaña | Para qué |
| --- | --- |
| **Números** | Cuentas, cocinas, menús, pedidos, clientes, lo vendido, cocinas activas, altas por semana, quién usa su asistente, límites del plan gratis |
| **Buscar y borrar** | Encontrar una cuenta o cocina, ver sus datos y borrarla |
| **Uso** | IA, correos y asistentes por día y por hora; espacio ocupado y fotos en R2 |
| **Salud** | Servicios, versiones y avisos de seguridad, vencimientos, llaves de asistentes, variables, interruptor de IA |
| **Bitácora** | Todo lo que se hizo desde el panel |

## Tareas frecuentes

### Borrar una cuenta (cuando la piden por correo)

1. **Buscar y borrar** → escribe su correo, WhatsApp, apodo o el nombre de su enlace (mínimo 3 letras).
2. Abre la cuenta: ves sus cocinas, pedidos, clientes y lo vendido.
3. **Borrar cuenta**, escribe su nombre para confirmar y anota el motivo («lo pidió por correo el 20 dic»).
4. Se borran sus cocinas con pedidos y fotos, enlaces, sesiones, códigos y contactos apartados. Puede volver a registrarse.
5. Contéstale que ya quedó. Si después pregunta, en **Bitácora** busca su correo: se guarda solo una **huella**, así compruebas el borrado sin haber guardado su dato.

Borrar solo **una cocina** es igual, desde la tarjeta de la cocina.

### Cambiar los límites del plan gratis

**Números → Límites de la cuenta gratis:** cocinas por cuenta (hoy 2) y productos por cocina (hoy 10). Aplica al momento, sin publicar. Quien ya tenía más lo conserva: puede editar y quitar, pero no agregar. El tope duro para todos es 30 productos.

### Darle más a una cuenta (excepción)

En la cuenta → **Excepción**: más cocinas o productos, una nota («pagó diciembre») y, si quieres, **hasta** qué fecha. Al vencer vuelve sola a lo normal. Es la base de los planes de pago.

### Apagar la IA

**Salud → Servicios → Apagar IA**, con un motivo. Sirve si se dispara el gasto o Gemini falla. La app sigue funcionando: arma un menú básico y la cocinera lo completa a mano (no se le avisa). Se prende igual.

### Desconectar un asistente

**Salud → Llaves de asistentes:** cada fila es una llave, con cuántas llamadas hizo, de qué tipo y cuándo. **Desconectar** la invalida al momento. Si una cocina tiene más de una llave del mismo asistente, la que dice «sin uso» es la que sobra.

### Pasar fotos a R2

**Uso → Espacio → Medir ahora.** Si dice que hay fotos guardadas con los datos, **Pasar fotos a R2** las copia (en carpetas por cocina) y las borra del almacén. Los menús no cambian.

### Cambiar el correo de quien perdió el suyo

1. **Llámale** al WhatsApp registrado y pregunta algo que solo ella sepa (últimos pedidos, precios, costos). Quien entre controla su menú y su CLABE.
2. En una terminal con el repo: `CLAVE_ADMIN=… node scripts/cambiar-correo.mjs <whatsapp o correo actual> <correo nuevo> https://abretucocina.com`
3. Al correo anterior le llega un aviso; el nuevo sirve en 24 horas, salvo que alguien toque «No fui yo».

### Anotar algo que vence

**Salud → Vencimientos:** tokens, cuentas gratis, dominio. Pon nombre, fecha y nota. Se pone en amarillo 30 días antes y en rojo al vencer, y la pestaña Salud muestra un número.

### Revisar versiones y seguridad

**Salud → Versiones** se revisa sola una vez al día al abrir la pestaña (o con **Revisar ahora**): versión de Node y su fin de soporte, cada librería contra la última en npm y avisos de seguridad de osv.dev. Para actualizar: Dependabot abre cada lunes una propuesta en GitHub; las pruebas corren solas; se fusiona y se publica (ver Operación).

## Cómo leer la pestaña Uso

- **IA:** llamadas a Gemini (bien, tras reintento, fallidas) y menús armados sin IA (lo pidió a mano, estaba apagada, no hay llave), más las frenadas por límite. Si el porcentaje de fallas sube, revisa Salud y considera apagar la IA.
- **Correos:** barras de hoy (de 100) y del mes (de 3,000), la capa gratis de Resend. **Al llegar a 100 en un día nadie puede entrar con su código** hasta el día siguiente.
- **Asistentes:** llamadas por día y por hora. Quién usa el suyo está en Números.
- **Espacio:** se mide solo cuando lo pides (lee todo).
- Solo se cuentan cantidades: nunca quién ni qué escribió. Hora de Quintana Roo.

## Lo que el panel todavía no hace

- Exportar el CSV de cuentas sigue en `/api/prospectos?clave=CLAVE_ADMIN` (la clave viaja en la dirección: conviene pasarlo al panel y quitar `CLAVE_ADMIN`).
- El cambio de correo por soporte es un script, no un botón.
- Planes de pago con cobro: hoy la excepción se pone a mano.
