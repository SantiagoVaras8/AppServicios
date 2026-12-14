# Oficios y Servicios (demo)

App móvil (Expo + React Native) que conecta a personas que necesitan un oficio con prestadores verificados cerca suyo.

**Oficios:**
- Cerrajería (vivienda y automotor)
- Electricidad
- Gas
- Plomería
- Grúa
- Cloacas

**Pago:** en efectivo.

## Documentación

| Documento | Contenido |
| --- | --- |
| [docs/01-producto.md](docs/01-producto.md) | Qué hace la app y con qué reglas: registro y verificación, pedidos, ofertas, agenda, puntualidad, viaje, terminar el trabajo, revisión, denuncias, suspensión, borrar la cuenta e historial de decisiones |
| [docs/02-arquitectura.md](docs/02-arquitectura.md) | Stack, backend local, módulos, pantallas, cómo correrla y probarla (también en el celular) |
| [docs/03-seguridad.md](docs/03-seguridad.md) | Auditorías, batería de ataques, hallazgos corregidos y riesgos abiertos |
| [docs/04-legal-y-datos.md](docs/04-legal-y-datos.md) | Ley 25.326: consentimientos, qué datos se guardan y por cuánto, derechos, lo que falta con el abogado |
| [docs/05-pendientes-produccion.md](docs/05-pendientes-produccion.md) | Qué falta para publicar |

## Correrla

Requiere **Node 22.13 o superior** (Expo SDK 58). Con Node 20 se puede usar Node 22 sin instalarlo:

```bash
npm install
npx -y -p node@22 node node_modules/expo/bin/cli start            # servidor de desarrollo
npx -y -p node@22 node node_modules/typescript/bin/tsc --noEmit    # typecheck
npx -y -p node@22 node node_modules/expo/bin/cli lint              # lint
sh tests/security/run.sh                                           # batería de ataques al backend
```

> **Importante:** es una demo. El "backend" corre dentro del teléfono y el email y los SMS son simulados.
> No se puede publicar hasta tener un servidor real (ver [docs/05-pendientes-produccion.md](docs/05-pendientes-produccion.md)).
