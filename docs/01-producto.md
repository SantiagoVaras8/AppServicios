# 1. Producto: qué hace la app y con qué reglas

Oficios y Servicios conecta a personas que necesitan un oficio con prestadores verificados que están cerca.

**Oficios:**
- Cerrajería (vivienda y automotor)
- Electricidad
- Gas
- Plomería
- Grúa
- Cloacas

**Pago:** en efectivo, al terminar el trabajo.

Este documento describe el comportamiento de la app tal como está hoy, con cada regla y su motivo.
La parte técnica está en [02-arquitectura.md](02-arquitectura.md), la seguridad en [03-seguridad.md](03-seguridad.md)
y lo legal en [04-legal-y-datos.md](04-legal-y-datos.md).

---

## 1.1 Registro y verificación de la cuenta

Todos entran como **clientes**. Nadie elige un rol al registrarse.

**Registro en 3 pasos** ([src/app/(auth)/register.tsx](../src/app/(auth)/register.tsx)):

1. **Datos:** nombre, email, teléfono y contraseña (mínimo 8 caracteres).
   Hay que marcar *"Leí y acepto los Términos y la Política de privacidad"*, con enlaces a los textos completos.
2. **DNI:** fotos del frente y del dorso.
   - Antes de sacarlas hay que dar el **consentimiento expreso** para tratar el DNI y una futura verificación facial.
     La verificación facial es un dato biométrico, es decir, un dato sensible.
   - El servidor rechaza fotos que no son JPEG, que pesan demasiado poco o demasiado, y la misma foto para frente y dorso.
3. **Ubicación:** es obligatoria. Sirve para avisar a los prestadores cercanos.

**Después del registro**, la app no deja entrar hasta confirmar dos códigos de 6 números
([src/app/(verify)/index.tsx](../src/app/(verify)/index.tsx)):

1. el código que llega por **email**;
2. el código que llega por **SMS**.

| Regla de los códigos | Valor |
| --- | --- |
| Vencimiento | 10 minutos |
| Intentos por código | 5; después hay que pedir otro |
| Espera para reenviar | 60 segundos |
| Envíos por hora, por cuenta y canal | 5 |
| Envíos por hora a un mismo email o teléfono, sumando todas las cuentas | 5 (evita usar la app para bombardear con SMS a un tercero) |
| Cómo se guarda | Solo el hash del código, nunca el código en claro |

- **Dato mal escrito:** se puede corregir antes de confirmarlo.
- **Teléfono ya usado:** un teléfono confirmado en una cuenta no puede confirmarse en otra.
- **En la demo**, el email y el SMS no salen de verdad. En modo desarrollo aparece **"Ver el código enviado"**;
  en la app publicada ese botón no existe y el servidor rechaza la función.

**Nuevo consentimiento:** si cambia la versión de los textos legales (`LEGAL_VERSION`), todos los usuarios tienen que
aceptar de nuevo antes de seguir. Las cuentas creadas antes de pedir el consentimiento también pasan por ese paso.

## 1.2 Navegación

Pestañas: **Inicio**, **Servicios**, **Actividad** y **Cuenta**.
En modo trabajo, la pestaña Servicios no aparece.

En **Cuenta** se encuentran:
- **Datos personales:** el nombre se edita; el email y el teléfono se muestran verificados.
- **Ofrecer servicios:** desde acá se pide trabajar y se entra al modo trabajo.
- **Legal:** los textos legales y la opción de borrar la cuenta.
- **Cerrar sesión.**

Cada inicio de sesión arranca en **modo cliente**. Reiniciar la app conserva el modo, para que un prestador que está
trabajando no quede afuera.

## 1.3 Pedir un servicio (cliente)

1. **Pedido:** el cliente elige el oficio, describe el problema (10 a 500 caracteres) y opcionalmente agrega una
   referencia (piso, timbre). Puede tener **hasta 3 pedidos activos**.
2. **Aviso a prestadores:** se avisa a los prestadores de ese oficio que están en modo trabajo y no tienen la agenda ocupada.
3. **Ofertas:** van llegando en vivo, cada una con:
   - precio en efectivo;
   - horario de llegada, que es un **compromiso**;
   - comentario;
   - distancia;
   - cantidad de trabajos hechos en la app.
   
   Se pueden ordenar por "Llega antes", "Más barata" o "Recientes".
4. **Aceptar:** el cliente acepta una. El resto de las ofertas de ese pedido se descartan y se abre el chat.
5. **Seguimiento:** cuando el prestador toca **Iniciar viaje**, el cliente lo ve acercarse en el mapa en tiempo real.
   Antes de eso no ve ninguna ubicación del prestador.
6. **Al llegar** se avisa al cliente.
7. **Código de cierre:** al aceptar, al cliente le aparece en el pedido un **código de 4 números**.
   Se lo da al prestador **recién cuando el trabajo está terminado**, y el prestador lo ingresa en su celular para
   cerrarlo (ver 1.7). El cliente ve *"Trabajo terminado con …"* y, si algo salió mal, puede denunciar.

**Ofertas caducadas:** si al prestador le aceptaron otro trabajo que se superpone con el horario que ofreció, su oferta
aparece apagada con la etiqueta **"Caducó"** y el texto *"… tomó otro trabajo y ya no llega a este horario"*.
No se puede aceptar.

## 1.4 Trabajar (prestador)

### Solicitud para trabajar

Para trabajar hay que enviar una solicitud, que revisa una persona del equipo (ver 1.8)
([src/app/(app)/account/apply.tsx](../src/app/(app)/account/apply.tsx)).
Antes de empezar, la app avisa que la revisión **tarda hasta 72 horas hábiles** y que los pedidos pueden llegar a
cualquier hora mientras se está en modo trabajo.

La solicitud tiene 6 pasos:

| Paso | Qué se pide |
| --- | --- |
| 1. Tu oficio | Oficios, años de experiencia y descripción (30 a 600 caracteres) |
| 2. Lugar de trabajo | Nombre comercial (opcional), dirección, ciudad y **CUIT** (con dígito verificador). Además: **matrícula** para gas y electricidad, y **patente** para grúa. El teléfono es el ya verificado de la cuenta y no se puede editar acá |
| 3. Fotos del lugar | Local o taller (2 a 4), herramientas (2 a 4) y una selfie opcional con el DNI en el lugar |
| 4. Capacitación | Matrícula o certificados (1 a 3), **certificado de antecedentes penales** de menos de 90 días (1 a 2), y la grúa con sus papeles (2 a 3) si corresponde |
| 5. Trabajos realizados | Hasta 4 fotos (opcional) |
| 6. Revisar y enviar | Aceptar el aviso de 24 h, una declaración jurada y el **consentimiento** para tratar los documentos |

**Resultados posibles:**
- **Aprobada.**
- **Pide cambios:** el trabajador corrige y reenvía.
- **Rechazada.**

El trabajador recibe el resultado por email, SMS (al teléfono verificado) y aviso en la app.

### Modo trabajo

Se entra desde **Cuenta > Ofrecer servicios > Empezar a trabajar**, solo con oficios aprobados.
Si el trabajador se agrega un oficio que no le aprobaron, el servidor lo rechaza.

**Ofertar:** el prestador elige precio, horario de llegada ("En 30 min", "En 1 h"… o una hora escrita) y un comentario.
- Antes de que lo elijan solo ve la zona aproximada (~1 km) y el nombre de pila del cliente.
- Al elegirlo ve la dirección exacta y la referencia.
- Puede modificar su oferta cada 30 segundos como mínimo, para que el cliente no reciba un aviso tras otro.

### Agenda: ofertas que caducan y pausa de pedidos

Archivo: [src/lib/backend/schedule.ts](../src/lib/backend/schedule.ts).

Cada trabajo aceptado ocupa una franja de la agenda: desde que sale hasta **40 minutos después del horario de llegada**.

- **Al aceptarle una oferta,** caducan sus otras ofertas pendientes que ya no le dan los tiempos.
  Una oferta sigue en pie solo si alcanza a terminar el trabajo aceptado (40 min) y viajar hasta el otro cliente,
  o a hacer el otro trabajo antes y llegar a horario al aceptado.
  - Ejemplo: le aceptan la de 40 min; caducan la de 30 min y la de 1 h; una para dentro de 5 h sigue.
- **No puede ofertar un horario que choque** con un trabajo aceptado. La app le sugiere el primer horario libre:
  *"Elegí una llegada desde las 16:02"*. Lo mismo pasa si intenta reprogramar un trabajo para encimarlo con otro.
- **Pausa de pedidos nuevos:** desde una hora antes de llegar (o desde que tiene que salir, si el viaje es más largo)
  hasta 40 minutos después de llegar, no le llegan pedidos nuevos.
  - Para un trabajo inmediato, la pausa empieza en el momento en que se lo aceptan.
  - Para un trabajo de mañana, hoy sigue trabajando normalmente.
- **Al terminar el trabajo** la agenda se libera en el momento.

## 1.5 Puntualidad

Archivo: [src/lib/backend/trips.ts](../src/lib/backend/trips.ts).

El horario de llegada ofrecido es un compromiso.
Con la distancia se estima el tiempo de viaje: 25 km/h urbano, con un 30 % más por el recorrido de las calles.
De ahí sale la hora límite para salir.

- **Si llega la hora límite y no inició el viaje,** se avisa a los dos:
  - al cliente, que se reprograma la llegada;
  - al prestador, que elija un horario nuevo. Se le recuerda cada 10 minutos.
- **Si el prestador reprograma,** el cliente recibe el horario nuevo y, si no le sirve, puede **cancelar con ese prestador**.
  El pedido vuelve a recibir ofertas.
- **Si pasa el horario y no salió,** el cliente también puede cancelar con él.
- **Si inició el viaje pero no llega:** a los **45 minutos del horario** sin llegada, se avisa una vez a los dos
  (al cliente, que puede cancelar; al prestador, que si ya está ahí toque "Llegué"), y el cliente puede
  **cancelar con él** y volver a recibir ofertas. Antes de los 45 minutos ve "ya está en camino: seguilo en el mapa".
  - Si llegó con GPS (aunque sea tarde), ya no se puede cancelar.
  - Si marcó "Llegué" **a mano, sin GPS que lo confirme**, a los 45 minutos del horario el cliente puede cancelar
    igual ("si no está en tu domicilio"). Si no, bastaría con apagar el GPS y tocar "Llegué" para retener al
    cliente hasta el cierre automático de las 4 horas.
- **Un prestador cancelado** pierde el acceso al chat y a la dirección, y no puede volver a ofertar en ese pedido.

## 1.6 Viaje y llegada

- **Iniciar viaje:** desde ahí la app comparte el GPS del prestador mientras está abierta. El servidor descarta:
  - puntos a más de 150 km del trabajo;
  - saltos imposibles (más de 180 km/h);
  - actualizaciones más seguidas que 1 por segundo.
- **Llegada por GPS:** se marca sola cuando el GPS está a menos de 100 m de la dirección.
- **"Llegué" a mano:** sirve cuando el GPS falla. **No se acepta si su GPS reciente (de los últimos 2 minutos)
  lo ubica a más de 500 m.**
  - Si no hay GPS reciente, se acepta, pero el cliente ve *"avisó que llegó (sin ubicación GPS que lo confirme)"*.
  - Queda registrado cómo llegó: `gps` o `manual`.

## 1.7 Terminar el trabajo: código del cliente

Lo cierra **el prestador**, con un **código de 4 números que le da el cliente**.
Archivo: [src/lib/backend/completion.ts](../src/lib/backend/completion.ts).

- **Por qué así:**
  - mientras trabaja, el prestador no mira el celular: cuando termina, pide el código y lo ingresa;
  - el código es la confirmación del cliente de que el trabajo se hizo;
  - **a futuro**, con el pago con tarjeta, ingresar el código va a ser lo que **libere el pago**.
- **El código:**
  - se genera al aceptar la oferta, con números aleatorios criptográficos;
  - lo ve **solo el cliente**, en la pantalla del pedido;
  - se guarda en una tabla aparte, para que ninguna respuesta que ve el prestador (pedido, chat, feed) lo pueda
    llevar por error;
  - si el cliente cambia de prestador, el código anterior deja de valer y se genera otro.
- **Cuándo:** recién a partir de los **15 minutos de haber llegado**. Antes, el campo del código no aparece y el
  servidor ni siquiera lo prueba, así que no se gastan intentos.
- **Contra adivinarlo** (hay 10 000 combinaciones):
  - **5 errores bloquean 15 minutos**, y se avisa al cliente: *"Ingresaron mal tu código varias veces"*;
  - **con 10 errores en total** ya no se acepta, y queda el cierre automático.
  - Así, la chance de acertarlo probando es del 0,1 %.
- **Al cerrarlo con el código:**
  - el pedido queda terminado;
  - se borran el recorrido GPS y el código;
  - se cierra el chat (queda para leer);
  - se libera la agenda;
  - cuenta como trabajo hecho en el perfil del prestador.
- **Recordatorio:** si pasó una hora desde que llegó y no lo cerró, se le recuerda que pida el código.
- **Cierre automático a las 4 horas de la llegada** sin el código:
  - el pedido se cierra solo y se avisa a los dos;
  - **no cuenta** como trabajo hecho en el perfil del prestador;
  - el cliente ve que se cerró sin su código y puede denunciar.
- **Solo el prestador elegido** puede cerrarlo; para cualquier otro, el pedido "no existe".
  El cliente tampoco puede cerrarlo.
- **En la demo:**
  - **con un prestador ficticio:** a los 16 minutos de llegar te pide el código por chat; escribiselo y lo ingresa;
  - **si vos sos el prestador:** el cliente ficticio te manda el código por chat a los 16 minutos de tu llegada.

## 1.8 Revisión, denuncias, suspensión y baja

Hay un **panel interno** de revisión ([src/app/(review)/](../src/app/(review)/)).
En la demo se entra con **"Entrar como revisor (solo demo)"**, que solo existe en desarrollo.

- **Solicitudes:** el revisor ve los datos, las fotos y los consentimientos, y aprueba, pide cambios o rechaza,
  siempre con una nota.
  - Cada apertura de los documentos queda registrada.
  - Al llegar una solicitud se avisa al equipo por email, sin adjuntar documentos.
- **Denuncias:** el cliente denuncia desde el pedido, al prestador asignado o al último que tuvo.
  - **Motivos:** agresión o amenazas, robo, acoso (estos tres son **graves**), no vino, cobró de más, trabajo mal
    hecho y otro.
  - Las graves aparecen primero y se avisa al equipo por email, sin datos personales.
  - Si es grave, la app muestra el botón para llamar al **911**.
  - Límites: 20 a 1000 caracteres de descripción, una denuncia abierta por pedido y 5 por día.
  - El prestador no sabe quién lo denunció.
- **Suspensión temporal** (3, 7, 15, 30 o 90 días) o **baja definitiva:** cualquier revisor puede aplicarlas,
  siempre con motivo. Al suspender:
  - sus trabajos asignados vuelven a recibir ofertas y se avisa a cada cliente;
  - sus ofertas pendientes se retiran;
  - le llega un email con el motivo y a quién escribir para pedir que se revise la decisión.
    El SMS y el aviso en la app no incluyen el motivo.
  
  La baja definitiva no se revierte desde la app. La persona puede seguir usando la app como cliente.
- **Antecedentes penales:** vencen a los 12 meses.
  - 30 días antes se avisa y se puede renovar con la solicitud precargada.
  - Si vencen, deja de recibir pedidos.
- **Historial:** todo queda en un historial de moderación que no se edita.

## 1.9 Borrar la cuenta

Se borra desde **Cuenta > Legal > Borrar mi cuenta**, con la contraseña.
No se puede borrar con un trabajo en curso.

- **En el momento:**
  - el perfil se anonimiza ("Cuenta eliminada");
  - se cierran las sesiones;
  - se cancelan sus pedidos abiertos y se retiran sus ofertas.
- **A los 30 días** se borran el DNI y los documentos, salvo que haya una denuncia abierta.
  El detalle está en [04-legal-y-datos.md](04-legal-y-datos.md).

## 1.10 Historial de decisiones

| Fecha | Decisión | Quién |
| --- | --- | --- |
| 04/12/2026 | Oficios, pago en efectivo, ofertas con precio y horario, chat y mapa tipo Uber, ubicación obligatoria | Usuario |
| 10/12/2026 | DNI frente y dorso obligatorio; todos entran como clientes; pestañas Inicio, Servicios, Actividad y Cuenta | Usuario |
| 10/12/2026 | Solicitud revisada por una persona; aviso de 24 h informativo; panel de revisión con aviso por email; documentos: antecedentes, matrícula (gas y electricidad) y CUIT | Usuario |
| 10/12/2026 | Revisión de hasta 72 horas hábiles; verificación de email y teléfono por código | Usuario |
| 10/12/2026 | Cualquier revisor suspende o da de baja; denuncias con botón y decisión humana; guarda estándar (30 días tras la baja, 90 días para rechazadas, antecedentes cada 12 meses); datos del responsable a completar | Usuario |
| 10/12/2026 | Un teléfono confirmado, una cuenta; el teléfono de trabajo es el verificado; nuevo consentimiento al cambiar los textos | Claude (propuesto) |
| 11/12/2026 | Al aceptar una oferta caducan solo las que se superponen; agenda por franjas; 40 min fijos después de llegar | Usuario |
| 11/12/2026 | Termina el trabajo el prestador, a partir de los 15 min de llegar | Usuario |
| 11/12/2026 | Cierre automático a las 4 h de la llegada; código de 4 números que genera el cliente y el prestador ingresa (a futuro, libera el pago con tarjeta) | Usuario |
| 11/12/2026 | Límites del código (5 errores = 15 min de bloqueo; 10 = no se acepta más); el cierre automático no suma al perfil | Claude (auditoría) |
| 11/12/2026 | El cliente puede cancelar con un prestador que inició el viaje y a los 45 min del horario no llegó (o llegó "a mano" sin GPS) | Usuario (aprobó la propuesta) |
| 11/12/2026 | Pago con tarjeta a futuro: débito al cliente al aceptar la oferta; queda pendiente para el prestador hasta que ingresa el código; se le indica que lo pida al terminar | Usuario |
| 11/12/2026 | "Llegué" a mano rechazado si el GPS reciente está a más de 500 m; sin GPS se acepta pero se le avisa al cliente; recordatorio de terminar a la hora de llegar | Claude (auditoría) |
