import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/neon";

export const preferredRegion = "sin1";

export async function GET(req: NextRequest) {
  try {
    const userIdParam = (req.nextUrl.searchParams.get("userId") || "").trim();
    const projectIdParam = (req.nextUrl.searchParams.get("projectId") || "").trim();
    const userId = userIdParam ? Number(userIdParam) : null;
    const pinnedProjectId = projectIdParam ? Number(projectIdParam) : null;

    const pool = getPool();

    const [projRes, assignRes] = await Promise.all([
      pool.query(
        `SELECT * FROM _project WHERE COALESCE(_recipients_only, '0') <> '1' AND COALESCE(_allow_manual_add, '0') <> '1' ORDER BY id DESC LIMIT 100`
      ),
      userId && Number.isFinite(userId)
        ? pool.query(
            `SELECT * FROM _user_assign_project WHERE _user_id = $1`,
            [String(userId)]
          )
        : Promise.resolve({ rows: [] }),
    ]);

    let projects = projRes.rows;
    // Pin the shared projectId to the very top if present
    if (pinnedProjectId && Number.isFinite(pinnedProjectId)) {
      const idx = projects.findIndex((p) => Number(p.id) === pinnedProjectId);
      if (idx > 0) {
        const [pinned] = projects.splice(idx, 1);
        projects = [pinned, ...projects];
      }
    }

    return NextResponse.json({
      projects,
      assignments: assignRes.rows,
      error: null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/internal-join/projects] Error:", message);
    return NextResponse.json(
      { projects: [], assignments: [], error: { message } },
      { status: 500 }
    );
  }
}
