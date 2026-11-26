import { readFile } from "node:fs/promises";
import postgres from "postgres";

let databaseUrl;
try {
  databaseUrl = new URL(process.env.DATABASE_URL ?? "");
} catch {
  console.error(
    "Set DATABASE_URL in .env.local to the Nexus Supabase PostgreSQL connection string.",
  );
  process.exit(1);
}
if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol)) {
  console.error(
    "DATABASE_URL must be a PostgreSQL connection string from Nexus Supabase -> Connect.",
  );
  process.exit(1);
}
const sql = postgres(databaseUrl.href, { max: 1, connect_timeout: 10 });
try {
  const [schema] = await sql`
    select to_regclass('public.projects') is not null as projects,
           to_regclass('public.members') is not null as members,
           to_regclass('public.user_roles') is not null as roles
  `;
  if (!schema?.projects || !schema?.members || !schema?.roles) throw new Error("WRONG_DATABASE");
  const migration = await readFile(
    new URL("../supabase/migrations/20261111103000_sales_crm.sql", import.meta.url),
    "utf8",
  );
  await sql.begin(async (transaction) => {
    await transaction.unsafe(migration);
  });
  const tables = await sql`
    select c.relname, c.relrowsecurity as rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('crm_companies', 'crm_contacts', 'crm_deals', 'crm_activities')
  `;
  if (tables.length !== 4 || tables.some((t) => !t.rls)) throw new Error("VERIFY_FAILED");
  console.log("Sales CRM tables, RLS policies, and realtime publication are ready.");
} catch (error) {
  if (error.message === "WRONG_DATABASE")
    console.error("This is not a Nexus Supabase database: required workspace tables are missing.");
  else if (error.message === "VERIFY_FAILED")
    console.error("The migration ran, but Sales CRM table/RLS verification failed.");
  else console.error("Sales CRM setup failed. Error code:", error.code || error.message);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 2 });
}

