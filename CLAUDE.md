@AGENTS.md

# Mixtape — convenciones

## Idioma
- **Código en inglés**: nombres de archivos, carpetas, variables, funciones, tipos, componentes, rutas de la API,
  tablas y columnas de la base de datos.
- **En español**: textos de la interfaz, comentarios, mensajes de error que ve el usuario, documentación (`docs/`)
  y mensajes de commit.

## Flujo
- Spec en `docs/SPEC.md`. Una rama por fase → prueba en local → merge a `main` solo con aprobación.
- Proyecto educativo: explicar cada concepto nuevo mientras se construye.
- Next.js 16 con Cache Components: leer `node_modules/next/dist/docs/` antes de usar APIs de Next.

## Notas de desarrollo
- La cola (`src/lib/queue.ts`) y la base de datos (`src/lib/db.ts`) se guardan en `globalThis` para sobrevivir
  a las recargas de `next dev`. Por eso, **al cambiar `queue.ts`, `audio.ts` o `db.ts`, reinicia `npm run dev`**:
  si no, la cola sigue usando el código viejo.
- `npm run dev` escucha solo en 127.0.0.1: la API y las Server Actions no tienen autenticación, así que no deben quedar expuestas a la red.
- Datos locales en `data/` (ignorado por Git): `data/audio/<id>.opus` y `data/mixtape.db`.
