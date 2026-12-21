import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { resolveSafeNasPath } from "@/lib/nas/config";
import { getSessionFromCookies } from "@/lib/nas/auth";

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromCookies();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สร้างโฟลเดอร์ได้" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parentPath = String(body?.parentPath || "");
    const folderName = String(body?.name || "").trim();

    if (!folderName || /[\\/:*?"<>|]/.test(folderName)) {
      return NextResponse.json(
        { error: "ชื่อโฟลเดอร์ไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const { fullPath: parentFull } = resolveSafeNasPath(parentPath);
    if (!fs.existsSync(parentFull) || !fs.statSync(parentFull).isDirectory()) {
      return NextResponse.json(
        { error: "ไม่พบโฟลเดอร์ปลายทาง" },
        { status: 404 }
      );
    }

    const newFolderPath = path.join(parentFull, folderName);
    if (fs.existsSync(newFolderPath)) {
      return NextResponse.json(
        { error: "มีโฟลเดอร์ชื่อนี้อยู่แล้ว" },
        { status: 409 }
      );
    }

    fs.mkdirSync(newFolderPath, { recursive: true });
    return NextResponse.json({ ok: true, name: folderName });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Create folder failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
