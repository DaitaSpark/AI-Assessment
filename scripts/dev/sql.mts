/** Dev helper: run a SQL string against SUPABASE_DB_URL and print rows. Usage: tsx scripts/dev/sql.mts "select 1" */
import { config } from "dotenv";
import pg from "pg";
config({ path: ".env.local", quiet: true });
const sql = process.argv[2];
const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL });
await client.connect();
try {
  const res = await client.query(sql);
  const results = Array.isArray(res) ? res : [res];
  for (const r of results) console.table(r.rows);
} finally {
  await client.end();
}
