"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Swal from "sweetalert2";
import { Search, UserPlus, FileDown, Loader2, CheckCircle2, Lock, LogIn } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { supabase, ProjectRow, LookupRow, UserAssignProjectRow } from "@/lib/supabase";
import { buildCertificateDataForAssignment } from "@/lib/certHelper";
import { generateCertificatePdfBytes, openPdfInNewTab } from "@/lib/pdf";
import { formatThaiDate } from "@/lib/thai";
import { checkPrintEligibility } from "@/lib/printEligibility";
import { checkJoinEligibility } from "@/lib/joinEligibility";
import { swalLoading, swalClose, swalError, swalWarning, swalToast } from "@/lib/swal";

export default function RequestAssignPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [frontNames, setFrontNames] = useState<LookupRow[]>([]);
  const [positions, setPositions] = useState<LookupRow[]>([]);
  const [lpositions, setLpositions] = useState<LookupRow[]>([]);
  const [parts, setParts] = useState<LookupRow[]>([]);

  const [selectedProject, setSelectedProject] = useState<ProjectRow | null>(null);
  const [frontName, setFrontName] = useState("");
  const [fname, setFname] = useState("");
  const [lname, setLname] = useState("");
  const [position, setPosition] = useState("");
  const [lposition, setLposition] = useState("");
  const [part, setPart] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [createdAssignment, setCreatedAssignment] = useState<UserAssignProjectRow | null>(null);

  const loadPublishedProjects = async (searchTerm = "") => {
    setLoading(true);
    swalLoading("กำลังโหลดรายการโครงการอบรม...", "กรุณารอสักครู่");
    try {
      let req = supabase
        .from("_project")
        .select("*")
        .eq("_status_publish", "1")
        .order("id", { ascending: false })
        .limit(50);

      if (searchTerm.trim()) {
        req = req.ilike("_project_name", `%${searchTerm.trim()}%`);
      }

      const { data } = await req;
      const visible = ((data as ProjectRow[]) || []).filter(
        (p) =>
          String(p._recipients_only || "0") !== "1" &&
          String(p._allow_manual_add || "0") !== "1"
      );
      setProjects(visible);
    } finally {
      setLoading(false);
      swalClose();
    }
  };

  useEffect(() => {
    loadPublishedProjects();
    Promise.all([
      supabase.from("_front_name").select("*").eq("_use", "1"),
      supabase.from("_position").select("*").eq("_use", "1"),
      supabase.from("_lposition").select("*").eq("_use", "1"),
      supabase.from("_part").select("*").eq("_use", "1"),
    ]).then(([fn, pos, lpos, prt]) => {
      setFrontNames((fn.data as LookupRow[]) || []);
      setPositions((pos.data as LookupRow[]) || []);
      setLpositions((lpos.data as LookupRow[]) || []);
      setParts((prt.data as LookupRow[]) || []);
    });
  }, []);

  const handleSubmitJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !fname.trim() || !lname.trim()) {
      swalWarning("ข้อมูลไม่ครบถ้วน", "กรุณากรอกชื่อและนามสกุลให้ครบถ้วน");
      return;
    }

    const joinElig = checkJoinEligibility(selectedProject);
    if (!joinElig.canJoin) {
      swalWarning("หมดเขตเข้าร่วมอบรม", joinElig.reason);
      return;
    }

    setSubmitting(true);
    swalLoading("กำลังตรวจสอบและบันทึกการเข้าร่วมอบรม...", "กรุณารอสักครู่");
    try {
      const res = await fetch("/api/public/join-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: selectedProject.id,
          frontName,
          fname: fname.trim(),
          lname: lname.trim(),
          position,
          lposition,
          part,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        code?: string;
        message?: string;
        data?: UserAssignProjectRow;
      };

      if (!res.ok || !json.ok) {
        if (json.code === "STAFF_MUST_LOGIN") {
          const confirm = await Swal.fire({
            icon: "warning",
            title: "หน้านี้สำหรับบุคคลภายนอกเท่านั้น",
            text: json.message,
            showCancelButton: true,
            confirmButtonText: "ไปหน้าเข้าสู่ระบบ",
            cancelButtonText: "ปิด",
            confirmButtonColor: "#0b2a5b",
            cancelButtonColor: "#64748b",
            iconColor: "#b8963e",
            customClass: {
              popup: "rounded-xl border border-[#dbe2ec] shadow-xl",
              title: "!text-[#0b2a5b] !text-lg !font-bold",
            },
          });
          if (confirm.isConfirmed) {
            router.push("/");
          }
          return;
        }

        if (json.code === "REGISTRATION_CLOSED" || json.code === "EXTERNAL_NOT_ALLOWED") {
          swalWarning("ไม่สามารถเข้าร่วมอบรมได้", json.message);
          return;
        }

        swalError("บันทึกไม่สำเร็จ", json.message || "เกิดข้อผิดพลาดในการบันทึก");
        return;
      }

      swalClose();
      swalToast("success", "ลงทะเบียนเข้าร่วมอบรมเรียบร้อยแล้ว");
      setCreatedAssignment(json.data as UserAssignProjectRow);
    } catch (err) {
      swalError(
        "เชื่อมต่อไม่สำเร็จ",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintNow = async () => {
    if (!createdAssignment || !selectedProject) return;
    const elig = checkPrintEligibility(selectedProject);
    if (!elig.canPrint) {
      swalWarning("ยังไม่ถึงกำหนดพิมพ์", elig.reason);
      return;
    }
    swalLoading("กำลังสร้างใบประกาศนียบัตร PDF...", "กรุณารอสักครู่");
    try {
      const certData = await buildCertificateDataForAssignment(
        createdAssignment,
        selectedProject
      );
      const bytes = await generateCertificatePdfBytes([certData]);
      swalClose();
      openPdfInNewTab(bytes, `certificate-${createdAssignment.id}.pdf`);
    } catch (err) {
      swalError("สร้างไฟล์ PDF ไม่สำเร็จ", err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-gdms-bg">
      <Navbar mode="public" />

      <main className="flex-1 w-full max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 sm:py-10">
        <div className="bg-white rounded-xl shadow-sm border border-gdms-line overflow-hidden mb-6">
          <div className="bg-gdms-navy800 px-6 py-4 border-b-2 border-gdms-gold flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src="/logo.jpg"
                alt="โลโก้ระบบ e-Certificate"
                className="w-12 h-12 rounded-full object-contain bg-white p-1 ring-2 ring-gdms-gold/70 shrink-0"
              />
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-white">
                  ลงทะเบียนเข้าร่วมโครงการอบรม (สำหรับบุคคลภายนอก)
                </h1>
                <p className="text-xs sm:text-sm text-gdms-goldSoft/90 mt-0.5">
                  เปิดรับลงทะเบียนไม่เกินวันที่ 30 กันยายน ของปีงบประมาณที่จัดอบรม
                </p>
              </div>
            </div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition shrink-0 self-start sm:self-center border border-gdms-gold/50"
            >
              <LogIn className="w-4 h-4 text-gdms-goldSoft" />
              เจ้าหน้าที่เข้าสู่ระบบที่นี่
            </Link>
          </div>

          <div className="px-6 pt-4">
            <div className="text-xs text-gdms-navy800 bg-gdms-navy50 border border-gdms-line rounded-lg px-3.5 py-2.5">
              <strong>หมายเหตุ:</strong> หน้านี้สำหรับ <strong>บุคคลภายนอกเท่านั้น</strong> หากท่านเป็นเจ้าหน้าที่ของหน่วยงาน กรุณาเข้าสู่ระบบด้วยชื่อผู้ใช้งาน (Username) ก่อนกดเข้าร่วมอบรม
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadPublishedProjects(query);
            }}
            className="p-6 pt-4 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อโครงการอบรม..."
              className="flex-1 px-4 py-2.5 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600 text-sm"
            />
            <button
              type="submit"
              className="px-6 py-2.5 bg-gdms-navy800 hover:bg-gdms-navy900 text-white font-semibold rounded-lg transition flex items-center justify-center gap-2 text-sm border-b-2 border-gdms-gold"
            >
              <Search className="w-4 h-4 text-gdms-goldSoft" />
              ค้นหาโครงการ
            </button>
          </form>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gdms-line overflow-hidden">
          {loading ? null : projects.length === 0 ? (
            <div className="p-8 text-center text-gdms-muted text-sm">ไม่พบโครงการอบรมที่เผยแพร่</div>
          ) : (
            <div className="divide-y divide-gdms-line/60">
              {projects.map((p) => {
                const joinElig = checkJoinEligibility(p);
                return (
                  <div
                    key={p.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-gdms-navy50/50 transition"
                  >
                    <div>
                      <h3 className="font-semibold text-gdms-navy800">{p._project_name}</h3>
                      <p className="text-xs text-gdms-muted mt-1">
                        สถานที่: {p._training_location || "-"} | วันที่:{" "}
                        {formatThaiDate(p._date_start_training)} | ชั่วโมง IDP:{" "}
                        {p._idp_count_hours || "0"} ชม.
                      </p>
                      {!joinElig.canJoin ? (
                        <div className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded mt-1.5">
                          <Lock className="w-3 h-3" />
                          {joinElig.reason}
                        </div>
                      ) : joinElig.deadlineText ? (
                        <div className="text-[11px] text-emerald-700 mt-1">
                          เปิดลงทะเบียนถึงวันที่ {joinElig.deadlineText}
                        </div>
                      ) : null}
                    </div>
                    <button
                      onClick={() => {
                        if (!joinElig.canJoin) {
                          swalWarning("หมดเขตเข้าร่วมอบรม", joinElig.reason);
                          return;
                        }
                        setSelectedProject(p);
                        setCreatedAssignment(null);
                      }}
                      disabled={!joinElig.canJoin}
                      title={!joinElig.canJoin ? joinElig.reason : "ลงทะเบียนเข้าร่วมอบรม (บุคคลภายนอก)"}
                      className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 bg-gdms-navy800 hover:bg-gdms-navy900 text-white rounded-lg text-xs font-semibold transition border-b-2 border-gdms-gold disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {joinElig.canJoin ? (
                        <>
                          <UserPlus className="w-4 h-4 text-gdms-goldSoft" />
                          เข้าร่วมอบรม
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          หมดเขตเข้าร่วม
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Modal for Joining Project */}
      {selectedProject && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-1">ลงทะเบียนเข้าร่วมอบรม</h2>
            <p className="text-xs text-slate-500 mb-4">{selectedProject._project_name}</p>

            {createdAssignment ? (
              (() => {
                const elig = checkPrintEligibility(selectedProject);
                return (
                  <div className="space-y-4 text-center py-4">
                    <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
                    <p className="font-semibold text-gdms-navy800">
                      ลงทะเบียนเข้าร่วมอบรมเรียบร้อยแล้ว
                    </p>
                    {!elig.canPrint && (
                      <div className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        {elig.reason}
                      </div>
                    )}
                    <div className="flex justify-center gap-3">
                      <button
                        onClick={handlePrintNow}
                        disabled={!elig.canPrint}
                        title={!elig.canPrint ? elig.reason : "พิมพ์ใบประกาศ PDF"}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <FileDown className="w-4 h-4" />
                        {elig.canPrint ? "พิมพ์ใบประกาศ PDF" : "รอเวลาสิ้นสุดการอบรม"}
                      </button>
                      <button
                        onClick={() => setSelectedProject(null)}
                        className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg text-sm font-medium"
                      >
                        ปิด
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <form onSubmit={handleSubmitJoin} className="space-y-3 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">คำนำหน้า</label>
                    <select
                      value={frontName}
                      onChange={(e) => setFrontName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    >
                      <option value="">-- เลือก --</option>
                      {frontNames.map((f) => (
                        <option key={f.id} value={f._front_name}>
                          {f._front_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อ *</label>
                    <input
                      type="text"
                      required
                      value={fname}
                      onChange={(e) => setFname(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">นามสกุล *</label>
                    <input
                      type="text"
                      required
                      value={lname}
                      onChange={(e) => setLname(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ตำแหน่ง</label>
                    <select
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    >
                      <option value="">-- เลือก --</option>
                      {positions.map((p) => (
                        <option key={p.id} value={p._position}>
                          {p._position}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ระดับ</label>
                    <select
                      value={lposition}
                      onChange={(e) => setLposition(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    >
                      <option value="">-- เลือก --</option>
                      {lpositions.map((lp) => (
                        <option key={lp.id} value={lp._lposition}>
                          {lp._lposition}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">กลุ่มงาน/ฝ่าย</label>
                    <select
                      value={part}
                      onChange={(e) => setPart(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    >
                      <option value="">-- เลือก --</option>
                      {parts.map((pt) => (
                        <option key={pt.id} value={pt._part}>
                          {pt._part}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setSelectedProject(null)}
                    className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-medium"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold disabled:opacity-60"
                  >
                    {submitting ? "กำลังบันทึก..." : "ยืนยันเข้าร่วม"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
