# 3. Seguridad: auditorías, resultados y riesgos

**Regla del proyecto:** cada cambio se audita **actuando como una persona que quiere entrar al sistema**.
Este documento junta lo que se probó, lo que se encontró y se corrigió, y lo que sigue abierto.

## 3.1 Punto de partida: dónde está la frontera de confianza

Hoy el "backend" corre dentro del teléfono (ver [02-arquitectura.md](02-arquitectura.md)).
Eso define dos niveles de auditoría:

1. **La API, como si fuera el servidor.** Se ataca cada función de `api` con tokens de distintos usuarios
   (cliente, prestador, otro prestador, revisor, sin sesión), ids maliciosos y datos inválidos.
   Es lo que vería un servidor real frente a una app modificada. **Estos controles pasan tal cual a producción.**
2. **El dispositivo.** Quien controla el teléfono puede editar AsyncStorage y saltearse todo
   (por ejemplo, marcarse como verificado). **Esto no se puede resolver en el cliente:** se resuelve con el servidor real.
   Por eso es el riesgo n.º 1 de la sección 3.5.

## 3.2 Batería de ataques automatizada

- **Archivo:** [tests/security/attack.ts](../tests/security/attack.ts).
- **Cómo correrla:** `sh tests/security/run.sh`.
- **Qué hace:**
  - Empaqueta el backend **real** con esbuild. Solo reemplaza AsyncStorage, `react-native` y `expo-crypto`
    por equivalentes de Node.
  - Controla el reloj para probar los plazos (15 minutos, vencimiento de sesión, etc.).
  - Ataca la API como lo haría un cliente modificado.
- **Cuándo correrla:** después de cada cambio en `src/lib/backend`. Si un caso falla, el cambio abrió una puerta.

### Resultado del 11/12/2026: 148 casos, 0 ataques exitosos

| Área | Casos | Qué se intentó (resumen) |
| --- | --- | --- |
| Código de cierre | 28 |  Que el cliente se cierre el trabajo con su propio código; que otro prestador use el código correcto; código antes de los 15 min (no gasta intentos); vacío, letras, 5 dígitos, un objeto; adivinar (5 errores bloquean, 10 cortan para siempre, ni el correcto entra); buscar el código en todo lo que ve el prestador (pedido, feed, chat, avisos, usuario); leer el detalle ajeno donde está el código; cierre automático a las 3 h 59 min (no) y a las 4 h (sí); que el cierre automático no sume al perfil |
| Terminar el trabajo | 23 | Que lo termine el cliente u otro prestador; terminarlo sin llegar, a los 14 min, dos veces o con ids maliciosos (`__proto__`, `constructor`, vacío, 5000 caracteres); seguir mandando GPS después; que se liberen la agenda y el recorrido |
| Agenda y ofertas | 21 | Ofertar encimado; "modificar" una oferta para encimarla; reprogramar para pisar otro trabajo; aceptar una oferta caducada; horarios y precios inválidos (NaN, texto, pasado, 8 días, Infinity, negativo, 10¹²); ofertar en el propio pedido; aceptar como prestador; aceptar con un precio viejo |
| Acceso a datos ajenos | 16 | Leer pedidos, chats y GPS ajenos; escribir en un chat ajeno; ver la dirección exacta sin ser elegido; denunciar en un pedido ajeno; que un usuario común llame funciones de revisor; tokens vacíos, inventados o ausentes; que un revisor se suspenda a sí mismo |
| Prestador que no llega | 19 | Cancelar apenas sale y a los 44 min (no); aviso al cliente solo desde los 45 min y una sola vez; que cancele otro cliente o el propio prestador; que el cancelado siga tocando "Llegué", mandando GPS, cerrando con el código viejo o re-aceptando su oferta; que el cliente re-acepte la oferta liberada; cancelar a quien llegó tarde con GPS (no); **apagar el GPS y tocar "Llegué" para que no lo cancelen** (a los 45 min se puede cancelar igual) |
| Suspensión | 7 | Que un suspendido termine un trabajo, oferte o vuelva a modo trabajo; días fuera de lista; suspender sin motivo; que sus trabajos se liberen |
| Fugas de datos | 6 | Buscar email, teléfono, hash o sal en ofertas, pedidos, feed, chat y usuario actual |
| Pedidos | 6 | Categoría inventada; coordenadas imposibles; cancelar con un prestador asignado; liberar sin motivo; iniciar el viaje de otro; que un cliente vea pedidos de prestadores |
| Privilegios | 5 | Mandar `role`, `isProvider` y `approvedTrades` en "editar perfil"; pasar a modo trabajo sin aprobación; agregarse un oficio no aprobado |
| Chat | 5 | 10 000 caracteres; 40 mensajes seguidos; escribir en un trabajo terminado; marcar como leídas notificaciones de otro |
| Denuncias | 4 | Descripción corta; motivo inventado; denuncia repetida |
| Fuerza bruta | 3 | Login tras 5 fallos; código de verificación tras 5 intentos; usar la app sin verificar |
| Sesión | 3 | Reusar el token tras cerrar sesión; token mal formado; token vencido (8 días) |
| Llegada | 1 | "Llegué" estando a 5 km según el propio GPS |
| Baja | 1 | Borrar la cuenta con un trabajo en curso |

### Pruebas de punta a punta en el navegador

Además de la batería, cada función nueva se probó en la app real, con cuentas reales registradas.
Para armar escenarios, los datos se tocaron desde otra pestaña del mismo origen.

- **11/12/2026, ofertas que caducan y agenda:** la aceptación hace caducar 2 ofertas y deja la de 6 h; el cliente ve
  "Caducó" y no tiene botón para aceptar; al prestador se le rechaza la oferta de 45 min y se le acepta la de 3 h.
- **11/12/2026, código de cierre:** el cliente ve su código; antes de los 15 min el prestador no tiene campo para
  ingresarlo; con un código equivocado ve "Código incorrecto"; con el correcto el trabajo queda cerrado
  (`completionMethod: 'code'`) y el código se borra.
- **11/12/2026, terminar el trabajo:** el cliente ya no tiene el botón; a los 5 min de llegar el botón del prestador
  está deshabilitado y a los 16 min se habilita; al terminar, el pedido queda terminado, el GPS se borra,
  el cliente recibe el aviso y puede denunciar.
- **10/12/2026, verificación, denuncias, suspensión, Ley 25.326:** 8 recorridos completos
  (registro con códigos, teléfono duplicado, denuncia grave, suspensión con trabajo asignado, renovación de
  antecedentes, borrado de cuenta y retención a los 31 días).

## 3.3 Hallazgos corregidos

| Fecha | Hallazgo | Cómo se corrigió |
| --- | --- | --- |
| 11/12/2026 | **Prestador que inicia el viaje y nunca llega:** el pedido quedaba en curso para siempre, ocupando uno de los 3 pedidos activos del cliente | A los 45 min del horario sin llegada, el cliente puede cancelar con él y el pedido vuelve a recibir ofertas |
| 11/12/2026 | **Retener al cliente con un "Llegué" falso:** apagando el GPS y tocando "Llegué", el prestador evitaba la cancelación hasta el cierre automático de las 4 h | Una llegada a mano sin GPS no impide cancelar a los 45 min del horario; la llegada con GPS sí |
| 11/12/2026 | **Adivinar el código de cierre:** con 4 números hay 10 000 combinaciones; sin límite, un prestador podía cerrar el trabajo sin el cliente | 5 errores bloquean 15 min y avisan al cliente; con 10 en total no se acepta más. El código se compara en tiempo constante y no se prueba antes de los 15 min |
| 11/12/2026 | El código podía viajar al prestador si se guardaba dentro del pedido (el chat devuelve el pedido completo a las dos partes) | Tabla aparte (`completionCodes`), que solo lee `getRequestDetail`, y esa función exige ser el cliente. Probado buscando el código en todas las respuestas del prestador |
| 11/12/2026 | Generar el código de pedidos viejos al abrir la pantalla escribía en la base mientras React dibujaba (error en consola) | Se genera al abrir la app (`backfillCompletionCodes`), nunca durante una lectura |
| 11/12/2026 | **Llegada falsa:** un prestador que su propio GPS ubicaba a 5 km podía tocar "Llegué", esperar 15 min y cerrar el trabajo sin haber ido | "Llegué" se rechaza si hay GPS de los últimos 2 min a más de 500 m. Sin GPS reciente se acepta, pero el cliente ve que llegó "sin ubicación GPS que lo confirme" y se guarda `arrivalMethod: 'manual'` |
| 11/12/2026 | El cliente podía cerrar un trabajo en nombre del prestador | Se quitó la función del cliente (`completeRequest`) de la API: menos superficie de ataque. Ahora solo existe `completeJob`, para el prestador elegido |
| 11/12/2026 | Una oferta caducada se podía intentar aceptar con un mensaje confuso | Aceptarla se rechaza con "Esta oferta caducó…". Además se vuelve a comprobar la agenda al aceptar, por si cambió algo entre que se ofertó y se aceptó |
| 11/12/2026 | El cliente ficticio de la demo escribía en un chat ya cerrado | Se quitó ese mensaje |
| 10/12/2026 | Desde el celular (`http://IP:8081`) el login fallaba con "Algo salió mal", porque el navegador no da WebCrypto en direcciones inseguras | SHA-256 y UUID propios cuando falta WebCrypto. Verificado contra Node en 307 casos; los bytes aleatorios siguen siendo criptográficos |
| 10/12/2026 | **Bombardeo de SMS:** creando muchas cuentas con el número de otra persona se le podían mandar muchos SMS | Tope de 5 códigos por hora por número o email, sumando todas las cuentas |
| 10/12/2026 | Rechazar un teléfono repetido reiniciaba la espera entre códigos | Los registros de envío se invalidan sin borrarse |
| 10/12/2026 | Al intentar usar el teléfono de otro, el bloqueo funcionaba pero el usuario no veía el motivo | Se muestra el error |
| 10/12/2026 | Los prestadores ficticios ignoraban la suspensión | `providerTrades` revisa la suspensión también para ellos |
| 10/12/2026 | Las notificaciones sin pedido asociado (suspensión, vencimiento) no se mostraban | Se corrigió la condición de "misma pantalla" |

## 3.4 Controles vigentes (resumen)

- **Contraseñas:** hash SHA-256 con sal y 1000 iteraciones.
  - En producción tiene que ser bcrypt o argon2 en el servidor.
- **Login:**
  - mensaje genérico ("Email o contraseña incorrectos");
  - tiempo de respuesta parejo aunque el email no exista;
  - bloqueo de 60 s tras 5 fallos.
- **Sesión:**
  - token aleatorio de 256 bits, guardado en el llavero del sistema;
  - en la base solo está su hash;
  - dura 7 días; al cerrar sesión se borra.
- **Identidad:** sale siempre del token. Los recursos ajenos devuelven "no encontrado". Ids UUID.
  `getById` ignora claves heredadas (`__proto__`, `constructor`).
- **Privacidad entre partes:**
  - antes de elegirlo, el prestador ve la zona aproximada (~1 km) y el nombre de pila;
  - el cliente ve la distancia, no la ubicación;
  - el email y el teléfono nunca salen en ninguna respuesta (probado en 3.2).
- **GPS:**
  - solo publica el prestador elegido, con el viaje iniciado;
  - se descartan saltos imposibles y puntos lejanos;
  - se borra al terminar.
- **Código de cierre:** 4 números aleatorios criptográficos, visibles solo para el cliente, en una tabla aparte.
  Se comparan en tiempo constante. 5 errores bloquean 15 min y 10 no se aceptan más.
- **Verificación:** email y teléfono por código (ver la tabla en [01-producto.md](01-producto.md)).
  Un teléfono confirmado, una cuenta.
- **Moderación:**
  - las funciones de revisor exigen una cuenta del equipo, que no se puede crear desde la app;
  - todo queda en un historial que no se edita;
  - los revisores no pueden operar como clientes ni moderarse a sí mismos.
- **Límites:**

  | Límite | Valor |
  | --- | --- |
  | Pedidos activos | 3 por cliente |
  | Mensajes de chat | 20 por minuto |
  | Cambios de una oferta | 1 cada 30 s |
  | Denuncias | 5 por día |
  | Envíos de códigos | ver la tabla de 1.1 |
- **Funciones de desarrollo** ("Entrar como revisor", "Ver el código enviado", "ubicación de prueba"):
  - la pantalla las oculta y el backend las rechaza cuando `__DEV__` es falso;
  - en un build de producción `__DEV__` es falso.
- **Android:** `allowBackup: false`, para que la base local no se copie en los backups.

## 3.5 Riesgos abiertos (en orden de importancia)

1. **El backend corre en el teléfono.** Con acceso al dispositivo (root, depurador) se puede editar la base local:
   marcarse como verificado, aprobado o con el trabajo terminado.
   - **Solución:** servidor real con las reglas de este documento, por ejemplo con políticas RLS.
   - **Hasta entonces, la app no se puede publicar.**
2. **GPS falso.** Una app de "ubicación falsa" puede simular el viaje y la llegada.
   El servidor frena saltos imposibles, pero no un recorrido inventado de a poco.
   - **Mitigaciones actuales:** el cliente ve la llegada "a mano"; puede denunciar; el prestador no puede terminar
     antes de 15 minutos.
   - **Futuro:** detección de anomalías en el servidor, y la confirmación del cliente como señal para la reputación.
3. **Llegada con GPS falso para no ser cancelado.** Ya se resolvió el prestador que nunca llega (el cliente cancela
   a los 45 min) y el "Llegué" a mano (no impide cancelar). Queda quien simula con GPS falso que llegó: el cliente
   no puede cancelar y el pedido sigue hasta el cierre automático de las 4 h, sin sumar al perfil.
   - **Mitigación actual:** el cliente puede denunciar (motivo "No vino o abandonó el trabajo").
   - **Futuro:** botón "No está acá" para el cliente que mande el caso a revisión.
4. **Inflar la reputación.** Solo suman los trabajos cerrados con el código del cliente, así que hace falta una
   cuenta de cliente cómplice: 2 teléfonos verificados y 15 minutos por trabajo.
   - **Futuro:** contar solo los trabajos con llegada por GPS y clientes distintos.
   - Con el pago con tarjeta, cada trabajo falso costaría la comisión.
5. **Volver a registrarse tras una baja.** Un prestador dado de baja puede borrar su cuenta y registrarse con otro
   teléfono.
   - **Futuro:** bloquear por número de DNI cuando exista la verificación facial con lectura del DNI.
     Consultar con el abogado si se puede guardar una lista de bloqueados.
6. **Bloqueo de login como molestia.** Equivocándose 5 veces a propósito con el email de otra persona se la bloquea
   60 s.
   - **En el servidor:** limitar también por IP y dispositivo.
7. **Saber si un email está registrado.** El registro responde "Ya existe una cuenta con ese email".
   - **En el servidor:** limitar por IP, o responder siempre "te mandamos un email".
8. **Datos sensibles en el dispositivo.** En la demo, las fotos del DNI y los documentos quedan en AsyncStorage sin
   cifrar (con backup deshabilitado).
   - **En producción:** en el servidor, con almacenamiento cifrado y acceso registrado.
9. **Condiciones de carrera.** Dos clientes aceptando a la vez ofertas encimadas del mismo prestador.
   En el teléfono no puede pasar (un solo hilo).
   - **En el servidor:** aceptar dentro de una transacción.
10. **Dependencias.** `npm audit` informa 3 avisos de severidad moderada en `minimatch`, que llega por
    `@expo/fingerprint`. Es una herramienta de build: no va dentro de la app.
    - La "solución" que propone npm baja Expo a SDK 52, así que no se aplicó. Revisar en la próxima actualización de Expo.
