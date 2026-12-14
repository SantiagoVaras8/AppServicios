# 4. Legal y datos personales (Ley 25.326)

> **Esto no es asesoramiento legal.** Describe lo que la app hace hoy y lo que falta.
> Los textos legales son un **borrador**: un abogado tiene que revisarlos antes de publicar.

## 4.1 Dónde está todo

Toda la parte legal vive en **un solo archivo**: [src/lib/legal.ts](../src/lib/legal.ts).

- `LEGAL_VERSION`: versión de los textos (hoy `2026-12-10-borrador`). **Si se cambia, todos los usuarios tienen que
  volver a aceptar** antes de seguir usando la app.
- `DATA_CONTROLLER`: datos del responsable. **Hoy son marcadores `[A COMPLETAR]`.**
- `RETENTION`: plazos de guarda.
- `AAIP_NOTICE`: la leyenda obligatoria de la Disposición DNPDP 10/2008.
- `LEGAL_DOCS`: los tres textos que se ven en la app:
  - Términos y condiciones;
  - Política de privacidad;
  - Tus derechos sobre tus datos.

Los textos se leen sin sesión (en `/legal/terms`, `/legal/privacy` y `/legal/rights`) y desde **Cuenta > Legal**.

## 4.2 Consentimientos que se piden

| Cuándo | Qué acepta | Dónde queda registrado |
| --- | --- | --- |
| Registro, paso 1 | Términos y Política de privacidad (obligatorio) | `consent.termsAt` y `consent.version` |
| Registro, paso 2 | **Consentimiento expreso** para tratar el DNI y una futura verificación facial (dato biométrico, sensible) | `consent.sensitiveDataAt` |
| Solicitud para trabajar | Consentimiento para tratar los documentos (antecedentes penales, CUIT, matrícula, fotos), declaración jurada y aviso de 24 h | `application.consentAt` |
| Cambio de `LEGAL_VERSION` | De nuevo los dos primeros | `consent` actualizado |

Sin estos consentimientos, el servidor no deja operar (`requireActor`).

## 4.3 Qué datos se guardan, para qué y por cuánto

| Dato | Para qué | Quién lo ve | Cuánto se guarda |
| --- | --- | --- | --- |
| Nombre, email, teléfono | Cuenta, avisos, verificación | El titular. Los demás usuarios ven solo el nombre (el de pila antes de la aceptación) | Mientras la cuenta exista. Al borrarla se anonimiza en el momento |
| Contraseña | Iniciar sesión | Nadie (solo el hash con sal) | Mientras la cuenta exista |
| Fotos del DNI | Verificar la identidad | Solo el equipo de revisión | Mientras la cuenta exista. **30 días después de borrarla**, salvo denuncia abierta |
| Documentos de la solicitud (antecedentes, CUIT, matrícula, fotos del lugar, herramientas y trabajos) | Habilitar al prestador | Solo el equipo de revisión (los accesos quedan registrados) | Mientras sea prestador. Rechazada o retirada: **90 días después de la decisión**. Al renovar los antecedentes se borran los de la solicitud anterior |
| Certificado de antecedentes | Seguridad de los clientes | Equipo de revisión | Vale **12 meses**; se pide renovarlo 30 días antes |
| Ubicación del registro y de los pedidos | Avisar a prestadores cercanos | El prestador elegido ve la exacta; los demás, la zona (~1 km) | Mientras exista el pedido |
| Recorrido GPS del viaje | Que el cliente vea llegar al prestador | Cliente y prestador de ese trabajo | **Se borra al terminar el trabajo** |
| Código de cierre (4 números) | Que el cliente confirme que el trabajo se hizo | Solo el cliente | **Se borra al cerrar el trabajo** |
| Chat | Coordinar el trabajo | Las dos partes | Se conserva. Al borrar una cuenta, su nombre pasa a "Cuenta eliminada" |
| Denuncias | Seguridad | Equipo de revisión (el denunciado no sabe quién fue) | Se conservan. Una denuncia abierta frena el borrado de documentos |
| Historial de moderación | Trazabilidad de decisiones | Equipo de revisión | Se conserva |

**La tarea de retención** (`runRetention` en [src/lib/backend/privacy.ts](../src/lib/backend/privacy.ts)) aplica estos
plazos. Puede correrse las veces que haga falta sin efectos de más. En la demo corre al abrir la app; en producción
tiene que ser una tarea diaria del servidor.

## 4.4 Derechos del titular

- **Acceso y rectificación:**
  - en Datos personales se edita el nombre y se cambia el teléfono (el nuevo se guarda recién al confirmar el código);
  - para el email o el resto de los datos, el texto "Tus derechos" indica escribir al email de privacidad, que está
    **[A COMPLETAR]**.
- **Supresión: borrar la cuenta desde la app** (Cuenta > Legal > Borrar mi cuenta). Google Play y App Store lo exigen.
  - Pide la contraseña.
  - No se puede con un trabajo en curso.
  - Ver [01-producto.md](01-producto.md), sección 1.9.
- **Revocar el consentimiento:** se hace borrando la cuenta, porque sin el DNI no se puede usar la app (así lo explica
  la Política de privacidad).
- **Leyenda de la AAIP:** aparece completa en "Tus derechos".

## 4.5 Lo que falta completar o decidir (con el abogado)

1. **Completar `DATA_CONTROLLER`:**
   - razón social, CUIT y domicilio legal;
   - email de privacidad;
   - n.º de inscripción en el Registro Nacional de Bases de Datos;
   - tribunales competentes;
   - proveedor y país del alojamiento.
2. **Inscribir la base de datos en la AAIP** antes de operar.
3. **Antecedentes penales:** el art. 7 inc. 4 de la Ley 25.326 reserva el tratamiento de datos sobre antecedentes
   penales a las autoridades públicas. Pedírselos al trabajador con su consentimiento es práctica común (Uber Argentina
   también los pide), pero **el abogado tiene que confirmar** cómo guardarlos, por ejemplo verificar el certificado y
   guardar solo "verificado hasta tal fecha".
4. **Transferencia internacional:** si el servidor está fuera de Argentina, hace falta cumplir el art. 12 (país con
   protección adecuada o cláusulas contractuales).
5. **Biometría:** cuando se agregue la verificación facial, revisar el consentimiento y el proveedor.
6. **Lista de bloqueados tras una baja:** si se puede guardar el DNI de un prestador dado de baja para que no vuelva
   a registrarse, y por cuánto tiempo.
7. **Bandeja de emails y SMS** (`outbox`): hoy se conserva sin plazo. En producción la manda un proveedor real;
   definir cuánto se guardan esos registros.
8. **Revisión completa de los textos** (son un borrador).
