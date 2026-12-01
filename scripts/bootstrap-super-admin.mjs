import { createClient } from "@supabase/supabase-js";

const email = (process.argv[2] || process.env.ASKIVO_SUPER_ADMIN_EMAIL || "").trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("Usage: node --env-file=.env scripts/bootstrap-super-admin.mjs <user-email>");
  console.error("Or run in Supabase SQL Editor: select public.bootstrap_super_admin('<user-email>');");
  process.exit(1);
}

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in your environment.");
  console.error("Alternatively, run this SQL directly in Supabase SQL Editor:");
  console.error(`  select public.bootstrap_super_admin('${email.replace(/'/g, "''")}');`);
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data, error } = await admin.rpc("bootstrap_super_admin", { _email: email });
if (error) {
  console.error("Failed to bootstrap Super Admin:", error.message);
  process.exit(1);
}

console.log(`Granted Super Admin role to ${email} (user_id: ${data}).`);
