import { Inject, Injectable } from "@nestjs/common";
import type { Pool } from "pg";
import { PG_POOL } from "../db/db.module.js";

@Injectable()
export class HealthService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async checkDatabase(): Promise<void> {
    await this.pool.query("SELECT 1");
  }
}
