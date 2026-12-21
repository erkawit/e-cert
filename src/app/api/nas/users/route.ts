import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionFromCookies, hashPassword } from "@/lib/nas/auth";
import { readDb, toPublicUser, writeDb } from "@/lib/nas/db";

export async function GET() {
  const session = await getSessionFromCookies();
  if (!session || session.role !== "admin") {
    return NextResponse.json(
      { error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น" },
      { status: 403 }
    );
  }

  const db = readDb();
  return NextResponse.json({
    users: db.users.map(toPublicUser),
  });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromCookies();
    if (!session || session.role !== "admin") {
      return NextResponse.json(
        { error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const username = String(body?.username || "").trim();
    const displayName = String(body?.displayName || "").trim();
    const password = String(body?.password || "");
    const role = body?.role === "admin" ? "admin" : "user";

    if (!username || !displayName || !password) {
      return NextResponse.json(
        { error: "กรุณากรอก Username, ชื่อ-นามสกุล และรหัสผ่านให้ครบถ้วน" },
        { status: 400 }
      );
    }

    const db = readDb();
    const exists = db.users.some(
      (u) => u.username.toLowerCase() === username.toLowerCase()
    );
    if (exists) {
      return NextResponse.json(
        { error: "ชื่อผู้ใช้งาน (Username) นี้มีอยู่แล้ว" },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    const newUser = {
      id: crypto.randomUUID(),
      username,
      displayName,
      passwordHash: hashPassword(password),
      role: role as "admin" | "user",
      active: true,
      createdAt: now,
      updatedAt: now,
    };

    db.users.push(newUser);
    writeDb(db);

    return NextResponse.json({ user: toPublicUser(newUser) }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create user";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
