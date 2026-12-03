# Documentación de Xokbil Studio

Índice de documentos técnicos, funcionales y de arquitectura del proyecto.

| Documento | Contenido |
| --- | --- |
| [requisitos.md](requisitos.md) | Casos de uso (`CU-01` a `CU-17`) con actor, rol, flujo principal y reglas de negocio. |
| [diseno.md](diseno.md) | Sistema visual: paleta clara y oscura (grafito y jade), tipografía, componentes `front/src/ui/`, navegación por dispositivo e impresión. |
| [contrato-api.md](contrato-api.md) | Referencia de todas las funciones públicas RPC de Supabase, parámetros, roles permitidos, retorno y errores. |
| [base-de-datos.md](base-de-datos.md) | Diagrama entidad-relación, diccionario de datos y políticas de acceso por rol. |
| [estado-del-proyecto.md](estado-del-proyecto.md) | Avance por actividad, pruebas ejecutadas, historial y pendientes. |
| [decisiones/0001-arquitectura.md](decisiones/0001-arquitectura.md) | ADR 0001: arquitectura `front → apis → Supabase`, sin servidor propio, RLS, `security definer`, folios e idempotencia. |
| [decisiones/0002-estructura.md](decisiones/0002-estructura.md) | ADR 0002: reorganización del repositorio en `front/`, `apis/`, `back/` y `docs/`, y reglas de dependencia. |
