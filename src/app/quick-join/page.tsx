"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search,
  UserCheck,
  CheckCircle2,
  Loader2,
  Building2,
  Calendar,
  Clock,
  Lock,
  FileDown,
  RotateCcw,
  Sparkles,
  User,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { ProjectRow, UserAssignProjectRow } from "@/lib/supabase";
import { formatThaiDate } from "@/lib/thai";
import { checkJoinEligibility } from "@/lib/joinEligibility";
import { checkPrintEligibility } from "@/lib/printEligibility";
import { buildCertificateDataForAssignment } from "@/lib/certHelper";
import { generateCertificatePdfBytes, openPdfInNewTab } from "@/lib/pdf";
import {
  swalLoading,
  swalClose,
  swalSuccess,
  swalError,
  swalWarning,
  swalConfirm,
} from "@/lib/swal";

interface StaffOption {
  id: number;
  front_name: string;
  fname: string;
  lname: string;
  position: string;
  lposition: string;
  part: string;
}

function QuickJoinContent() {
  const searchParams = useSearchParams();
  const sharedProjectId = searchParams.get("project")
    ? Number(searchParams.get("project"))
    : null;

  // Step 1: Smart Search staff
  const [staffQuery, setStaffQuery] = useState("");
  const [staffResults, setStaffResults] = useState<StaffOption[]>([]);
  const [searchingStaff, setSearchingStaff] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<StaffOption | null>(null);

  // Step 2: Projects & assignments for selected staff
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [assignmentsMap, setAssignmentsMap] = useState<Map<number, UserAssignProjectRow>>(
    new Map()
  );
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [projectFilter, setProjectFilter] = useState("");
  const [busyProjectId, setBusyProjectId] = useState<number | null>(null);

  // Debounced Smart Search for staff names
  useEffect(() => {
    const q = staffQuery.trim();
    if (!q || selectedStaff) {
      setStaffResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchingStaff(true);
      try {
        const res = await fetch(
          `/api/internal-join/staff?q=${encodeURIComponent(q)}`
        );
        const json = (await res.json()) as { staff?: StaffOption[] };
        setStaffResults(json.staff || []);
      } catch {
        setStaffResults([]);
      } finally {
        setSearchingStaff(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [staffQuery, selectedStaff]);

  const loadProjectsForStaff = async (staffId: number) => {
    setLoadingProjects(true);
    try {
      const params = new URLSearchParams({ userId: String(staffId) });
      if (sharedProjectId) params.set("projectId", String(sharedProjectId));

      const res = await fetch(`/api/internal-join/projects?${params.toString()}`);
      const json = (await res.json()) as {
        projects?: ProjectRow[];
        assignments?: UserAssignProjectRow[];
      };

      setProjects(json.projects || []);
      const map = new Map<number, UserAssignProjectRow>();
      (json.assignments || []).forEach((a) => map.set(Number(a._project_id), a));
      setAssignmentsMap(map);
    } finally {
      setLoadingProjects(false);
    }
  };

  const handleSelectStaff = (staff: StaffOption) => {
    setSelectedStaff(staff);
    setStaffResults([]);
    loadProjectsForStaff(staff.id);
  };

  const handleResetStaff = () => {
    setSelectedStaff(null);
    setStaffQuery("");
    setStaffResults([]);
    setProjects([]);
    setAssignmentsMap(new Map());
    setProjectFilter("");
  };

  const handleJoinProject = async (project: ProjectRow) => {
    if (!selectedStaff) return;
    const joinElig = checkJoinEligibility(project);
    if (!joinElig.canJoin) {
      swalWarning("หมดเขตเข้าร่วมอบรม", joinElig.reason);
      return;
    }

    const staffFullName = `${selectedStaff.front_name}${selectedStaff.fname} ${selectedStaff.lname}`.trim();
    const ok = await swalConfirm({
      title: "ยืนยันการเข้าร่วมโครงการอบรม?",
      text: `${staffFullName} เข้าร่วม "${project._project_name}"`,
      confirmText: "ยืนยันเข้าร่วมอบรม",
      cancelText: "ยกเลิก",
    });
    if (!ok) return;

    setBusyProjectId(project.id);
    swalLoading("กำลังบันทึกการเข้าร่วมอบรม...", project._project_name);
    try {
      const res = await fetch("/api/internal-join/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedStaff.id,
          projectId: project.id,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        alreadyJoined?: boolean;
        message?: string;
        data?: UserAssignProjectRow;
      };

      if (!res.ok || !json.ok) {
        swalError("ไม่สามารถเข้าร่วมอบรมได้", json.message || "เกิดข้อผิดพลาด");
        return;
      }

      if (json.data) {
        setAssignmentsMap((prev) => {
          const next = new Map(prev);
          next.set(project.id, json.data as UserAssignProjectRow);
          return next;
        });
      }

      swalSuccess(
        json.alreadyJoined ? "ท่านเข้าร่วมโครงการนี้ไว้แล้ว" : "เข้าร่วมอบรมเรียบร้อยแล้ว",
        json.message
      );
    } catch (err) {
      swalError(
        "เชื่อมต่อไม่สำเร็จ",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setBusyProjectId(null);
    }
  };

  const handlePrintCert = async (project: ProjectRow) => {
    const assign = assignmentsMap.get(project.id);
    if (!assign) return;
    const elig = checkPrintEligibility(project);
    if (!elig.canPrint) {
      swalWarning("ยังไม่ถึงกำหนดพิมพ์", elig.reason);
      return;
    }

    setBusyProjectId(project.id);
    swalLoading("กำลังสร้างใบประกาศนียบัตร PDF...", "กรุณารอสักครู่");
    try {
      const certData = await buildCertificateDataForAssignment(assign, project);
      const bytes = await generateCertificatePdfBytes([certData]);
      swalClose();
      openPdfInNewTab(bytes, `e-cert-${assign._verify_code || assign.id}.pdf`);
    } catch (err) {
      swalError(
        "ไม่สามารถสร้างไฟล์ PDF ได้",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setBusyProjectId(null);
    }
  };

  const filteredProjects = useMemo(() => {
    const q = projectFilter.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        (p._project_name || "").toLowerCase().includes(q) ||
        (p._training_location || "").toLowerCase().includes(q)
    );
  }, [projects, projectFilter]);

  return (
    <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 sm:py-10 space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-xl shadow-sm border border-gdms-line overflow-hidden">
        <div className="bg-gdms-navy800 px-6 py-4 border-b-2 border-gdms-gold flex items-center gap-4">
          <img
            src="/logo.jpg"
            alt="โลโก้ระบบ e-Certificate"
            className="w-14 h-14 rounded-full object-contain bg-white p-1 ring-2 ring-gdms-gold/70 shrink-0"
          />
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-gdms-goldSoft shrink-0" />
              เข้าร่วมโครงการอบรมด่วน (สำหรับเจ้าหน้าที่ภายในหน่วยงาน)
            </h1>
            <p className="text-xs sm:text-sm text-gdms-goldSoft/90 mt-0.5">
              ไม่ต้องล็อกอิน — เพียงพิมพ์ค้นหาและเลือกรายชื่อของท่าน แล้วเลือกโครงการอบรมที่เข้าร่วม
            </p>
          </div>
        </div>

        {/* STEP 1: Smart Search Staff */}
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-gdms-navy800 text-gdms-goldSoft text-xs font-bold flex items-center justify-center">
                1
              </span>
              <h2 className="text-sm sm:text-base font-bold text-gdms-navy800">
                ค้นหาและเลือกรายชื่อของท่าน (Smart Search)
              </h2>
            </div>
            {selectedStaff && (
              <button
                type="button"
                onClick={handleResetStaff}
                className="inline-flex items-center gap-1 text-xs font-semibold text-gdms-navy700 hover:text-gdms-navy900 px-2.5 py-1 rounded-lg bg-gdms-navy50 border border-gdms-line transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                เปลี่ยนรายชื่อ
              </button>
            )}
          </div>

          {selectedStaff ? (
            <div className="p-4 rounded-xl bg-emerald-50 border-2 border-emerald-500 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-emerald-700">
                    เลือกรายชื่อผู้ใช้งานแล้ว
                  </div>
                  <div className="font-bold text-base text-gdms-navy900">
                    {selectedStaff.front_name}
                    {selectedStaff.fname} {selectedStaff.lname}
                  </div>
                  <div className="text-xs text-gdms-muted flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                    {(selectedStaff.position || selectedStaff.lposition) && (
                      <span>
                        {selectedStaff.position} {selectedStaff.lposition}
                      </span>
                    )}
                    {selectedStaff.part && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3 h-3" />
                        {selectedStaff.part}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-gdms-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={staffQuery}
                  onChange={(e) => setStaffQuery(e.target.value)}
                  placeholder="พิมพ์ชื่อ, นามสกุล, หรือฝ่าย/กลุ่มงาน เพื่อค้นหารายชื่อของท่าน..."
                  autoFocus
                  className="w-full pl-10 pr-10 py-3 rounded-xl border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600 text-sm"
                />
                {searchingStaff && (
                  <Loader2 className="w-4 h-4 animate-spin text-gdms-navy800 absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}
              </div>

              {staffQuery.trim().length > 0 && !searchingStaff && staffResults.length === 0 && (
                <div className="text-xs text-gdms-muted bg-gdms-bg border border-gdms-line rounded-lg px-4 py-3 text-center">
                  ไม่พบรายชื่อเจ้าหน้าที่ที่ตรงกับ &ldquo;{staffQuery}&rdquo; กรุณาตรวจสอบตัวสะกด
                </div>
              )}

              {staffResults.length > 0 && (
                <div className="border border-gdms-line rounded-xl divide-y divide-gdms-line/60 overflow-hidden bg-white shadow-sm max-h-72 overflow-y-auto">
                  {staffResults.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleSelectStaff(st)}
                      className="w-full text-left px-4 py-3 hover:bg-gdms-navy50 transition flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-bold text-sm text-gdms-navy800">
                          {st.front_name}
                          {st.fname} {st.lname}
                        </div>
                        <div className="text-xs text-gdms-muted mt-0.5">
                          {[st.position, st.lposition].filter(Boolean).join(" ")}
                          {st.part ? ` • ${st.part}` : ""}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-gdms-navy700 bg-gdms-navy100 px-2.5 py-1 rounded-md shrink-0">
                        เลือกรายชื่อนี้
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* STEP 2: Choose Training Project (Visible after selecting staff) */}
      {selectedStaff && (
        <div className="bg-white rounded-xl shadow-sm border border-gdms-line overflow-hidden">
          <div className="px-6 py-4 bg-gdms-navy50 border-b border-gdms-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-gdms-navy800 text-gdms-goldSoft text-xs font-bold flex items-center justify-center">
                2
              </span>
              <h2 className="text-sm sm:text-base font-bold text-gdms-navy800">
                เลือกโครงการอบรมที่ต้องการเข้าร่วม
              </h2>
            </div>

            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-gdms-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                placeholder="กรองชื่อโครงการ..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-gdms-line bg-white text-xs focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
              />
            </div>
          </div>

          {loadingProjects ? (
            <div className="p-10 text-center text-gdms-muted flex items-center justify-center gap-2 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-gdms-navy800" />
              กำลังโหลดรายการโครงการอบรม...
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="p-10 text-center text-gdms-muted text-sm">
              ไม่พบโครงการอบรมที่ตรงกับคำค้นหา
            </div>
          ) : (
            <div className="divide-y divide-gdms-line/60">
              {filteredProjects.map((p) => {
                const isShared = sharedProjectId === Number(p.id);
                const joinedAssign = assignmentsMap.get(Number(p.id));
                const joinElig = checkJoinEligibility(p);
                const printElig = checkPrintEligibility(p);
                const isBusy = busyProjectId === p.id;

                return (
                  <div
                    key={p.id}
                    className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition ${
                      isShared
                        ? "bg-amber-50/60 border-l-4 border-gdms-gold"
                        : "hover:bg-gdms-navy50/40"
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isShared && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gdms-gold text-white text-[10px] font-bold">
                            โครงการที่แชร์มา
                          </span>
                        )}
                        {joinedAssign && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            เข้าร่วมแล้ว
                          </span>
                        )}
                      </div>

                      <h3 className="font-bold text-gdms-navy800 text-sm sm:text-base">
                        {p._project_name}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gdms-muted">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {formatThaiDate(p._date_start_training)}
                          {p._time_end ? ` (สิ้นสุด ${p._time_end} น.)` : ""}
                        </span>
                        {Number(p._idp_count_hours || 0) > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {p._idp_count_hours} ชั่วโมง
                          </span>
                        )}
                        {p._training_location && <span>สถานที่: {p._training_location}</span>}
                      </div>

                      {!joinedAssign && !joinElig.canJoin && (
                        <div className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded mt-1">
                          <Lock className="w-3 h-3" />
                          {joinElig.reason}
                        </div>
                      )}
                      {joinedAssign && !printElig.canPrint && (
                        <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                          {printElig.reason}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      {joinedAssign ? (
                        <button
                          type="button"
                          onClick={() => handlePrintCert(p)}
                          disabled={isBusy || !printElig.canPrint}
                          title={!printElig.canPrint ? printElig.reason : "พิมพ์ใบประกาศ PDF"}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {isBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <FileDown className="w-4 h-4" />
                          )}
                          {printElig.canPrint ? "พิมพ์ใบประกาศ PDF" : "รอเวลาสิ้นสุดอบรม"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleJoinProject(p)}
                          disabled={isBusy || !joinElig.canJoin}
                          title={!joinElig.canJoin ? joinElig.reason : "กดเข้าร่วมอบรม"}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-gdms-navy800 hover:bg-gdms-navy900 text-white rounded-lg text-xs font-semibold transition border-b-2 border-gdms-gold disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {isBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : joinElig.canJoin ? (
                            <UserCheck className="w-4 h-4 text-gdms-goldSoft" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                          {joinElig.canJoin ? "กดเข้าร่วมอบรม" : "หมดเขตเข้าร่วม"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </main>
  );
}

export default function QuickJoinPage() {
  return (
    <div className="min-h-screen flex flex-col bg-gdms-bg">
      <Navbar mode="public" />
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center p-12 text-gdms-muted">
            <Loader2 className="w-6 h-6 animate-spin mr-2 text-gdms-navy800" />
            กำลังโหลด...
          </div>
        }
      >
        <QuickJoinContent />
      </Suspense>
    </div>
  );
}
