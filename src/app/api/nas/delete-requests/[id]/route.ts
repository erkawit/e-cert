import fs from "fs";
import { NextRequest, NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/nas/auth";
import { resolveSafeNasPath } from "@/lib/nas/config";
import { readDb, writeDb } from "@/lib/nas/db";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionFromCookies();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่ดำเนินการได้" },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await req.json();
    const action = body?.action as "approve" | "reject";
    const adminNote = String(body?.adminNote || "").trim();

    if (action !== "approve" && action !== "reject") {
      return NextResponse.json({ error: "Action ไม่ถูกต้อง" }, { status: 400 });
    }

    const db = readDb();
    const target = db.deleteRequests.find((r) => r.id === id);
    if (!target) {
      return NextResponse.json({ error: "ไม่พบรายการแจ้งลบ" }, { status: 404 });
    }

    if (target.status !== "pending") {
      return NextResponse.json(
        { error: "รายการนี้ถูกดำเนินการไปแล้ว" },
        { status: 400 }
      );
    }

    if (action === "approve") {
      const { fullPath } = resolveSafeNasPath(target.filePath);
      if (fs.existsSync(fullPath)) {
        fs.rmSync(fullPath, { recursive: true, force: true });
      }
      target.status = "approved";
    } else {
      target.status = "rejected";
    }

    target.resolvedAt = new Date().toISOString();
    target.resolvedBy = session.username;
    if (adminNote) {
      target.adminNote = adminNote;
    }

    writeDb(db);
    return NextResponse.json({ request: target });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update request";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
