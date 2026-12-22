import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/neon";
import { checkJoinEligibility } from "@/lib/joinEligibility";

export const preferredRegion = "sin1";

interface PublicJoinBody {
  projectId: number;
  frontName?: string;
  fname: string;
  lname: string;
  position?: string;
  lposition?: string;
  part?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as PublicJoinBody;
    const projectId = Number(body.projectId);
    const fname = (body.fname || "").trim();
    const lname = (body.lname || "").trim();
    const frontName = (body.frontName || "").trim();
    const position = (body.position || "").trim();
    const lposition = (body.lposition || "").trim();
    const part = (body.part || "").trim();

    if (!projectId || !fname || !lname) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_INPUT",
          message: "กรุณากรอกชื่อและนามสกุลให้ครบถ้วน",
        },
        { status: 400 }
      );
    }

    const pool = getPool();

    // 1. Verify project exists and is published for external participation
    const projRes = await pool.query(
      `SELECT id, _project_name, _status_publish, _date_start_training, _date_end_training, _recipients_only, _allow_manual_add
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
    if (String(project._status_publish) !== "1") {
      return NextResponse.json(
        {
          ok: false,
          code: "EXTERNAL_NOT_ALLOWED",
          message: "โครงการนี้ไม่ได้เปิดอนุญาตให้บุคคลภายนอกลงทะเบียนเข้าร่วม",
        },
        { status: 403 }
      );
    }

    // 2. Enforce September 30 fiscal year registration deadline
    const joinElig = checkJoinEligibility(project);
    if (!joinElig.canJoin) {
      return NextResponse.json(
        {
          ok: false,
          code: "REGISTRATION_CLOSED",
          message: joinElig.reason,
        },
        { status: 403 }
      );
    }

    // 3. Enforce external-only rule: block internal staff found in _user table
    const staffCheck = await pool.query(
      `SELECT id, _user FROM _user
       WHERE LOWER(TRIM(_fname)) = LOWER(TRIM($1))
         AND LOWER(TRIM(_lname)) = LOWER(TRIM($2))
       LIMIT 1`,
      [fname, lname]
    );

    if (staffCheck.rows.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          code: "STAFF_MUST_LOGIN",
          message:
            "พบข้อมูลของท่านในระบบเจ้าหน้าที่ หน้านี้สำหรับบุคคลภายนอกเท่านั้น หากเป็นเจ้าหน้าที่ของหน่วยงาน กรุณาเข้าสู่ระบบ (Login) ก่อนกดเข้าร่วมอบรม",
        },
        { status: 403 }
      );
    }

    // 4. Insert external participant record (trigger auto-generates _verify_code)
    const insertRes = await pool.query(
      `INSERT INTO _user_assign_project
        (_project_id, _user_id, _front_name, _fname, _lname, _position, _lposition, _part)
       VALUES ($1, '0', $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [projectId, frontName, fname, lname, position, lposition, part]
    );

    return NextResponse.json({
      ok: true,
      data: insertRes.rows[0],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/public/join-project] Error:", message);
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "บันทึกไม่สำเร็จ: " + message },
      { status: 500 }
    );
  }
}
