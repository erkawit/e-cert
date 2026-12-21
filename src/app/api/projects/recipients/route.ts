import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/neon";

export const preferredRegion = "sin1";

async function checkPermission(
  projectId: number,
  actorUserId: number
): Promise<{ ok: boolean; error?: string }> {
  const pool = getPool();
  const [userRes, projRes] = await Promise.all([
    pool.query(`SELECT id, _authentication_level FROM _user WHERE id = $1 LIMIT 1`, [
      actorUserId,
    ]),
    pool.query(
      `SELECT id, _user_create, _allow_manual_add FROM _project WHERE id = $1 LIMIT 1`,
      [projectId]
    ),
  ]);

  if (userRes.rows.length === 0) {
    return { ok: false, error: "ไม่พบข้อมูลผู้ใช้งาน" };
  }
  if (projRes.rows.length === 0) {
    return { ok: false, error: "ไม่พบโครงการที่ระบุ" };
  }

  const isAdmin = String(userRes.rows[0]._authentication_level) === "1";
  const proj = projRes.rows[0];
  const isOwner = String(proj._user_create) === String(actorUserId);
  const allowManual = String(proj._allow_manual_add || "0") === "1";

  if (isAdmin) return { ok: true };
  if (isOwner && allowManual) return { ok: true };

  return {
    ok: false,
    error:
      "โครงการนี้ยังไม่ได้รับอนุญาตจากผู้ดูแลระบบให้เพิ่มรายชื่อผู้ได้รับใบประกาศด้วยตนเอง",
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const projectId = Number(body.projectId);
    const actorUserId = Number(body.actorUserId);
    const staffUserId = body.staffUserId ? Number(body.staffUserId) : null;

    if (!Number.isFinite(projectId) || !Number.isFinite(actorUserId)) {
      return NextResponse.json(
        { ok: false, message: "ข้อมูลโครงการหรือผู้ใช้งานไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const perm = await checkPermission(projectId, actorUserId);
    if (!perm.ok) {
      return NextResponse.json(
        { ok: false, message: perm.error },
        { status: 403 }
      );
    }

    const pool = getPool();
    let targetUserId = "0";
    let frontName = String(body.frontName || "").trim();
    let fname = String(body.fname || "").trim();
    let lname = String(body.lname || "").trim();
    let position = String(body.position || "").trim();
    let lposition = String(body.lposition || "").trim();
    let part = String(body.part || "").trim();

    if (staffUserId && Number.isFinite(staffUserId)) {
      const staffRes = await pool.query(
        `
        SELECT
          u.id, u._fname, u._lname,
          fn._front_name, pos._position, lp._lposition, pt._part
        FROM _user u
        LEFT JOIN _front_name fn ON fn.id::text = u._front_name
        LEFT JOIN _position pos ON pos.id::text = u._position
        LEFT JOIN _lposition lp ON lp.id::text = u._lposition
        LEFT JOIN _part pt ON pt.id::text = u._part
        WHERE u.id = $1
        LIMIT 1
        `,
        [staffUserId]
      );
      if (staffRes.rows.length === 0) {
        return NextResponse.json(
          { ok: false, message: "ไม่พบบุคลากรที่เลือกในระบบ" },
          { status: 404 }
        );
      }
      const s = staffRes.rows[0];
      targetUserId = String(s.id);
      frontName = s._front_name || "";
      fname = s._fname || "";
      lname = s._lname || "";
      position = s._position || "";
      lposition = s._lposition || "";
      part = s._part || "";
    } else {
      if (!fname || !lname) {
        return NextResponse.json(
          { ok: false, message: "กรุณาระบุชื่อและนามสกุลผู้ได้รับใบประกาศ" },
          { status: 400 }
        );
      }
      // Auto-link to existing staff account if exact fname+lname match is found
      const matchRes = await pool.query(
        `SELECT id FROM _user WHERE LOWER(TRIM(_fname)) = LOWER($1) AND LOWER(TRIM(_lname)) = LOWER($2) LIMIT 1`,
        [fname, lname]
      );
      if (matchRes.rows.length > 0) {
        targetUserId = String(matchRes.rows[0].id);
      }
    }

    // Prevent duplicates on the same project
    const dupRes = await pool.query(
      `
      SELECT id FROM _user_assign_project
      WHERE _project_id = $1
        AND (
          ($2 <> '0' AND _user_id = $2)
          OR (LOWER(TRIM(COALESCE(_fname,''))) = LOWER($3) AND LOWER(TRIM(COALESCE(_lname,''))) = LOWER($4))
        )
      LIMIT 1
      `,
      [projectId, targetUserId, fname, lname]
    );
    if (dupRes.rows.length > 0) {
      return NextResponse.json(
        { ok: false, message: "รายชื่อนี้มีอยู่ในโครงการเรียบร้อยแล้ว" },
        { status: 409 }
      );
    }

    const ins = await pool.query(
      `
      INSERT INTO _user_assign_project
        (_project_id, _user_id, _front_name, _fname, _lname, _position, _lposition, _part)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
      `,
      [
        projectId,
        targetUserId,
        frontName,
        fname,
        lname,
        position,
        lposition,
        part,
      ]
    );

    return NextResponse.json({
      ok: true,
      data: ins.rows[0],
      message: "เพิ่มรายชื่อผู้ได้รับใบประกาศเรียบร้อยแล้ว",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/projects/recipients POST] Error:", message);
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const projectId = Number(req.nextUrl.searchParams.get("projectId"));
    const assignmentId = Number(req.nextUrl.searchParams.get("assignmentId"));
    const actorUserId = Number(req.nextUrl.searchParams.get("actorUserId"));

    if (
      !Number.isFinite(projectId) ||
      !Number.isFinite(assignmentId) ||
      !Number.isFinite(actorUserId)
    ) {
      return NextResponse.json(
        { ok: false, message: "พารามิเตอร์ไม่ครบถ้วน" },
        { status: 400 }
      );
    }

    const perm = await checkPermission(projectId, actorUserId);
    if (!perm.ok) {
      return NextResponse.json(
        { ok: false, message: perm.error },
        { status: 403 }
      );
    }

    const pool = getPool();
    await pool.query(
      `DELETE FROM _user_assign_project WHERE id = $1 AND _project_id = $2`,
      [assignmentId, projectId]
    );

    return NextResponse.json({
      ok: true,
      message: "ลบรายชื่อออกจากโครงการเรียบร้อยแล้ว",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/projects/recipients DELETE] Error:", message);
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
