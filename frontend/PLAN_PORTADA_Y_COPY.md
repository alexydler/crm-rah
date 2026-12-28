# Plan de implementación · Portada y copy inmobiliario

**Estado:** listo para iniciar como DEMO local con datos ficticios.  
**Objetivo:** recuperar el flujo de Canva y del Gem para que la asesora pegue una ficha, revise los datos una vez y obtenga una **portada PNG** y un **copy editable para Instagram**. Las demás fotografías del carrusel se reutilizan sin modificaciones.

## 0. Punto de partida comprobado (28-12-2026)

- `/publicaciones`, el panel de borradores (`components/borradores-contenido.tsx`) y el exportador PNG (`components/ficha-exportacion/png.ts`, 1080 × 1350) **no están en ningún commit**. Están como cambios sin guardar en el worktree de `entrega/rediseno`, dentro de una carpeta temporal del sistema (`/private/var/folders/.../opencode/crm-entrega.*/rediseno`).
- Las ramas `entrega/*` apuntan al mismo commit que `mcp-lectura-borradores` (`e1f6cb6`): el backend de borradores sí está commiteado; esa interfaz no.
- **Riesgo:** una limpieza de la carpeta temporal borraría el trabajo. Guardarlo en un commit antes de empezar.

## 1. Recorrido de la primera versión

Punto de entrada: **Publicaciones → Preparar portada y copy**.

El botón va en la cabecera de `/publicaciones`, junto a «Ir a revisión» y «Ver agenda», y debe verse también con la cartera vacía: hoy esa pantalla solo muestra «Tu cartera está vacía» y pegar una ficha no requiere un inmueble. La vista previa y la agenda actuales no cambian.

1. **Pegar ficha.** La asesora pega el texto que tiene permitido usar. El navegador extrae los campos reconocidos y descarta el resto. También puede partir de una ficha del CRM o completar los datos a mano.
2. **Revisar datos.** Se muestran los valores extraídos, los faltantes y las contradicciones. La asesora corrige lo necesario sin editar el texto pegado.
3. **Elegir foto.** Selecciona una fotografía autorizada del inmueble o carga una imagen para esta sesión. Ve el encuadre y puede ajustarlo antes de descargar.
4. **Preparar material.** La misma ficha revisada alimenta la portada de 1080 × 1080 y el copy. El texto inicial se puede editar y copiar. Descargar la portada no descarga ni modifica las otras fotos.
5. **Guardar si corresponde.** Si el trabajo está asociado a un inmueble del CRM y el rol lo permite, guardar el copy como borrador (`canal: instagram`, `formato: post`, estado `pendiente_aprobacion`). Pueden crearlo propietario, gerente, marketing y asesor (este solo en inmuebles de su cartera); consulta no. Límites: título de 3 a 180 caracteres, copy de hasta 2200 y 30 hashtags. El borrador guarda texto, no el PNG: la portada se descarga aparte. Sin inmueble asociado solo se puede copiar y descargar. Crear o actualizar un inmueble desde una ficha pegada no forma parte del primer corte.

No se requiere Canva, n8n, Gemini ni conexión a Flex para completar este recorrido. La vista indica que aprobar o descargar un borrador no lo publica.

## 2. Qué extraer y cómo revisarlo

Este es el modelo de trabajo de la interfaz, no un cambio de contrato de la API.

| Campo | Regla |
| --- | --- |
| Operación y tipo | Buscar valores explícitos como venta, alquiler, apartamento o local comercial. Si el tipo genérico y el estilo específico difieren, mostrar ambos para confirmar. |
| Urbanización y zona | Priorizar la urbanización declarada. No tomar la dirección exacta, el número de local, la geolocalización ni las instrucciones de llegada para contenido público. |
| Precio y moneda | Mantener el monto tal como se interpreta, sin convertirlo. `Precio Referencial` y símbolos ambiguos requieren confirmar moneda. Si falta la moneda, omitir el precio en una pieza lista para compartir. |
| Números | Leer `1.200,50` y `1,200.50` solo cuando el formato sea inequívoco. Un caso como `1.200` en una superficie o precio se muestra para confirmar. |
| Superficie | Distinguir superficie construida, parcela y superficie sin especificar. No sumar ni intercambiar cifras. Mostrar `m²` solo cuando la unidad se haya reconocido o confirmado. |
| Habitaciones | Diferenciar ausencia de dato de `0` declarado. Omitir si no aplica al tipo de inmueble, por ejemplo un local comercial. |
| Baños | Distinguir total, completos y medios. Con `3` medios y `0` completos, el copy dice «3 medios baños». Si el total no coincide con el desglose, pedir revisión. |
| Estacionamiento | Separar **cantidad** de **características** (`público`, `descubierto`, etc.). Solo mostrar un número si se declara o la asesora lo confirma. |
| Referencia MLS | Reconocerla como referencia de origen, separada de la referencia interna del CRM. Mostrarla en la pieza solo si el uso está autorizado. |
| Estado y fecha | Leer el estado explícito. `Withdrawn` → **Retirado**. Cuando esté retirado o el estado de origen no pueda confirmarse, permitir vista previa marcada para revisión, pero deshabilitar la salida lista para compartir. No inferir disponibilidad de la descripción. |
| Datos internos | Descartar contactos de terceros, observaciones privadas, comisiones, coordenadas, instrucciones de visita y trámites. El contacto del copy viene del perfil comercial autorizado que elija la asesora. |

**Principio:** reconocer formatos de Flex incluso si se pierden saltos de línea, pero dejar en blanco lo dudoso. Los valores sugeridos deben poder revisarse; el sistema no completa por intuición.

## 3. Portada y copy

- **Portada:** tomar `L.png`, aportado por el usuario, como referencia de composición: foto arriba, usuario de Instagram en la unión, urbanización en la franja inferior y atributos legibles. No usar esa portada terminada como imagen de fondo. Mantener marcas de agua y atribuciones de la foto elegida; si el encuadre compromete la atribución, ajustar la composición. Usar logo y usuario comercial solo si la agencia los ha autorizado. Si falta un atributo, redistribuir los indicadores sin dejar cuadros vacíos.
- **Copy:** empezar con una plantilla local editable: ubicación, tipo y operación; precio con moneda si está verificado; atributos relevantes; párrafo basado en la descripción revisada; llamada a la acción; hashtags pertinentes al inmueble y la zona. No inventar distribución, disponibilidad, ventajas, moneda ni condiciones. No reenviar el texto crudo a un proveedor de IA.
- **Reutilización:** tomar como referencia el exportador PNG y el panel de borradores descritos en la sección 0. La portada cuadrada es una pieza distinta de la ficha comercial vertical; conservar ambas.

## 4. Orden de trabajo

| Paso | Tarea | Se da por terminado cuando… |
| --- | --- | --- |
| **0. Fijar base** | Guardar en un commit los cambios sin confirmar de `entrega/rediseno` (ver sección 0) y revisar su base funcional. Acordar el punto de partida con el integrador. Preparar dos fichas sintéticas: una activa y otra retirada, más una foto de ensayo. | Hay un worktree de implementación y una prueba reproducible que no contiene datos ni fotografías privadas. |
| **1. Primer corte: portada** | Montar el formulario manual, el selector/encuadre de foto y el exportador cuadrado. Usar la referencia visual sin convertirla en una plantilla rígida si cambian los datos. | Se descarga un PNG de 1080 × 1080 legible desde teléfono y computadora, con y sin atributos opcionales. |
| **2. Pegar y revisar** | Añadir el extractor local y los estados de revisión. Poner estacionamiento y referencia MLS en el modelo temporal. Borrar el texto pegado al salir o cambiar de agencia; no ponerlo en almacenamiento del navegador, solicitudes ni logs. | La ficha de ejemplo llega al formulario sin volver a tipear los datos y las ambigüedades quedan visibles. |
| **3. Copy y borrador** | Generar el copy determinista desde los campos confirmados. Permitir editar, copiar y, si se eligió un inmueble del CRM, guardar con los permisos y el contrato existentes. | Portada y copy concuerdan; el usuario puede corregir el texto y la creación queda pendiente de aprobación. |
| **4. Validación con la asesora** | Hacer un recorrido en teléfono y escritorio: pegar, corregir, elegir foto, descargar y copiar. Medir cuántos pasos y correcciones exige respecto de Canva + Gem. | La asesora termina sin editar la portada en Canva y sabe claramente qué datos quedaron por confirmar. |
| **5. Flex autorizado, por separado** | Preguntar al administrador del MLS por exportación autorizada o acceso de lectura a Spark/RESO y por las reglas de fotos, atribución, almacenamiento y uso comercial. | Solo si hay autorización y un contrato aprobado, evaluar importación por referencia MLS. No automatizar el portal privado con Playwright ni usar credenciales del usuario. |

## 5. Pruebas de aceptación

- [ ] Ficha activa de apartamento: metraje, habitaciones, baños y puestos coinciden en revisión, PNG y copy; la imagen original queda intacta.
- [ ] Local comercial: se omiten habitaciones, se conservan los medios baños y «estacionamiento público» no se convierte en cantidad.
- [ ] Ficha retirada: aparece **Retirado** y la vista de revisión no ofrece salida lista para compartir.
- [ ] Monto sin moneda, números con coma decimal y superficie ambigua: se pide confirmar o se omite, nunca se convierte ni se inventa.
- [ ] Texto de Flex sin saltos de línea, campos repetidos o faltantes: se reconocen los datos inequívocos y se muestran las contradicciones.
- [ ] Datos privados deliberadamente incluidos en la ficha de prueba: no aparecen en la portada, el copy, los logs ni las solicitudes.
- [ ] Cambio de agencia, cancelación o enlace de foto expirado: se limpian los datos de la vista anterior y no se exporta una foto de otra ficha.
- [ ] Con la cartera vacía se puede pegar una ficha, descargar la portada y copiar el texto; no se ofrece guardar borrador.
- [ ] Un asesor no puede guardar un borrador en un inmueble fuera de su cartera.
- [ ] Un rol sin permiso puede consultar lo autorizado pero no guardar un borrador. El borrador guardado sigue el flujo de revisión existente.
- [ ] Formato cuadrado y foto legibles en escritorio y móvil; atajos de teclado, foco visible y estados escritos.

## 6. Insumos y decisiones pendientes

- **Disponible:** referencia de portada y ejemplo de copiar/pegar con salida del Gem. No hace falta esperar el prompt original para iniciar el exportador.
- **Por conseguir:** instrucciones originales del Gem, un ejemplo activo anonimizado con cantidad explícita de puestos, y los recursos de marca y foto autorizados que se quieran usar. Los ejemplos de prueba del repo deben ser sintéticos.
- **`L.png`:** está en la raíz del repo sin seguimiento. No commitearlo: es referencia visual y puede contener una foto y marca reales.
- **Frontera técnica:** no agregar campos persistentes de estacionamiento, origen MLS o perfil de asesor sin contrato, permisos y pruebas aprobados. Si resulta necesario, coordinar el cambio con backend y BD; hasta entonces son datos temporales editables.
- **Fuera del MVP:** generación de reels, calendario operativo, publicación en Instagram, sincronización con Flex y conexión a Gemini. La integración oficial de Flex depende de las [reglas de FBS](https://flexmls.com/terms-use) y de las autorizaciones del MLS y de la oficina.
