import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { resolveSafeNasPath } from "@/lib/nas/config";
import { readDb } from "@/lib/nas/db";

function getUniqueFilePath(dir: string, originalName: string): {
  destPath: string;
  finalName: string;
} {
  const safeBase = path.basename(originalName).replace(/[\\/:*?"<>|]/g, "_");
  const ext = path.extname(safeBase);
  const nameOnly = path.basename(safeBase, ext);

  let candidate = safeBase;
  let counter = 1;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${nameOnly} (${counter})${ext}`;
    counter++;
  }

  return {
    destPath: path.join(dir, candidate),
    finalName: candidate,
  };
}

export async function POST(req: NextRequest) {
  try {
    readDb();
    const formData = await req.formData();
    const targetDirRel = String(formData.get("path") || "");
    const { fullPath: targetDir } = resolveSafeNasPath(targetDirRel);

    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      return NextResponse.json(
        { error: "ไม่พบโฟลเดอร์ปลายทาง" },
        { status: 404 }
      );
    }

    const files = formData.getAll("files").filter((f): f is File => f instanceof File);
    if (files.length === 0) {
      return NextResponse.json(
        { error: "ไม่พบไฟล์ที่ต้องการอัปโหลด" },
        { status: 400 }
      );
    }

    const uploaded: { name: string; size: number }[] = [];
    for (const file of files) {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const { destPath, finalName } = getUniqueFilePath(targetDir, file.name);
      fs.writeFileSync(destPath, buffer);
      uploaded.push({ name: finalName, size: buffer.length });
    }

    return NextResponse.json({ ok: true, uploaded });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
