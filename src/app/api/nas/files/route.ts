import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { NAS_DISPLAY_IP, NAS_ROOT, resolveSafeNasPath } from "@/lib/nas/config";
import { readDb } from "@/lib/nas/db";
import { getSessionFromCookies } from "@/lib/nas/auth";

export interface NasFileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  pendingDeleteCount: number;
}

export async function GET(req: NextRequest) {
  try {
    const db = readDb(); // ensures storage & db are seeded
    const relPath = req.nextUrl.searchParams.get("path") || "";
    const { fullPath, normalizedRel } = resolveSafeNasPath(relPath);

    if (!fs.existsSync(fullPath)) {
      return NextResponse.json(
        { error: "ไม่พบโฟลเดอร์ที่ระบุ" },
        { status: 404 }
      );
    }

    const stat = fs.statSync(fullPath);
    if (!stat.isDirectory()) {
      return NextResponse.json(
        { error: "เส้นทางที่ระบุไม่ใช่โฟลเดอร์" },
        { status: 400 }
      );
    }

    const dirents = fs.readdirSync(fullPath, { withFileTypes: true });
    const pendingByPath = new Map<string, number>();
    for (const r of db.deleteRequests) {
      if (r.status === "pending") {
        pendingByPath.set(r.filePath, (pendingByPath.get(r.filePath) || 0) + 1);
      }
    }

    const entries: NasFileEntry[] = [];
    for (const dirent of dirents) {
      const entryFull = path.join(fullPath, dirent.name);
      const entryRel = normalizedRel
        ? `${normalizedRel}/${dirent.name}`
        : dirent.name;
      try {
        const s = fs.statSync(entryFull);
        entries.push({
          name: dirent.name,
          path: entryRel,
          isDirectory: dirent.isDirectory(),
          size: dirent.isDirectory() ? 0 : s.size,
          modifiedAt: s.mtime.toISOString(),
          pendingDeleteCount: pendingByPath.get(entryRel) || 0,
        });
      } catch {
        // skip unreadable entries
      }
    }

    entries.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, "th");
    });

    return NextResponse.json({
      nasIp: NAS_DISPLAY_IP,
      nasRoot: NAS_ROOT,
      currentPath: normalizedRel,
      entries,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to list files";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSessionFromCookies();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่มีสิทธิ์ลบไฟล์" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const targetPath = String(body?.path || "");
    if (!targetPath) {
      return NextResponse.json(
        { error: "กรุณาระบุไฟล์หรือโฟลเดอร์ที่ต้องการลบ" },
        { status: 400 }
      );
    }

    const { fullPath, normalizedRel } = resolveSafeNasPath(targetPath);
    if (!normalizedRel) {
      return NextResponse.json(
        { error: "ไม่สามารถลบโฟลเดอร์หลัก (Root) ได้" },
        { status: 400 }
      );
    }

    if (!fs.existsSync(fullPath)) {
      return NextResponse.json({ error: "ไม่พบไฟล์หรือโฟลเดอร์" }, { status: 404 });
    }

    fs.rmSync(fullPath, { recursive: true, force: true });
    return NextResponse.json({ ok: true, deletedPath: normalizedRel });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Delete failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSessionFromCookies();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่มีสิทธิ์เปลี่ยนชื่อ" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const targetPath = String(body?.path || "");
    const newName = String(body?.newName || "").trim();

    if (!targetPath || !newName || /[\\/:*?"<>|]/.test(newName)) {
      return NextResponse.json(
        { error: "ชื่อไฟล์หรือโฟลเดอร์ไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const { fullPath, normalizedRel } = resolveSafeNasPath(targetPath);
    if (!normalizedRel || !fs.existsSync(fullPath)) {
      return NextResponse.json({ error: "ไม่พบไฟล์หรือโฟลเดอร์" }, { status: 404 });
    }

    const parentDir = path.dirname(fullPath);
    const destPath = path.join(parentDir, newName);
    if (fs.existsSync(destPath)) {
      return NextResponse.json(
        { error: "มีไฟล์หรือโฟลเดอร์ชื่อนี้อยู่แล้ว" },
        { status: 409 }
      );
    }

    fs.renameSync(fullPath, destPath);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Rename failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
