# 5. Qué falta para publicar la app

Ordenado por importancia. Los puntos marcados con **(decisión)** necesitan una definición del dueño del producto antes
de programarse.

## Bloqueantes

1. **Servidor real.** Mover `src/lib/backend` a un servidor (por ejemplo, Supabase: Auth, Postgres con RLS,
   Realtime, Edge Functions y Storage cifrado).
   - Las reglas ya están escritas y probadas (ver [03-seguridad.md](03-seguridad.md)). Hay que reimplementar las
     funciones de `api` y borrar el simulador.
   - **(decisión)** Elegir el proveedor. No se crea nada sin confirmarlo.
2. **Email y SMS reales.** Reemplazar `outbox.ts` por proveedores de email y SMS. Hoy son simulados.
3. **Push reales** (Expo Notifications con un development build). Hoy los avisos son solo dentro de la app.
4. **Tareas del servidor:**
   - puntualidad y recordatorio de terminar, cada minuto;
   - retención, una vez por día.
   
   Hoy corren en el teléfono con la app abierta.
5. **Legal:** completar `DATA_CONTROLLER`, inscribir la base en la AAIP y hacer revisar los textos por un abogado.
   El detalle está en [04-legal-y-datos.md](04-legal-y-datos.md), sección 4.5.

## Importantes

6. **Pago con tarjeta (a futuro, definido por el dueño del producto).**
   - **Cliente:** el débito se hace **al aceptar la oferta**. Para él, el pago ya está hecho.
   - **Prestador:** el pago queda **pendiente** y se acredita en su cuenta cuando ingresa el código de 4 números del
     cliente.
   - Se asume que el cliente siempre da el código. Al prestador se le indica, en la app y en los avisos, que **pida
     el código al terminar, porque si no el pago no impacta en su cuenta**.
   - El código ya existe y es el punto de enganche: `closeJob(request, 'code')` en
     [src/lib/backend/completion.ts](../src/lib/backend/completion.ts).
   - **(decisión)** Qué pasa con el pago si el trabajo se cierra solo a las 4 h sin el código.
   - **(decisión)** Qué pasa con el pago si hay una denuncia abierta.
   - **(decisión)** Reintegro al cliente cuando cancela con el prestador (reprogramó, no salió o no llegó a los 45 min).
   - Elegir un procesador de pagos.
7. **"No está acá":** botón para que el cliente informe que el prestador marcó la llegada con GPS pero no está.
   Ver el riesgo 3 en [03-seguridad.md](03-seguridad.md).
8. **Verificación facial** comparando la selfie con el DNI, con un proveedor de biometría. Hoy el DNI queda
   "pendiente" de verificar.
9. **GPS con la app en segundo plano:** permiso "siempre", `expo-task-manager` y un development build.
   Hoy se comparte solo con la app abierta.
10. **Tiempo de viaje** con una API de rutas y tránsito. Hoy se estima por distancia.
11. **Recuperar la contraseña** y **login con Google**.
12. **Contraseñas con bcrypt o argon2** en el servidor, y límites de intentos por IP y dispositivo, no solo por email.

## Mejoras

13. Reputación: calificación del cliente al terminar; contar solo los trabajos con llegada por GPS y clientes distintos.
14. Bloqueo de re-registro tras una baja definitiva (por número de DNI; consultar con el abogado).
15. Que el prestador también pueda denunciar al cliente (hoy solo denuncia el cliente).
16. Actualizar Expo cuando salga la corrección de `minimatch` en `@expo/fingerprint`.
