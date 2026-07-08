---
name: supabase-data-access
description: Use when reading or writing Supabase data, adding a table/column, or writing a migration in DidIApply. Covers the RLS-scoped browser/server clients, Server Actions for mutations, Zod at the boundary, and the migration workflow tied to Spec 01.
---

# Supabase data access (DidIApply)

Data model and RLS are defined in [Spec 01](../../../docs/specs/01-database-schema.md). Keep the DB,
the migration, and the shared Zod types in `src/types/` in lockstep.

## Clients (never mix them up)

| Client | File | Use in |
| --- | --- | --- |
| Browser | `src/lib/supabase/client.ts` (`createSupabaseBrowserClient`) | Client Components |
| Server | `src/lib/supabase/server.ts` (`createSupabaseServerClient`) | Server Components, Route Handlers, Server Actions |
| Proxy/session | `src/lib/supabase/middleware.ts` (`updateSession`) | `src/proxy.ts` only |

- All clients use the **anon key + the user session → RLS applies**. The **service-role key is never
  used in app code and never shipped to any client** (nor the extension).

## Reads and writes

- **Reads:** Server Components call the server client and select RLS-scoped rows.
- **Writes/mutations:** **Server Actions** (`src/features/<domain>/actions.ts`, `'use server'`), never
  client→DB. Validate input with a Zod schema from `src/types/` before writing; on success
  `revalidatePath`/`redirect` as needed.
- Validate DB egress too — don't trust rows blindly; parse into the shared `Job`/domain schema.

## Migrations

1. Add a new file `supabase/migrations/NNNN_<slug>.sql` (increment the number; `0001_init.sql` is the base).
2. Mirror the change in `src/types/**` (enums, columns) and in the Zod schema — they must match 1:1.
3. Update [Spec 01](../../../docs/specs/01-database-schema.md) and add a `docs/changes/` entry.
4. Apply with the Supabase SQL editor or `supabase db push` (needs project creds — ask the user).

## Testing

- Pure transforms (mapping rows → domain, grouping) go in tested `features/**` helpers.
- Server Actions / live queries are integration-tested (excluded from the unit coverage gate; mock
  Supabase or run against a test project). See the `write-tests` skill.
