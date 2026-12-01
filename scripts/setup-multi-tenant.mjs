import { readFile } from "node:fs/promises";
import postgres from "postgres";

let databaseUrl;
try {
  databaseUrl = new URL(process.env.DATABASE_URL ?? "");
} catch {
  console.error("Set DATABASE_URL in .env.local to the Askivo Supabase PostgreSQL connection string.");
  process.exit(1);
}

if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol)) {
  console.error("DATABASE_URL must be a PostgreSQL connection string.");
  process.exit(1);
}

const sql = postgres(databaseUrl.href, { max: 1, connect_timeout: 10 });
try {
  const [schema] = await sql`
    select to_regclass('public.projects') is not null as projects,
           to_regclass('auth.users') is not null as auth
  `;
  if (!schema?.projects || !schema?.auth) throw new Error("WRONG_DATABASE");

  const migration = await readFile(
    new URL("../supabase/migrations/20261130120000_multi_tenant_super_admin.sql", import.meta.url),
    "utf8",
  );
  await sql.begin(async (tx) => {
    await tx.unsafe(migration);
  });

  const [check] = await sql`
    select to_regclass('public.workspaces') is not null as workspaces,
           to_regclass('public.platform_admins') is not null as platform_admins,
           (select count(*)::int from public.workspaces where id = 'ws-default') as default_ws
  `;
  if (!check?.workspaces || !check?.platform_admins || check.default_ws < 1) {
    throw new Error("VERIFY_FAILED");
  }
  console.log("Multi-tenant SaaS & Super Admin schema migration completed and verified.");
} catch (err) {
  console.error("Migration failed:", err.message || err.code || err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 2 });
}
