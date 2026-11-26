/**
 * Standalone helper to apply the Documents upload + Supabase Storage bucket migration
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
    "Missing DATABASE_URL environment variable. Set DATABASE_URL or run supabase/migrations/20261112201500_documents_upload.sql in the Supabase SQL Editor.",
  );
  process.exit(1);
}

const migrationPath = path.join(
  rootDir,
  "supabase",
  "migrations",
  "20261112201500_documents_upload.sql",
);
const sql = fs.readFileSync(migrationPath, "utf8");

const client = new pg.Client({ connectionString: databaseUrl });

try {
  await client.connect();
  await client.query(sql);

  const bucketResult = await client.query(`
    select id, public, file_size_limit
    from storage.buckets
    where id = 'workspace-docs'
  `);

  console.log("Documents upload migration applied cleanly.");
  console.table(bucketResult.rows);
} finally {
  await client.end();
}
