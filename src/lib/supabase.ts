// Neon (Lakebase Postgres) client adapter via Next.js API routes (/api/db & /api/upload)
// Preserves the existing query-builder interface so all components work seamlessly.

export interface DbError {
  message: string;
}

export interface DbResponse<T = any> {
  data: T;
  error: DbError | null;
}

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

// In-memory TTL cache for static lookup tables to eliminate redundant round-trips
const CACHEABLE_TABLES = new Set([
  "_front_name",
  "_position",
  "_lposition",
  "_part",
  "_authentication_level",
]);
const queryCache = new Map<string, { expiresAt: number; response: DbResponse<any> }>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

class NeonQueryBuilder<T = any[]> implements PromiseLike<DbResponse<T>> {
  private table: string;
  private action: "select" | "insert" | "update" | "delete" = "select";
  private columns: string = "*";
  private payload?: Record<string, unknown> | Record<string, unknown>[];
  private filters: FilterClause[] = [];
  private orderList: OrderClause[] = [];
  private limitCount?: number;
  private returningFlag = false;
  private singleFlag = false;
  private maybeSingleFlag = false;

  constructor(table: string) {
    this.table = table;
  }

  select(columns: string = "*") {
    if (this.action === "insert" || this.action === "update" || this.action === "delete") {
      this.returningFlag = true;
    } else {
      this.action = "select";
      this.columns = columns;
    }
    return this;
  }

  insert(payload: Record<string, unknown> | Record<string, unknown>[]) {
    this.action = "insert";
    this.payload = payload;
    return this;
  }

  update(payload: Record<string, unknown>) {
    this.action = "update";
    this.payload = payload;
    return this;
  }

  delete() {
    this.action = "delete";
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ type: "eq", column, value });
    return this;
  }

  neq(column: string, value: unknown) {
    this.filters.push({ type: "neq", column, value });
    return this;
  }

  in(column: string, values: unknown[]) {
    this.filters.push({ type: "in", column, value: values });
    return this;
  }

  ilike(column: string, pattern: string) {
    this.filters.push({ type: "ilike", column, value: pattern });
    return this;
  }

  or(expr: string) {
    this.filters.push({ type: "or", expr });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orderList.push({
      column,
      ascending: options?.ascending ?? true,
    });
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  single(): NeonQueryBuilder<any> {
    this.singleFlag = true;
    return this as unknown as NeonQueryBuilder<any>;
  }

  maybeSingle(): NeonQueryBuilder<any> {
    this.maybeSingleFlag = true;
    return this as unknown as NeonQueryBuilder<any>;
  }

  private async execute(): Promise<DbResponse<T>> {
    const bodyObj = {
      table: this.table,
      action: this.action,
      columns: this.columns,
      payload: this.payload,
      filters: this.filters,
      order: this.orderList,
      limit: this.limitCount,
      returning: this.returningFlag,
      single: this.singleFlag,
      maybeSingle: this.maybeSingleFlag,
    };

    const isCacheableRead =
      this.action === "select" && CACHEABLE_TABLES.has(this.table);
    const cacheKey = isCacheableRead ? JSON.stringify(bodyObj) : "";

    if (isCacheableRead) {
      const hit = queryCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        return hit.response as DbResponse<T>;
      }
    } else if (CACHEABLE_TABLES.has(this.table)) {
      // Invalidate cached entries for this lookup table on write
      for (const k of Array.from(queryCache.keys())) {
        if (k.includes(`"table":"${this.table}"`)) {
          queryCache.delete(k);
        }
      }
    }

    try {
      const res = await fetch("/api/db", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj),
      });
      const json = (await res.json()) as DbResponse<T>;
      if (isCacheableRead && !json.error) {
        queryCache.set(cacheKey, {
          expiresAt: Date.now() + CACHE_TTL_MS,
          response: json,
        });
      }
      return json;
    } catch (err) {
      return {
        data: null as T,
        error: {
          message: err instanceof Error ? err.message : String(err),
        },
      };
    }
  }

  then<TResult1 = DbResponse<T>, TResult2 = never>(
    onfulfilled?: ((value: DbResponse<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

const uploadedPublicUrlCache = new Map<string, string>();

export const supabase = {
  from<T = any[]>(table: string) {
    return new NeonQueryBuilder<T>(table);
  },
  storage: {
    from(bucket: string) {
      return {
        async upload(
          fileName: string,
          file: File,
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          _options?: { upsert?: boolean }
        ): Promise<DbResponse<{ path: string; publicUrl: string } | null>> {
          try {
            const formData = new FormData();
            formData.append("bucket", bucket);
            formData.append("fileName", fileName);
            formData.append("file", file);
            const res = await fetch("/api/upload", {
              method: "POST",
              body: formData,
            });
            const json = (await res.json()) as DbResponse<{
              path: string;
              publicUrl: string;
            } | null>;
            if (json.data?.publicUrl) {
              uploadedPublicUrlCache.set(`${bucket}/${fileName}`, json.data.publicUrl);
            }
            return json;
          } catch (err) {
            return {
              data: null,
              error: {
                message: err instanceof Error ? err.message : String(err),
              },
            };
          }
        },
        getPublicUrl(fileName: string) {
          const cached = uploadedPublicUrlCache.get(`${bucket}/${fileName}`);
          const safeName = fileName.replace(/^\/+/, "");
          return {
            data: {
              publicUrl: cached || `/api/storage/${bucket}/${safeName}`,
            },
          };
        },
      };
    },
  },
};

export interface UserRow {
  id: number;
  _user: string;
  _pass: string;
  _front_name: string;
  _fname: string;
  _lname: string;
  _position: string;
  _lposition: string;
  _part: string | null;
  _authentication_level: string;
  _datetime_create: string;
  _status?: string | null;
}

export interface ProjectRow {
  id: number;
  _project_name: string;
  _details_project: string;
  _idp_count_hours: string | null;
  _training_location: string;
  _user_create: string;
  _date_start_training: string | null;
  _date_end_training: string | null;
  _time_start: string;
  _time_end: string | null;
  _cert_template: string | null;
  _signature_id: string | null;
  _status_publish: string;
  _datetime_create: string;
  _orientation?: string | null;
  _layout_config?: string | null;
  _cert_back_image?: string | null;
  _cert_type?: string | null;
  _cert_type_label?: string | null;
  _allow_manual_add?: string | null;
  _recipients_only?: string | null;
}

export interface CertTemplateRow {
  id: number;
  _cert_template_name: string;
  _cert_template_real_name: string | null;
  _cert_template_path_file: string;
  _cert_template_lname_file: string;
  _user_upload: string;
  _datetime_create: string;
  _use: string;
  _orientation?: string | null;
  _cert_template_back_file?: string | null;
}

export interface SignatureRow {
  id: number;
  _signature_self_sign_name: string;
  _signature_self_sign_position: string;
  _signature_self_sign_position_2: string | null;
  _signature_self_sign_position_3: string | null;
  _signature_self_file_name: string;
  _signature_self_file_real_name: string;
  _signature_self_file_path: string;
  _signature_self_select: string;
  _signature_work_now: string | null;
  _datetime_upload: string;
}

export interface UserAssignProjectRow {
  id: number;
  _project_id: number;
  _user_id: string;
  _front_name: string | null;
  _fname: string | null;
  _lname: string | null;
  _position: string | null;
  _lposition: string | null;
  _part: string | null;
  _datetime_assign: string;
  _verify_code?: string | null;
}

export interface LookupRow {
  id: number;
  _use?: string;
  _front_name?: string;
  _position?: string;
  _lposition?: string;
  _part?: string;
  _authentication_level?: string;
}

/**
 * Resolves asset path from legacy DB values (e.g. "../../cert/" or "cert/")
 * or uploaded paths (e.g. "/cert/cert-123.jpg") into a fetchable browser URL.
 */
export function resolveAssetUrl(
  pathFile: string | null | undefined,
  fileName: string | null | undefined
): string {
  if (!fileName) return "";
  if (
    fileName.startsWith("http://") ||
    fileName.startsWith("https://") ||
    fileName.startsWith("/")
  ) {
    return fileName;
  }
  const cleanPath = (pathFile || "").replace(/^(\.\.\/)+/, "").replace(/^\/+/, "");
  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    return `${cleanPath.replace(/\/$/, "")}/${fileName}`;
  }
  return `/${cleanPath}${fileName}`;
}
