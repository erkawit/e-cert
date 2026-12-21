import fs from "fs";
import path from "path";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveSafeNasPath } from "@/lib/nas/config";
import { readDb, writeDb } from "@/lib/nas/db";

export async function GET() {
  const db = readDb();
  const sorted = [...db.deleteRequests].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return NextResponse.json({ requests: sorted });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const filePath = String(body?.filePath || "").trim();
    const requesterName = String(body?.requesterName || "").trim();
    const reason = String(body?.reason || "").trim();

    if (!filePath || !requesterName || !reason) {
      return NextResponse.json(
        { error: "กรุณาระบุไฟล์ ชื่อผู้แจ้ง และเหตุผลในการขอลบให้ครบถ้วน" },
        { status: 400 }
      );
    }

    const { fullPath, normalizedRel } = resolveSafeNasPath(filePath);
    if (!normalizedRel || !fs.existsSync(fullPath)) {
      return NextResponse.json(
        { error: "ไม่พบไฟล์ที่ต้องการแจ้งลบ" },
        { status: 404 }
      );
    }

    const db = readDb();
    const newReq = {
      id: crypto.randomUUID(),
      filePath: normalizedRel,
      fileName: path.basename(fullPath),
      requesterName,
      reason,
      status: "pending" as const,
      createdAt: new Date().toISOString(),
    };

    db.deleteRequests.unshift(newReq);
    writeDb(db);

    return NextResponse.json({ request: newReq }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to submit delete request";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
