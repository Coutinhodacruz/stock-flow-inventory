import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    "postgresql://stockflow:stockflow_dev_password@localhost:5432/stockflow",
});

export const db = drizzle(pool);
export { pool };
