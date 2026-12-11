import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/neon";
import { formatVerifyCode, normalizeVerifyCode } from "@/lib/verifyCode";

export const preferredRegion = "sin1";

export async function GET(req: NextRequest) {
  try {
    const rawInput = req.nextUrl.searchParams.get("code") || "";
    const code = normalizeVerifyCode(rawInput);

    if (!code) {
      return NextResponse.json(
        { valid: false, message: "กรุณากรอกรหัสตรวจสอบที่ปรากฏบนบาร์โค้ด" },
        { status: 400 }
      );
    }

    const pool = getPool();
    const result = await pool.query(
      `SELECT
        uap.id AS assignment_id,
        uap._verify_code,
        uap._front_name,
        uap._fname,
        uap._lname,
        uap._position,
        uap._lposition,
        uap._part,
        uap._datetime_assign,
        p.id AS project_id,
        p._project_name,
        p._details_project,
        p._idp_count_hours,
        p._training_location,
        p._date_start_training,
        p._date_end_training,
        s._signature_self_sign_name,
        s._signature_self_sign_position,
        s._signature_self_sign_position_2,
        s._signature_self_sign_position_3
      FROM _user_assign_project uap
      JOIN _project p ON p.id = uap._project_id
      LEFT JOIN _signature s ON s.id = CASE WHEN p._signature_id ~ '^[0-9]+$' THEN p._signature_id::BIGINT ELSE NULL END
      WHERE uap._verify_code = $1
      LIMIT 1`,
      [code]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({
        valid: false,
        code: formatVerifyCode(code),
        message: "ไม่พบข้อมูลหนังสือรับรองสำหรับรหัสนี้ในระบบ",
      });
    }

    const row = result.rows[0];
    const recipientName = `${row._front_name || ""}${row._fname || ""} ${row._lname || ""}`.trim();

    return NextResponse.json({
      valid: true,
      certificate: {
        verifyCode: row._verify_code,
        formattedCode: formatVerifyCode(row._verify_code),
        assignmentId: row.assignment_id,
        projectId: row.project_id,
        recipientName,
        position: [row._position, row._lposition].filter(Boolean).join(" "),
        department: row._part || "",
        projectName: row._project_name,
        details: row._details_project || "",
        idpHours: row._idp_count_hours || null,
        trainingLocation: row._training_location || "",
        dateStart: row._date_start_training || null,
        dateEnd: row._date_end_training || null,
        assignedAt: row._datetime_assign,
        signerName: row._signature_self_sign_name || "",
        signerPositions: [
          row._signature_self_sign_position,
          row._signature_self_sign_position_2,
          row._signature_self_sign_position_3,
        ].filter(Boolean),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/verify] Error:", message);
    return NextResponse.json(
      { valid: false, message: "เกิดข้อผิดพลาดในการตรวจสอบข้อมูล: " + message },
      { status: 500 }
    );
  }
}
