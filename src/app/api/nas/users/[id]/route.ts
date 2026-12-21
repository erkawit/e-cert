import { NextRequest, NextResponse } from "next/server";
import { getSessionFromCookies, hashPassword } from "@/lib/nas/auth";
import { readDb, toPublicUser, writeDb } from "@/lib/nas/db";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionFromCookies();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น" },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await req.json();

    const db = readDb();
    const target = db.users.find((u) => u.id === id);
    if (!target) {
      return NextResponse.json({ error: "ไม่พบผู้ใช้งาน" }, { status: 404 });
    }

    if (typeof body.username === "string" && body.username.trim()) {
      const nextUsername = body.username.trim();
      const dup = db.users.some(
        (u) => u.id !== id && u.username.toLowerCase() === nextUsername.toLowerCase()
      );
      if (dup) {
        return NextResponse.json(
          { error: "Username นี้ถูกใช้งานแล้ว" },
          { status: 409 }
        );
      }
      target.username = nextUsername;
    }

    if (typeof body.displayName === "string" && body.displayName.trim()) {
      target.displayName = body.displayName.trim();
    }

    if (typeof body.password === "string" && body.password.length > 0) {
      target.passwordHash = hashPassword(body.password);
    }

    if (body.role === "admin" || body.role === "user") {
      if (target.id === session.userId && body.role !== "admin") {
        return NextResponse.json(
          { error: "ไม่สามารถลดสิทธิ์ Admin ของบัญชีที่กำลังใช้งานอยู่ได้" },
          { status: 400 }
        );
      }
      target.role = body.role;
    }

    if (typeof body.active === "boolean") {
      if (target.id === session.userId && !body.active) {
        return NextResponse.json(
          { error: "ไม่สามารถปิดใช้งานบัญชีที่กำลังล็อกอินอยู่ได้" },
          { status: 400 }
        );
      }
      target.active = body.active;
    }

    target.updatedAt = new Date().toISOString();
    writeDb(db);

    return NextResponse.json({ user: toPublicUser(target) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update user";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionFromCookies();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น" },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    if (id === session.userId) {
      return NextResponse.json(
        { error: "ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้" },
        { status: 400 }
      );
    }

    const db = readDb();
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) {
      return NextResponse.json({ error: "ไม่พบผู้ใช้งาน" }, { status: 404 });
    }

    const target = db.users[idx];
    if (target.role === "admin") {
      const adminCount = db.users.filter((u) => u.role === "admin").length;
      if (adminCount <= 1) {
        return NextResponse.json(
          { error: "ต้องมีผู้ดูแลระบบ (Admin) อย่างน้อย 1 บัญชี" },
          { status: 400 }
        );
      }
    }

    db.users.splice(idx, 1);
    writeDb(db);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to delete user";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
