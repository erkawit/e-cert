import { Pool, types } from "pg";

// Parse PostgreSQL BIGINT / BIGSERIAL (OID 20) as JavaScript numbers
// so numeric IDs match INTEGER foreign keys (e.g. _project_id) cleanly.
types.setTypeParser(20, (val: string) => parseInt(val, 10));

declare global {
  // eslint-disable-next-line no-var
  var __neonPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__neonPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not configured");
    }
    globalThis.__neonPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
  }
  return globalThis.__neonPool;
}
