import { Global, Inject, Module, OnApplicationShutdown } from "@nestjs/common";
import type { Pool } from "pg";
import { db, pool } from "./index.js";

export const DRIZZLE_DB = Symbol("DRIZZLE_DB");
export const PG_POOL = Symbol("PG_POOL");

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      useValue: pool,
    },
    {
      provide: DRIZZLE_DB,
      useValue: db,
    },
  ],
  exports: [PG_POOL, DRIZZLE_DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pgPool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pgPool.end();
  }
}
