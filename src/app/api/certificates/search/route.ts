import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/neon";
import { normalizeVerifyCode } from "@/lib/verifyCode";

export const preferredRegion = "sin1";

export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    const projectIdParam = (req.nextUrl.searchParams.get("projectId") || "").trim();
    const viewerUserIdParam = (req.nextUrl.searchParams.get("viewerUserId") || "").trim();
    const projectId = projectIdParam ? Number(projectIdParam) : null;
    const viewerUserId = viewerUserIdParam ? Number(viewerUserIdParam) : null;

    if (!q && !projectId && !viewerUserId) {
      return NextResponse.json({ items: [], error: null });
    }

    const pool = getPool();

    // Check if viewer is admin
    let viewerIsAdmin = false;
    if (viewerUserId && Number.isFinite(viewerUserId)) {
      const uRes = await pool.query(
        `SELECT _authentication_level FROM _user WHERE id = $1 LIMIT 1`,
        [viewerUserId]
      );
      if (uRes.rows.length > 0 && String(uRes.rows[0]._authentication_level) === "1") {
        viewerIsAdmin = true;
      }
    }

    const params: unknown[] = [];
    const whereClauses: string[] = [];

    // Enforce recipients-only privacy:
    // If a project has _recipients_only = '1', ONLY the recipient themselves,
    // the project creator, or an admin may view/search it.
    if (!viewerIsAdmin) {
      if (viewerUserId && Number.isFinite(viewerUserId)) {
        params.push(String(viewerUserId));
        const vIdx = params.length;
        whereClauses.push(
          `(COALESCE(p._recipients_only, '0') <> '1' OR uap._user_id = $${vIdx} OR p._user_create = $${vIdx})`
        );
      } else {
        whereClauses.push(`COALESCE(p._recipients_only, '0') <> '1'`);
      }
    }

    if (projectId && Number.isFinite(projectId)) {
      params.push(projectId);
      whereClauses.push(`uap._project_id = $${params.length}`);
    }

    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean).slice(0, 6);
      for (const tok of tokens) {
        const digits = normalizeVerifyCode(tok);
        const likeVal = `%${tok}%`;
        params.push(likeVal);
        const idx = params.length;

        const tokenChecks = [
          `COALESCE(uap._front_name, '') || COALESCE(uap._fname, '') || ' ' || COALESCE(uap._lname, '') ILIKE $${idx}`,
          `COALESCE(uap._front_name, '') || ' ' || COALESCE(uap._fname, '') || ' ' || COALESCE(uap._lname, '') ILIKE $${idx}`,
          `COALESCE(uap._part, '') ILIKE $${idx}`,
          `COALESCE(uap._position, '') ILIKE $${idx}`,
          `COALESCE(p._project_name, '') ILIKE $${idx}`,
          `COALESCE(uap._verify_code, '') ILIKE $${idx}`,
        ];

        if (digits.length >= 4 && digits !== tok) {
          params.push(`%${digits}%`);
          const dIdx = params.length;
          tokenChecks.push(`COALESCE(uap._verify_code, '') ILIKE $${dIdx}`);
        }

        whereClauses.push(`(${tokenChecks.join(" OR ")})`);
      }
    } else if (!projectId && viewerUserId && Number.isFinite(viewerUserId)) {
      // If called with only viewerUserId (no search query), return only that user's own certificates
      params.push(String(viewerUserId));
      whereClauses.push(`uap._user_id = $${params.length}`);
    }

    const whereSql =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

    const sql = `
      SELECT
        uap.id AS uap_id,
        uap._project_id,
        uap._user_id,
        uap._front_name,
        uap._fname,
        uap._lname,
        uap._position,
        uap._lposition,
        uap._part,
        uap._datetime_assign,
        uap._verify_code,
        p.id AS p_id,
        p._project_name,
        p._details_project,
        p._idp_count_hours,
        p._training_location,
        p._user_create,
        p._date_start_training,
        p._date_end_training,
        p._time_start,
        p._time_end,
        p._cert_template,
        p._signature_id,
        p._status_publish,
        p._datetime_create,
        p._orientation,
        p._layout_config,
        p._cert_back_image,
        p._cert_type,
        p._cert_type_label,
        p._allow_manual_add,
        p._recipients_only
      FROM _user_assign_project uap
      JOIN _project p ON p.id = uap._project_id
      ${whereSql}
      ORDER BY uap.id DESC
      LIMIT 150
    `;

    const result = await pool.query(sql, params);

    const items = result.rows.map((r) => ({
      assignment: {
        id: r.uap_id,
        _project_id: r._project_id,
        _user_id: r._user_id,
        _front_name: r._front_name,
        _fname: r._fname,
        _lname: r._lname,
        _position: r._position,
        _lposition: r._lposition,
        _part: r._part,
        _datetime_assign: r._datetime_assign,
        _verify_code: r._verify_code,
      },
      project: {
        id: r.p_id,
        _project_name: r._project_name,
        _details_project: r._details_project,
        _idp_count_hours: r._idp_count_hours,
        _training_location: r._training_location,
        _user_create: r._user_create,
        _date_start_training: r._date_start_training,
        _date_end_training: r._date_end_training,
        _time_start: r._time_start,
        _time_end: r._time_end,
        _cert_template: r._cert_template,
        _signature_id: r._signature_id,
        _status_publish: r._status_publish,
        _datetime_create: r._datetime_create,
        _orientation: r._orientation,
        _layout_config: r._layout_config,
        _cert_back_image: r._cert_back_image,
        _cert_type: r._cert_type,
        _cert_type_label: r._cert_type_label,
        _allow_manual_add: r._allow_manual_add,
        _recipients_only: r._recipients_only,
      },
    }));

    return NextResponse.json({ items, error: null });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/certificates/search] Error:", message);
    return NextResponse.json(
      { items: [], error: { message } },
      { status: 500 }
    );
  }
}
