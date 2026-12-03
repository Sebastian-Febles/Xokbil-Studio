# `back/` · Base de datos y verificación de estructura

Contiene las migraciones SQL de PostgreSQL/Supabase, los datos iniciales y de demostración, las pruebas SQL de permisos y negocio, y el script que valida las reglas de dependencia del repositorio.

## Qué contiene

| Ruta | Responsabilidad |
| --- | --- |
| `back/supabase/migrations/` | Migraciones incrementales aplicadas en orden cronológico (esquema, RLS y funciones RPC). No se modifican ni renombran migraciones ya aplicadas. |
| `back/supabase/seeds/` | Datos semilla (`seed.sql`) y guiones idempotentes de demostración (`seed_demo.sql`, `seed_demo_fase3.sql`, `seed_demo_fase4.sql`). |
| `back/tests/sql/` | Ensayos SQL de permisos por rol y reglas de negocio; todos corren dentro de `begin … rollback` y no dejan basura en la base. |
| `back/scripts/check-structure.mjs` | Script de Node sin dependencias que audita los imports entre `front/`, `apis/` y `back/`. |

## Qué puede importar

- **Prohibido:** `back/` **nunca** importa código de `front/` ni de `apis/`. Los scripts de `back/scripts/` solo usan módulos nativos de Node (`node:fs`, `node:path`, `node:url`).

## Flujo de migraciones en Supabase

Sigue siempre estos cuatro pasos al agregar una migración nueva:

1. **Ensayar en `begin…rollback`:** pega la migración completa envuelta en `begin; … rollback;` dentro del **SQL Editor** de Supabase para confirmar que no haya errores de sintaxis, tipos ni conflictos con objetos existentes.
2. **Aplicar:** ejecuta la migración definitiva en Supabase (vía Supabase CLI o SQL Editor / migración registrada) únicamente tras superar el ensayo.
3. **Renombrar el archivo a la versión aplicada:** ajusta el prefijo de fecha/hora del archivo en `back/supabase/migrations/` para que coincida exactamente con la versión registrada en `supabase_migrations.schema_migrations`.
4. **Revisar las alertas de seguridad:** abre **Database → Advisors → Security Advisor** en el panel de Supabase y verifica que no aparezcan tablas sin RLS, funciones con `search_path` mutable ni permisos excesivos.

## Cómo correr las pruebas SQL

1. Abre el proyecto en Supabase y ve a **SQL Editor**.
2. Crea una consulta nueva y copia el contenido completo de cualquiera de los archivos en `back/tests/sql/` (por ejemplo `supabase-pedidos.sql`, `supabase-cotizaciones.sql` o `supabase-fase4.sql`).
3. Ejecuta el script. Cada archivo crea usuarios y talleres temporales dentro de una transacción, comprueba permisos por rol (`anon`, sin membresía, `admin`, `counter`, `production`) y reglas de negocio, y finaliza con `rollback` para dejar la base intacta.

## Cómo probar el validador de estructura

```bash
npm run check:estructura
```
