import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/nas/auth";
import { readDb, toPublicUser } from "@/lib/nas/db";

export async function GET() {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ user: null });
  }

  const db = readDb();
  const user = db.users.find((u) => u.id === session.userId && u.active);
  if (!user) {
    return NextResponse.json({ user: null });
  }

  return NextResponse.json({ user: toPublicUser(user) });
}
