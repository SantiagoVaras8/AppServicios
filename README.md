# Oficios y Servicios (demo)

App móvil (Expo + React Native) que centraliza oficios comunes: cerrajería (vivienda y automotor),
electricidad, gas, plomería, grúa y cloacas.

## Flujo

1. El usuario se registra. **Permitir el acceso a la ubicación es obligatorio** para crear la cuenta.
   Todos pueden **pedir** servicios; quien quiera además **ofrece** sus oficios.
2. La app tiene un **interruptor** entre modo **cliente** ("Pedir servicios") y modo **prestador** ("Trabajar").
   Una cuenta puede ser las dos cosas, pero no a la vez.
   - Modo cliente: Inicio (servicios en una fila horizontal), Pedidos, Perfil.
   - Modo prestador: Inicio (pedidos de sus oficios que van llegando), Trabajos, Perfil.
     En modo cliente no le llegan pedidos de trabajo.
3. El cliente pide un servicio: elige el rubro y describe el problema.
4. Se avisa a los prestadores de ese rubro que están en modo prestador (en la demo, aviso in-app; en producción, push).
5. Los prestadores mandan **precio y horario de llegada**. Las ofertas aparecen en vivo.
6. El cliente acepta una oferta: se abre el **chat** y el **seguimiento en vivo**, como en las apps de viajes:
   el cliente ve al prestador moverse en el mapa, con distancia, tiempo estimado y aviso al llegar.
7. Si el prestador dijo que llegaba **en menos de una hora**, queda **ocupado una hora**: no recibe pedidos
   nuevos, no puede ofertar y sus otras ofertas pendientes se retiran.
8. Se paga **en efectivo**. El cliente marca el trabajo como terminado y se borra el recorrido.

## Cómo correrla

Requiere **Node 22.13 o superior** (Expo SDK 58). Con Node 22 instalado:

```bash
npm install
npx expo start          # escaneá el QR con Expo Go en el celular
npx expo start --web    # vista previa en el navegador
```

Si tenés Node 20, se puede usar Node 22 sin instalarlo:

```bash
npx -p node@22 node node_modules/expo/bin/cli start
```

## Cómo probar la demo con un solo celular

No hay otros usuarios reales, así que `src/lib/backend/simulator.ts` crea prestadores y clientes ficticios:

- **Como cliente:** pedí un servicio y en unos segundos llegan ofertas. Al aceptar una, el prestador escribe por el chat
  y a los pocos segundos sale para tu casa: en **Seguir en el mapa** lo ves acercarse (el viaje está acelerado, dura 1 a 2 minutos).
- **Como prestador:** activá tus oficios en Perfil y pasá el interruptor a **Trabajar**. En el inicio aparecen pedidos
  de tus oficios; si mandás una oferta, el cliente ficticio la acepta a los pocos segundos. A los 30 s llega un pedido nuevo con aviso.
  Con la oferta aceptada, la app comparte tu GPS mientras está abierta (en el navegador embebido no hay GPS: probalo en el celular).
- En la **vista previa web** el navegador a veces no da ubicación: el registro ofrece una "ubicación de prueba"
  que solo existe en desarrollo web; en el celular no aparece.
- **Perfil > Borrar datos de la demo** deja todo en cero.

## Estructura

```
src/
  app/                 pantallas (Expo Router)
    (auth)/            bienvenida, login, registro
    (app)/(tabs)/      Inicio (distinto por modo), Pedidos, Trabajos, Perfil
    (app)/request/     nuevo pedido y detalle con ofertas
    (app)/job/         vista del prestador y formulario de oferta
    (app)/chat/        chat entre cliente y prestador elegido
    (app)/map/         seguimiento en vivo del prestador
  lib/backend/         "servidor" local: auth, pedidos, ofertas, chat, notificaciones, seguimiento
  components/          UI reutilizable
  constants/           tema visual y catálogo de oficios
```

Las pantallas solo hablan con `api` (`src/lib/backend/index.ts`). Para pasar a un backend real
(por ejemplo Supabase: Auth con Google, Postgres, Realtime para ofertas y chat, Edge Functions para push)
se reimplementan esas funciones y se borra el simulador; las pantallas no cambian.

## Seguridad: qué ya contempla la demo

- Contraseñas con sal y hash iterado (nunca en texto plano). Token de sesión aleatorio en el llavero del
  sistema (SecureStore); en la base solo se guarda su hash. Sesiones de 7 días.
- Mensaje de login genérico y tiempo de respuesta parejo para no revelar qué emails existen.
  Bloqueo de 60 s tras 5 intentos fallidos.
- Toda operación deriva la identidad del token, nunca de un id que mande la pantalla.
- Pedidos ajenos devuelven "no encontrado" (no se revela si el id existe). Ids aleatorios (UUID).
- Antes de aceptar una oferta, el prestador solo ve la **zona aproximada** (~1 km) y el nombre de pila del
  cliente; el cliente solo ve la **distancia** al prestador, no su ubicación exacta.
- Chat y mapa solo para las dos partes, y solo con oferta aceptada. El mapa se apaga al terminar el trabajo.
- **Seguimiento en vivo:** solo el prestador elegido puede publicar ubicación, solo con el trabajo en curso, y solo
  cliente y prestador pueden leerla. Se descartan puntos inválidos, a más de 150 km del trabajo o con saltos
  imposibles (más de 180 km/h desde el último punto). Antes de salir, el cliente ve solo la zona aproximada
  del prestador (no su casa). Al terminar el trabajo el recorrido se borra.
- **Modos:** el servidor exige modo cliente para pedir y modo prestador (con oficios) para ofertar; en modo cliente
  o mientras está ocupado, el prestador no recibe avisos ni ve pedidos nuevos.
- La ubicación es obligatoria también en el servidor: no se puede crear una cuenta sin una ubicación válida.
- Validación de todos los campos en el "servidor" (precio, horario, largo de textos), límite de 3 pedidos
  activos por usuario y de 20 mensajes por minuto.
- Las rutas privadas están protegidas: sin sesión no se entra a ninguna pantalla, ni por deep link.
- Las cuentas ficticias de la demo no tienen contraseña: no se puede iniciar sesión con ellas.

## Pendiente para producción

- **Todo el control de acceso tiene que vivir en el servidor** (por ejemplo, políticas RLS de Supabase).
  Hoy la base está en el teléfono: quien tenga el dispositivo puede leer o editar AsyncStorage.
  Esto es aceptable solo para la demo.
- Rate limiting y bloqueo de login del lado del servidor (y por IP), no por email en el cliente:
  hoy alguien podría bloquear 60 s a otro usuario equivocándose a propósito con su email.
- Verificación de email y teléfono, recuperación de contraseña, login con Google (OAuth).
- Push reales (Expo Notifications + development build).
- Seguimiento con la app en segundo plano: hoy el GPS se comparte solo con la app abierta (permiso "mientras se usa").
  Para seguir enviando con el teléfono bloqueado hace falta el permiso "siempre", `expo-task-manager` y un development build.
- La ubicación la informa el teléfono: un prestador con un GPS falso puede mentir de a poco (el servidor solo
  frena saltos imposibles). Lo mismo con la ubicación del registro: se puede exigir el permiso, no probar que sea real.
- Verificación de identidad/matrícula de los prestadores (gasistas y electricistas matriculados).
- En web la sesión se guarda en `sessionStorage` (solo vista previa); la app real es nativa.
