import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "./index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(__dirname, "../../drizzle");

async function runMigrations() {
  console.log("Ensuring pgvector extension is enabled...");
  await pool.query("CREATE EXTENSION IF NOT EXISTS vector;");

  console.log(`Applying Drizzle migrations from ${migrationsFolder}...`);
  await migrate(db, { migrationsFolder });

  console.log("Migrations applied successfully.");
  await pool.end();
}

runMigrations().catch(async (err) => {
  console.error("Migration failed:", err);
  await pool.end();
  process.exit(1);
});
