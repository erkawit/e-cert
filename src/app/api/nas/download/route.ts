import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { resolveSafeNasPath } from "@/lib/nas/config";

export async function GET(req: NextRequest) {
  try {
    const relPath = req.nextUrl.searchParams.get("path") || "";
    if (!relPath) {
      return NextResponse.json(
        { error: "กรุณาระบุไฟล์ที่ต้องการดาวน์โหลด" },
        { status: 400 }
      );
    }

    const { fullPath } = resolveSafeNasPath(relPath);
    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
    }

    const fileBuffer = fs.readFileSync(fullPath);
    const fileName = path.basename(fullPath);
    const encodedName = encodeURIComponent(fileName);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodedName}`,
        "Content-Length": String(fileBuffer.length),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Download failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
