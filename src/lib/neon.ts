import { Pool, types } from "pg";

// Parse PostgreSQL BIGINT / BIGSERIAL (OID 20) as JavaScript numbers
// so numeric IDs match INTEGER foreign keys (e.g. _project_id) cleanly.
types.setTypeParser(20, (val: string) => parseInt(val, 10));

declare global {
  // eslint-disable-next-line no-var
  var __neonPool: Pool | undefined;
}

function normalizeConnectionString(raw: string): string {
  try {
    const u = new URL(raw);
    // Remove channel_binding param which can fail on some serverless runtimes
    u.searchParams.delete("channel_binding");
    // Ensure libpq-compatible SSL mode if sslmode is present
    if (!u.searchParams.has("sslmode")) {
      u.searchParams.set("sslmode", "require");
    }
    return u.toString();
  } catch {
    return raw;
  }
}

export function getPool(): Pool {
  if (!globalThis.__neonPool) {
    const rawUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!rawUrl) {
      throw new Error(
        "DATABASE_URL environment variable is not configured. Please add DATABASE_URL in Vercel Environment Variables and redeploy."
      );
    }
    const connectionString = normalizeConnectionString(rawUrl.trim());
    globalThis.__neonPool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });
  }
  return globalThis.__neonPool;
}
