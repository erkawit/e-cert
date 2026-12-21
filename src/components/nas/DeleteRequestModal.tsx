"use client";

import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { NasEntry } from "./types";

interface DeleteRequestModalProps {
  file: NasEntry;
  defaultRequesterName?: string;
  onClose: () => void;
  onSubmitted: () => void;
}

export function DeleteRequestModal({
  file,
  defaultRequesterName = "",
  onClose,
  onSubmitted,
}: DeleteRequestModalProps) {
  const [requesterName, setRequesterName] = useState(defaultRequesterName);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!requesterName.trim() || !reason.trim()) {
      setError("กรุณากรอกชื่อผู้แจ้งและเหตุผลในการขอลบให้ครบถ้วน");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/nas/delete-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filePath: file.path,
          requesterName: requesterName.trim(),
          reason: reason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ไม่สามารถส่งคำขอได้");
        return;
      }
      onSubmitted();
    } catch {
      setError("เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-amber-50/70">
          <div className="flex items-center gap-2.5 text-amber-800 font-semibold">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
            <span>แจ้งขอลบไฟล์</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm">
            <p className="text-slate-500 text-xs mb-0.5">ไฟล์ที่ต้องการแจ้งลบ</p>
            <p className="font-medium text-slate-800 break-all">{file.name}</p>
            <p className="text-xs text-slate-400 break-all mt-0.5">{file.path}</p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              ชื่อผู้แจ้ง <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={requesterName}
              onChange={(e) => setRequesterName(e.target.value)}
              placeholder="เช่น สมชาย ใจดี (แผนกไอที)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              เหตุผลในการขอลบ <span className="text-red-500">*</span>
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="ระบุเหตุผล เช่น อัปโหลดผิดไฟล์ / มีไฟล์เวอร์ชันใหม่แล้ว"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 text-sm resize-none"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 transition"
            >
              {submitting ? "กำลังส่งคำขอ..." : "ส่งคำขอแจ้งลบ"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
