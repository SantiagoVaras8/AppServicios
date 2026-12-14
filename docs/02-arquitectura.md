# 2. Arquitectura técnica

## 2.1 Stack

| Pieza | Elección |
| --- | --- |
| App | Expo SDK 58, React Native 0.88, React 19.3 con React Compiler, TypeScript estricto |
| Navegación | Expo Router con rutas tipadas y `Stack.Protected` para las pantallas privadas |
| Datos | Backend **local** en [src/lib/backend](../src/lib/backend), que guarda en AsyncStorage |
| Secretos | Token de sesión en `expo-secure-store` (Keychain en iOS, Keystore en Android) |
| Mapas y GPS | `react-native-maps` y `expo-location` (solo con permiso "mientras se usa") |
| Fotos | `expo-image-picker` y `expo-image-manipulator` (se reducen y se comprimen como JPEG) |
| Criptografía | `expo-crypto`: SHA-256 y bytes aleatorios. En navegadores sin WebCrypto hay una implementación propia equivalente en [src/lib/crypto.ts](../src/lib/crypto.ts) |

## 2.2 El "backend" local

Todavía no se eligió un servidor real (ver [05-pendientes-produccion.md](05-pendientes-produccion.md)).
Mientras tanto, `src/lib/backend` **se comporta como un servidor**:

- **Las pantallas solo usan `api`** ([src/lib/backend/index.ts](../src/lib/backend/index.ts)).
  Cada función recibe el token de sesión y saca la identidad de ahí, nunca de un id que mande la pantalla.
- **Todo se valida de nuevo** en el backend, aunque la pantalla ya lo haya validado.
- **Los recursos ajenos devuelven "no encontrado"**, para no revelar qué ids existen.
- **Para pasar a un servidor real** se reimplementan las funciones de `api` (por ejemplo, con Supabase y sus
  políticas RLS). Las pantallas no cambian.

**Limitación importante:** hoy la base vive en el teléfono. Quien controle el dispositivo puede editar sus propios
datos. Los controles se vuelven una protección real recién cuando corran en un servidor.

### Módulos

| Archivo | Responsabilidad |
| --- | --- |
| `db.ts` | Estado en memoria, persistencia en AsyncStorage (con escritura diferida y `flush`), suscripción de pantallas, `getById` a prueba de `__proto__` |
| `auth.ts` | Registro, login con bloqueo por intentos, sesiones (se guarda solo el hash del token), consentimiento, modos, guardas `requireAccount`, `requireActor`, `requireMember` y `requireReviewer` |
| `verification.ts` | Códigos de email y SMS, cambio de teléfono, unicidad del teléfono |
| `identity.ts` | Validación y guardado de las fotos del DNI |
| `applications.ts` | Solicitudes para trabajar, revisión y renovación de antecedentes |
| `marketplace.ts` | Pedidos, ofertas, aceptar, **terminar el trabajo** (`completeJobAs`), feed del prestador |
| `completion.ts` | **Código de cierre:** generarlo, comprobarlo con límite de intentos, cerrar el trabajo (con código o automático a las 4 h) |
| `schedule.ts` | **Agenda:** franjas ocupadas, conflictos, ofertas que caducan, pausa de pedidos |
| `trip-plan.ts` | Horario comprometido, hora límite para salir, llegada y desde cuándo se puede terminar |
| `trips.ts` | Iniciar viaje, reprogramar, cancelar con el prestador; tarea periódica de puntualidad y recordatorio de terminar |
| `tracking.ts` | GPS en vivo con sus controles, llegada por GPS o "Llegué" |
| `chat.ts` | Mensajes entre cliente y prestador elegido, con límite de velocidad |
| `notifications.ts` | Avisos dentro de la app (en producción, push) |
| `outbox.ts` | Emails y SMS simulados; los códigos se ocultan en el panel |
| `moderation.ts` | Denuncias, suspensión, baja e historial |
| `privacy.ts` | Borrado de cuenta y tarea de retención (plazos de guarda) |
| `simulator.ts` | **Solo demo:** prestadores y clientes ficticios que ofertan, aceptan, manejan y terminan |
| `events.ts` | Eventos internos (en producción, triggers o funciones del servidor) |

### Guardas de acceso

1. **`requireAccount`:** sesión válida, no vencida (7 días) y cuenta no borrada.
2. **`requireActor`:** además, consentimiento vigente, DNI enviado, y email y teléfono confirmados.
3. **`requireMember`:** además, rol de usuario común (los revisores no operan como clientes).
4. **`requireReviewer`:** las condiciones de `requireActor` más el rol de revisor, en una cuenta del equipo (no se puede crear desde la app).

### Tareas periódicas (en producción, crons del servidor)

| Tarea | Dónde | Frecuencia en la demo |
| --- | --- | --- |
| Puntualidad, recordatorio de terminar y **cierre automático a las 4 h** | `checkPunctuality` en `trips.ts` | Cada 15 s con la app abierta |
| Generar el código para trabajos aceptados antes de que existiera | `backfillCompletionCodes` en `completion.ts` | Al abrir la app |
| Retención (borrado de documentos, vencimiento de antecedentes) | `runRetention` en `privacy.ts` | Al abrir la app |
| Pedir o mandar el código de cierre por chat (partes ficticias) | `simulator.ts` | Cada 20 s (solo demo) |

## 2.3 Pantallas

| Ruta | Qué es |
| --- | --- |
| `(auth)/` | Bienvenida, login, registro |
| `(verify)/` | Consentimiento, DNI y confirmación de email y teléfono (obligatorio antes de entrar) |
| `(app)/(tabs)/` | Inicio, Servicios, Actividad y Cuenta |
| `(app)/request/` | Nuevo pedido y detalle con ofertas, para el cliente |
| `(app)/job/[id]` | Pedido visto por el prestador: ofertar, viaje, llegada y **terminar** |
| `(app)/chat/[id]` | Chat entre las dos partes |
| `(app)/map/[id]` | Seguimiento en vivo |
| `(app)/report/[id]` | Denunciar |
| `(app)/account/` | Datos personales, solicitud para trabajar, prestador, legal, borrar cuenta |
| `(review)/review/` | Panel interno: solicitudes, denuncias, prestadores, bandeja de emails y SMS |
| `legal/[doc]` | Textos legales, legibles sin sesión |

[src/app/_layout.tsx](../src/app/_layout.tsx) decide qué grupo se puede abrir:
- sin sesión, solo `(auth)` y `legal`;
- con sesión sin verificar, solo `(verify)`;
- con sesión verificada, `(app)`;
- con rol de revisor, `(review)`.

Un deep link a una pantalla que no corresponde no abre nada.

## 2.4 Cómo correrla

Requiere **Node 22.13 o superior**. Si el sistema tiene Node 20, se usa Node 22 sin instalarlo:

```bash
npm install
npx -y -p node@22 node node_modules/expo/bin/cli start            # servidor de desarrollo
npx -y -p node@22 node node_modules/typescript/bin/tsc --noEmit    # typecheck
npx -y -p node@22 node node_modules/expo/bin/cli lint              # lint
sh tests/security/run.sh                                           # batería de ataques (ver 03-seguridad.md)
```

### Probar en el celular

- **Navegador del celular:** `http://<IP-de-la-PC>:8081`, con el celular en el mismo Wi-Fi.
  El navegador considera insegura esa dirección y deshabilita dos cosas:
  - **WebCrypto:** la app usa su propia implementación de SHA-256, que da el mismo resultado.
  - **La ubicación:** en el registro hay que usar "ubicación de prueba", que solo existe en desarrollo web.
- **Expo Go:** `exp://<IP-de-la-PC>:8081`, con la versión de Expo Go para SDK 58.
  - En iPhone hay que iniciar sesión con la misma cuenta de Expo en Expo Go y en la PC (`expo login`).
  - El firewall de Windows tiene que permitir Node en el puerto 8081.
- **Los datos son locales:** cada navegador y cada dirección tienen su propia base.
  Una cuenta creada en `localhost` no existe en la IP de la red ni en Expo Go.

### Probar la demo con un solo celular

El simulador crea prestadores y clientes ficticios.

- **Como cliente:** pedí un servicio y en segundos llegan ofertas.
  - Al aceptar una, el prestador ficticio escribe, inicia el viaje y maneja hasta tu dirección
    (el viaje está acelerado: 1 a 2 minutos).
  - A los **16 minutos de llegar** te pide por chat el código de 4 números que ves en el pedido.
    Escribíselo en el chat y cierra el trabajo.
- **El tercer prestador de cada rubro es impuntual a propósito,** para probar el aviso de atraso.
- **Como prestador:** con una solicitud aprobada (o con el revisor de la demo), entrá a modo trabajo y ofertá.
  El cliente ficticio acepta a los pocos segundos.
