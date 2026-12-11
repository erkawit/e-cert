import { NextResponse } from "next/server";
import { getPool } from "@/lib/neon";

export const preferredRegion = "sin1";

export async function GET() {
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);
  const hasObjectStorage = Boolean(
    process.env.AWS_ENDPOINT_URL_S3 &&
      process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY
  );

  if (!hasDatabaseUrl) {
    return NextResponse.json(
      {
        ok: false,
        hasDatabaseUrl,
        hasObjectStorage,
        error: "DATABASE_URL is missing in server environment variables",
      },
      { status: 500 }
    );
  }

  try {
    const pool = getPool();
    const res = await pool.query("SELECT COUNT(*)::int AS templates FROM _cert_template");
    return NextResponse.json({
      ok: true,
      hasDatabaseUrl,
      hasObjectStorage,
      templates: res.rows[0]?.templates ?? 0,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        hasDatabaseUrl,
        hasObjectStorage,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
