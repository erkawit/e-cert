import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/neon";
import { checkJoinEligibility } from "@/lib/joinEligibility";

export const preferredRegion = "sin1";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { userId?: number; projectId?: number };
    const userId = Number(body.userId);
    const projectId = Number(body.projectId);

    if (!userId || !projectId || !Number.isFinite(userId) || !Number.isFinite(projectId)) {
      return NextResponse.json(
        { ok: false, code: "INVALID_INPUT", message: "ข้อมูลผู้ใช้งานหรือโครงการไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const pool = getPool();

    // 1. Load staff member with lookup labels (identical to logged-in user flow)
    const userRes = await pool.query(
      `SELECT
        u.id,
        u._fname,
        u._lname,
        COALESCE(u._status, '1') AS _status,
        COALESCE(fn._front_name, '') AS front_name,
        COALESCE(pos._position, '') AS position,
        COALESCE(lpos._lposition, '') AS lposition,
        COALESCE(pt._part, '') AS part
      FROM _user u
      LEFT JOIN _front_name fn ON fn.id = CASE WHEN u._front_name ~ '^[0-9]+$' THEN u._front_name::BIGINT ELSE NULL END
      LEFT JOIN _position pos ON pos.id = CASE WHEN u._position ~ '^[0-9]+$' THEN u._position::BIGINT ELSE NULL END
      LEFT JOIN _lposition lpos ON lpos.id = CASE WHEN u._lposition ~ '^[0-9]+$' THEN u._lposition::BIGINT ELSE NULL END
      LEFT JOIN _part pt ON pt.id = CASE WHEN u._part ~ '^[0-9]+$' THEN u._part::BIGINT ELSE NULL END
      WHERE u.id = $1
      LIMIT 1`,
      [userId]
    );

    if (userRes.rows.length === 0) {
      return NextResponse.json(
        { ok: false, code: "USER_NOT_FOUND", message: "ไม่พบรายชื่อเจ้าหน้าที่ในระบบ" },
        { status: 404 }
      );
    }

    const staff = userRes.rows[0];
    if (String(staff._status) === "0") {
      return NextResponse.json(
        {
          ok: false,
          code: "USER_BLOCKED",
          message: "บัญชีผู้ใช้งานนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ",
        },
        { status: 403 }
      );
    }

    // 2. Load project & check September 30 fiscal-year registration deadline
    const projRes = await pool.query(
      `SELECT id, _project_name, _date_start_training, _date_end_training, _recipients_only, _allow_manual_add
       FROM _project
       WHERE id = $1
       LIMIT 1`,
      [projectId]
    );

    if (projRes.rows.length === 0) {
      return NextResponse.json(
        { ok: false, code: "PROJECT_NOT_FOUND", message: "ไม่พบโครงการอบรมที่เลือก" },
        { status: 404 }
      );
    }

    const project = projRes.rows[0];
    if (
      String(project._recipients_only || "0") === "1" ||
      String(project._allow_manual_add || "0") === "1"
    ) {
      return NextResponse.json(
        {
          ok: false,
          code: "RECIPIENTS_ONLY",
          message: "โครงการนี้จำกัดเฉพาะผู้มีรายชื่อได้รับใบประกาศเท่านั้น ไม่เปิดให้ลงทะเบียนเอง",
        },
        { status: 403 }
      );
    }
    const joinElig = checkJoinEligibility(project);
    if (!joinElig.canJoin) {
      return NextResponse.json(
        { ok: false, code: "REGISTRATION_CLOSED", message: joinElig.reason },
        { status: 403 }
      );
    }

    // 3. Check if already joined this project
    const existingRes = await pool.query(
      `SELECT * FROM _user_assign_project
       WHERE _project_id = $1 AND _user_id = $2
       LIMIT 1`,
      [projectId, String(staff.id)]
    );

    if (existingRes.rows.length > 0) {
      return NextResponse.json({
        ok: true,
        alreadyJoined: true,
        data: existingRes.rows[0],
        message: "ท่านได้ลงทะเบียนเข้าร่วมโครงการนี้ไว้เรียบร้อยแล้ว",
      });
    }

    // 4. Insert identically to logged-in user flow in TrainingListTab.tsx
    const insertRes = await pool.query(
      `INSERT INTO _user_assign_project
        (_project_id, _user_id, _front_name, _fname, _lname, _position, _lposition, _part)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        projectId,
        String(staff.id),
        staff.front_name,
        staff._fname,
        staff._lname,
        staff.position,
        staff.lposition,
        staff.part,
      ]
    );

    return NextResponse.json({
      ok: true,
      alreadyJoined: false,
      data: insertRes.rows[0],
      message: `บันทึกการเข้าร่วมโครงการ "${project._project_name}" เรียบร้อยแล้ว`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/internal-join/register] Error:", message);
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "บันทึกไม่สำเร็จ: " + message },
      { status: 500 }
    );
  }
}
