/**
 * Standalone helper to apply the Calendar Events table + RLS migration
 * directly against Postgres when DATABASE_URL is configured.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error(
    "Missing DATABASE_URL environment variable. Set DATABASE_URL or run supabase/migrations/20261116173500_calendar_events.sql in the Supabase SQL Editor.",
  );
  process.exit(1);
}

const migrationPath = path.join(
  rootDir,
  "supabase",
  "migrations",
  "20261116173500_calendar_events.sql",
);
const sql = fs.readFileSync(migrationPath, "utf8");

const client = new pg.Client({ connectionString: databaseUrl });

try {
  await client.connect();
  await client.query(sql);

  const rlsResult = await client.query(`
    select relname, relrowsecurity
    from pg_class
    where relnamespace = 'public'::regnamespace
      and relname = 'calendar_events'
  `);

  console.log("Calendar events migration applied cleanly.");
  console.table(rlsResult.rows);
} finally {
  await client.end();
}
