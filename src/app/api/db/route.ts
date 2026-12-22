import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/neon";

export const preferredRegion = "sin1";

const ALLOWED_TABLES: Record<string, ReadonlySet<string>> = {
  _authentication_level: new Set([
    "id",
    "_authentication_level",
    "_datetime_create",
    "_use",
  ]),
  _cert_template: new Set([
    "id",
    "_cert_template_name",
    "_cert_template_real_name",
    "_cert_template_path_file",
    "_cert_template_lname_file",
    "_user_upload",
    "_datetime_create",
    "_use",
    "_orientation",
    "_cert_template_back_file",
  ]),
  _front_name: new Set(["id", "_front_name", "_datetime_create", "_use"]),
  _lposition: new Set(["id", "_lposition", "_datetime_create", "_use"]),
  _part: new Set(["id", "_part", "_datetime_create", "_use"]),
  _position: new Set(["id", "_position", "_datetime_create", "_use"]),
  _signature: new Set([
    "id",
    "_signature_self_sign_name",
    "_signature_self_sign_position",
    "_signature_self_sign_position_2",
    "_signature_self_sign_position_3",
    "_signature_self_file_name",
    "_signature_self_file_real_name",
    "_signature_self_file_path",
    "_signature_self_select",
    "_signature_work_now",
    "_datetime_upload",
  ]),
  _project: new Set([
    "id",
    "_project_name",
    "_details_project",
    "_idp_count_hours",
    "_training_location",
    "_user_create",
    "_date_start_training",
    "_date_end_training",
    "_time_start",
    "_time_end",
    "_cert_template",
    "_signature_id",
    "_status_publish",
    "_datetime_create",
    "_orientation",
    "_layout_config",
    "_cert_back_image",
    "_cert_type",
    "_cert_type_label",
    "_allow_manual_add",
    "_recipients_only",
  ]),
  _user: new Set([
    "id",
    "_user",
    "_pass",
    "_front_name",
    "_fname",
    "_lname",
    "_position",
    "_lposition",
    "_part",
    "_authentication_level",
    "_datetime_create",
    "_status",
  ]),
  _user_assign_project: new Set([
    "id",
    "_project_id",
    "_user_id",
    "_front_name",
    "_fname",
    "_lname",
    "_position",
    "_lposition",
    "_part",
    "_datetime_assign",
    "_verify_code",
  ]),
};

interface FilterClause {
  type: "eq" | "neq" | "in" | "ilike" | "or";
  column?: string;
  value?: unknown;
  expr?: string;
}

interface OrderClause {
  column: string;
  ascending?: boolean;
}

interface DbRequestBody {
  table: string;
  action: "select" | "insert" | "update" | "delete";
  columns?: string;
  payload?: Record<string, unknown> | Record<string, unknown>[];
  filters?: FilterClause[];
  order?: OrderClause[];
  limit?: number;
  returning?: boolean;
  single?: boolean;
  maybeSingle?: boolean;
}

function assertColumn(table: string, col: string): string {
  const cols = ALLOWED_TABLES[table];
  if (!cols || !cols.has(col)) {
    throw new Error(`Invalid column "${col}" for table "${table}"`);
  }
  return `"${col}"`;
}

function buildWhere(
  table: string,
  filters: FilterClause[] | undefined,
  params: unknown[]
): string {
  if (!filters || filters.length === 0) return "";
  const clauses: string[] = [];

  for (const f of filters) {
    if (f.type === "eq" && f.column) {
      const col = assertColumn(table, f.column);
      if (f.value === null) {
        clauses.push(`${col} IS NULL`);
      } else {
        params.push(f.value);
        clauses.push(`${col} = $${params.length}`);
      }
    } else if (f.type === "neq" && f.column) {
      const col = assertColumn(table, f.column);
      if (f.value === null) {
        clauses.push(`${col} IS NOT NULL`);
      } else {
        params.push(f.value);
        clauses.push(`${col} <> $${params.length}`);
      }
    } else if (f.type === "ilike" && f.column) {
      const col = assertColumn(table, f.column);
      params.push(String(f.value ?? ""));
      clauses.push(`${col} ILIKE $${params.length}`);
    } else if (f.type === "in" && f.column) {
      const col = assertColumn(table, f.column);
      const arr = Array.isArray(f.value) ? f.value : [];
      if (arr.length === 0) {
        clauses.push("FALSE");
      } else {
        const placeholders = arr.map((v) => {
          params.push(v);
          return `$${params.length}`;
        });
        clauses.push(`${col} IN (${placeholders.join(", ")})`);
      }
    } else if (f.type === "or" && f.expr) {
      // Parse PostgREST-style OR expressions like "_fname.ilike.%foo%,_lname.ilike.%foo%"
      const parts = f.expr.split(",").map((s) => s.trim()).filter(Boolean);
      const orClauses: string[] = [];
      for (const part of parts) {
        const firstDot = part.indexOf(".");
        const secondDot = part.indexOf(".", firstDot + 1);
        if (firstDot === -1 || secondDot === -1) {
          throw new Error(`Invalid OR filter expression: "${part}"`);
        }
        const colName = part.slice(0, firstDot);
        const op = part.slice(firstDot + 1, secondDot);
        const val = part.slice(secondDot + 1);
        const col = assertColumn(table, colName);
        if (op === "ilike") {
          params.push(val);
          orClauses.push(`${col} ILIKE $${params.length}`);
        } else if (op === "eq") {
          params.push(val);
          orClauses.push(`${col} = $${params.length}`);
        } else if (op === "like") {
          params.push(val);
          orClauses.push(`${col} LIKE $${params.length}`);
        } else {
          throw new Error(`Unsupported OR operator "${op}"`);
        }
      }
      if (orClauses.length > 0) {
        clauses.push(`(${orClauses.join(" OR ")})`);
      }
    }
  }

  return clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as DbRequestBody;
    const { table, action } = body;

    if (!table || !ALLOWED_TABLES[table]) {
      return NextResponse.json(
        { data: null, error: { message: `Table "${table}" is not allowed` } },
        { status: 400 }
      );
    }

    const pool = getPool();
    const quotedTable = `"${table}"`;
    const params: unknown[] = [];
    let sql = "";

    if (action === "select") {
      let colSql = "*";
      if (body.columns && body.columns.trim() !== "*") {
        const cols = body.columns
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean)
          .map((c) => assertColumn(table, c));
        if (cols.length > 0) colSql = cols.join(", ");
      }

      sql = `SELECT ${colSql} FROM ${quotedTable}`;
      sql += buildWhere(table, body.filters, params);

      if (body.order && body.order.length > 0) {
        const orderParts = body.order.map((o) => {
          const col = assertColumn(table, o.column);
          return `${col} ${o.ascending === false ? "DESC" : "ASC"}`;
        });
        sql += ` ORDER BY ${orderParts.join(", ")}`;
      }

      if (typeof body.limit === "number" && Number.isFinite(body.limit) && body.limit > 0) {
        params.push(Math.floor(body.limit));
        sql += ` LIMIT $${params.length}`;
      }
    } else if (action === "insert") {
      const rows = Array.isArray(body.payload)
        ? body.payload
        : body.payload
          ? [body.payload]
          : [];
      if (rows.length === 0) {
        return NextResponse.json(
          { data: null, error: { message: "Insert payload is empty" } },
          { status: 400 }
        );
      }

      const keys = Object.keys(rows[0]).filter((k) => rows[0][k] !== undefined);
      const quotedCols = keys.map((k) => assertColumn(table, k));

      const valueTuples = rows.map((row) => {
        const placeholders = keys.map((k) => {
          params.push(row[k] === undefined ? null : row[k]);
          return `$${params.length}`;
        });
        return `(${placeholders.join(", ")})`;
      });

      sql = `INSERT INTO ${quotedTable} (${quotedCols.join(", ")}) VALUES ${valueTuples.join(", ")}`;
      if (body.returning || body.single || body.maybeSingle) {
        sql += " RETURNING *";
      }
    } else if (action === "update") {
      const payload = body.payload as Record<string, unknown> | undefined;
      if (!payload || Array.isArray(payload)) {
        return NextResponse.json(
          { data: null, error: { message: "Update payload must be an object" } },
          { status: 400 }
        );
      }
      const entries = Object.entries(payload).filter(([, v]) => v !== undefined);
      if (entries.length === 0) {
        return NextResponse.json(
          { data: null, error: { message: "Update payload has no fields" } },
          { status: 400 }
        );
      }

      const setParts = entries.map(([k, v]) => {
        const col = assertColumn(table, k);
        params.push(v);
        return `${col} = $${params.length}`;
      });

      const whereSql = buildWhere(table, body.filters, params);
      if (!whereSql) {
        return NextResponse.json(
          { data: null, error: { message: "Update requires at least one filter" } },
          { status: 400 }
        );
      }

      sql = `UPDATE ${quotedTable} SET ${setParts.join(", ")}${whereSql}`;
      if (body.returning || body.single || body.maybeSingle) {
        sql += " RETURNING *";
      }
    } else if (action === "delete") {
      const whereSql = buildWhere(table, body.filters, params);
      if (!whereSql) {
        return NextResponse.json(
          { data: null, error: { message: "Delete requires at least one filter" } },
          { status: 400 }
        );
      }
      sql = `DELETE FROM ${quotedTable}${whereSql}`;
      if (body.returning) {
        sql += " RETURNING *";
      }
    } else {
      return NextResponse.json(
        { data: null, error: { message: `Unsupported action "${action}"` } },
        { status: 400 }
      );
    }

    const result = await pool.query(sql, params);

    if (body.single) {
      if (result.rows.length === 0) {
        return NextResponse.json({
          data: null,
          error: { message: "No rows returned" },
        });
      }
      return NextResponse.json({ data: result.rows[0], error: null });
    }

    if (body.maybeSingle) {
      return NextResponse.json({
        data: result.rows.length > 0 ? result.rows[0] : null,
        error: null,
      });
    }

    return NextResponse.json({ data: result.rows, error: null });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[/api/db] Error:", message);
    return NextResponse.json(
      { data: null, error: { message } },
      { status: 500 }
    );
  }
}
