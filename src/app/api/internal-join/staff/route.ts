import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/neon";

export const preferredRegion = "sin1";

export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    if (!q) {
      return NextResponse.json({ staff: [], error: null });
    }

    const pool = getPool();
    const tokens = q.split(/\s+/).filter(Boolean).slice(0, 5);
    const params: unknown[] = [];
    const whereClauses: string[] = ["COALESCE(u._status, '1') <> '0'"];

    for (const tok of tokens) {
      params.push(`%${tok}%`);
      const idx = params.length;
      whereClauses.push(`(
        COALESCE(fn._front_name, '') || COALESCE(u._fname, '') || ' ' || COALESCE(u._lname, '') ILIKE $${idx}
        OR COALESCE(fn._front_name, '') || ' ' || COALESCE(u._fname, '') || ' ' || COALESCE(u._lname, '') ILIKE $${idx}
        OR COALESCE(pt._part, '') ILIKE $${idx}
        OR COALESCE(pos._position, '') ILIKE $${idx}
      )`);
    }

    const sql = `
      SELECT
        u.id,
        COALESCE(fn._front_name, '') AS front_name,
        u._fname AS fname,
        u._lname AS lname,
        COALESCE(pos._position, '') AS position,
        COALESCE(lpos._lposition, '') AS lposition,
        COALESCE(pt._part, '') AS part
      FROM _user u
      LEFT JOIN _front_name fn ON fn.id = CASE WHEN u._front_name ~ '^[0-9]+$' THEN u._front_name::BIGINT ELSE NULL END
      LEFT JOIN _position pos ON pos.id = CASE WHEN u._position ~ '^[0-9]+$' THEN u._position::BIGINT ELSE NULL END
      LEFT JOIN _lposition lpos ON lpos.id = CASE WHEN u._lposition ~ '^[0-9]+$' THEN u._lposition::BIGINT ELSE NULL END
      LEFT JOIN _part pt ON pt.id = CASE WHEN u._part ~ '^[0-9]+$' THEN u._part::BIGINT ELSE NULL END
      WHERE ${whereClauses.join(" AND ")}
      ORDER BY u._fname ASC, u._lname ASC
      LIMIT 20
    `;

    const res = await pool.query(sql, params);
    return NextResponse.json({ staff: res.rows, error: null });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/internal-join/staff] Error:", message);
    return NextResponse.json(
      { staff: [], error: { message } },
      { status: 500 }
    );
  }
}
