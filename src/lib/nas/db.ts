import fs from "fs";
import path from "path";
import crypto from "crypto";
import { NAS_DB_DIR, NAS_DB_PATH, NAS_ROOT } from "./config";
import { hashPassword } from "./auth";

export interface NasUser {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  role: "admin" | "user";
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PublicNasUser = Omit<NasUser, "passwordHash">;

export interface DeleteRequest {
  id: string;
  filePath: string;
  fileName: string;
  requesterName: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  adminNote?: string;
}

export interface NasDatabase {
  users: NasUser[];
  deleteRequests: DeleteRequest[];
}

function ensureStorageSeeded() {
  if (!fs.existsSync(NAS_ROOT)) {
    fs.mkdirSync(NAS_ROOT, { recursive: true });

    const sampleFolders = [
      "01_เอกสารทั่วไป",
      "02_แบบฟอร์มบริษัท",
      "03_รายงานประจำเดือน",
      "03_รายงานประจำเดือน/2026",
      "04_ไฟล์รับส่งแผนกไอที",
    ];
    for (const folder of sampleFolders) {
      fs.mkdirSync(path.join(NAS_ROOT, folder), { recursive: true });
    }

    fs.writeFileSync(
      path.join(NAS_ROOT, "01_เอกสารทั่วไป", "คู่มือการใช้งานระบบ_NAS_Web.txt"),
      "คู่มือการใช้งานระบบ NAS Web Portal (10.34.20.4)\n\n" +
        "1. ผู้ใช้งานทั่วไปสามารถเปิดดูโฟลเดอร์ ดาวน์โหลดไฟล์ และลากไฟล์มาวางเพื่ออัปโหลดได้\n" +
        "2. ผู้ใช้งานทั่วไปไม่สามารถลบไฟล์ได้ หากต้องการลบให้กดปุ่ม 'แจ้งลบไฟล์' พร้อมระบุชื่อและเหตุผล\n" +
        "3. ผู้ดูแลระบบ (Admin) จะเป็นผู้ตรวจสอบและอนุมัติการลบไฟล์\n",
      "utf8"
    );

    fs.writeFileSync(
      path.join(NAS_ROOT, "02_แบบฟอร์มบริษัท", "แบบฟอร์มขอเบิกอุปกรณ์.txt"),
      "แบบฟอร์มขอเบิกอุปกรณ์สำนักงาน / ไอที\nกรุณากรอกข้อมูลและอัปโหลดกลับเข้าโฟลเดอร์นี้",
      "utf8"
    );

    fs.writeFileSync(
      path.join(NAS_ROOT, "03_รายงานประจำเดือน", "2026", "สรุปรายงาน_Q4_2026.csv"),
      "เดือน,แผนก,สถานะ,หมายเหตุ\nตุลาคม,IT,เสร็จสิ้น,อัปเดตระบบ NAS\nพฤศจิกายน,HR,รอดำเนินการ,รวบรวมเอกสารอบรม\n",
      "utf8"
    );
  }
}

function ensureDbInitialized(): NasDatabase {
  ensureStorageSeeded();

  if (!fs.existsSync(NAS_DB_DIR)) {
    fs.mkdirSync(NAS_DB_DIR, { recursive: true });
  }

  if (!fs.existsSync(NAS_DB_PATH)) {
    const now = new Date().toISOString();
    const initialDb: NasDatabase = {
      users: [
        {
          id: crypto.randomUUID(),
          username: "admin",
          displayName: "ผู้ดูแลระบบ (Admin)",
          passwordHash: hashPassword("caogikojt02"),
          role: "admin",
          active: true,
          createdAt: now,
          updatedAt: now,
        },
      ],
      deleteRequests: [],
    };
    fs.writeFileSync(NAS_DB_PATH, JSON.stringify(initialDb, null, 2), "utf8");
    return initialDb;
  }

  const raw = fs.readFileSync(NAS_DB_PATH, "utf8");
  return JSON.parse(raw) as NasDatabase;
}

export function readDb(): NasDatabase {
  return ensureDbInitialized();
}

export function writeDb(db: NasDatabase): void {
  if (!fs.existsSync(NAS_DB_DIR)) {
    fs.mkdirSync(NAS_DB_DIR, { recursive: true });
  }
  fs.writeFileSync(NAS_DB_PATH, JSON.stringify(db, null, 2), "utf8");
}

export function toPublicUser(user: NasUser): PublicNasUser {
  const { passwordHash: _ignored, ...pub } = user;
  return pub;
}
