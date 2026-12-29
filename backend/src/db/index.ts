import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    "postgresql://stockflow:stockflow_dev_password@localhost:5433/stockflow",
});

export const db = drizzle(pool, { schema });

export type Database = typeof db;
export * from "./schema.js";
