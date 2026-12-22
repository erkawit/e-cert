"use client";

import { useEffect, useState } from "react";
import { FileDown, UserCheck, Printer, Loader2, Users, Award, Lock } from "lucide-react";
import {
  supabase,
  ProjectRow,
  UserRow,
  UserAssignProjectRow,
  LookupRow,
  CertTemplateRow,
  SignatureRow,
} from "@/lib/supabase";
import { buildCertificateDataForAssignment } from "@/lib/certHelper";
import { generateCertificatePdfBytes, openPdfInNewTab } from "@/lib/pdf";
import { formatThaiDate } from "@/lib/thai";
import { checkPrintEligibility } from "@/lib/printEligibility";
import { checkJoinEligibility } from "@/lib/joinEligibility";
import {
  getCertTypeDisplayLabel,
  getCertTypeOption,
  isManualAddAllowed,
  isRecipientsOnlyProject,
  isTrainingCert,
} from "@/lib/certTypes";
import {
  swalLoading,
  swalClose,
  swalSuccess,
  swalError,
  swalWarning,
} from "@/lib/swal";

interface Props {
  user: UserRow;
}

export function TrainingListTab({ user }: Props) {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [myAssignments, setMyAssignments] = useState<Map<number, UserAssignProjectRow>>(new Map());
  const [parts, setParts] = useState<LookupRow[]>([]);
  const [frontNames, setFrontNames] = useState<LookupRow[]>([]);
  const [positions, setPositions] = useState<LookupRow[]>([]);
  const [lpositions, setLpositions] = useState<LookupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [selectedPart, setSelectedPart] = useState<string>("all");
  const [viewFilter, setViewFilter] = useState<"all" | "mine">("all");

  const isAdmin = String(user._authentication_level) === "1";

  const loadData = async (silent = false) => {
    setLoading(true);
    if (!silent) {
      swalLoading("กำลังโหลดรายการโครงการอบรม...", "กรุณารอสักครู่");
    }
    try {
      const [projRes, assignRes, partRes, fnRes, posRes, lposRes] = await Promise.all([
        supabase.from("_project").select("*").order("id", { ascending: false }),
        supabase.from("_user_assign_project").select("*").eq("_user_id", String(user.id)),
        supabase.from("_part").select("*").eq("_use", "1"),
        supabase.from("_front_name").select("*"),
        supabase.from("_position").select("*"),
        supabase.from("_lposition").select("*"),
      ]);

      setProjects((projRes.data as ProjectRow[]) || []);
      const map = new Map<number, UserAssignProjectRow>();
      ((assignRes.data as UserAssignProjectRow[]) || []).forEach((a) => {
        map.set(a._project_id, a);
      });
      setMyAssignments(map);
      setParts((partRes.data as LookupRow[]) || []);
      setFrontNames((fnRes.data as LookupRow[]) || []);
      setPositions((posRes.data as LookupRow[]) || []);
      setLpositions((lposRes.data as LookupRow[]) || []);
    } finally {
      setLoading(false);
      if (!silent) swalClose();
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const handleJoin = async (project: ProjectRow) => {
    if (isManualAddAllowed(project) || isRecipientsOnlyProject(project)) {
      swalWarning(
        "ไม่เปิดให้ลงทะเบียนเข้าร่วมเอง",
        "โครงการนี้กำหนดให้ผู้สร้างโครงการเป็นผู้เพิ่มรายชื่อผู้ได้รับใบประกาศด้วยตนเอง"
      );
      return;
    }
    const joinElig = checkJoinEligibility(project);
    if (!joinElig.canJoin) {
      swalWarning("หมดเขตเข้าร่วมอบรม", joinElig.reason);
      return;
    }
    setBusyId(project.id);
    swalLoading("กำลังลงทะเบียนเข้าร่วมอบรม...", project._project_name);
    try {
      const fn = frontNames.find((f) => String(f.id) === String(user._front_name))?._front_name || "";
      const pos = positions.find((p) => String(p.id) === String(user._position))?._position || "";
      const lpos = lpositions.find((l) => String(l.id) === String(user._lposition))?._lposition || "";
      const prt = parts.find((pt) => String(pt.id) === String(user._part))?._part || "";

      const { error } = await supabase.from("_user_assign_project").insert({
        _project_id: project.id,
        _user_id: String(user.id),
        _front_name: fn,
        _fname: user._fname,
        _lname: user._lname,
        _position: pos,
        _lposition: lpos,
        _part: prt,
      });

      if (error) {
        swalError("ไม่สามารถเข้าร่วมอบรมได้", error.message);
        return;
      }
      await loadData(true);
      swalSuccess("เข้าร่วมอบรมสำเร็จ", `บันทึกข้อมูลการเข้าร่วม "${project._project_name}" เรียบร้อยแล้ว`);
    } finally {
      setBusyId(null);
    }
  };

  const handlePrintMine = async (project: ProjectRow) => {
    const assign = myAssignments.get(project.id);
    if (!assign) return;
    const elig = checkPrintEligibility(project);
    if (!elig.canPrint) {
      swalWarning("ยังไม่ถึงกำหนดพิมพ์", elig.reason);
      return;
    }
    setBusyId(project.id);
    swalLoading("กำลังสร้างใบประกาศนียบัตร PDF...", "กรุณารอสักครู่");
    try {
      const certData = await buildCertificateDataForAssignment(assign, project);
      const bytes = await generateCertificatePdfBytes([certData]);
      swalClose();
      openPdfInNewTab(bytes, `cert-${project.id}-${user.id}.pdf`);
    } catch (err) {
      swalError("สร้าง PDF ไม่สำเร็จ", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handlePrintAllForProject = async (project: ProjectRow) => {
    const elig = checkPrintEligibility(project);
    if (!elig.canPrint) {
      swalWarning("ยังไม่ถึงกำหนดพิมพ์", elig.reason);
      return;
    }
    setBusyId(project.id);
    swalLoading("กำลังสร้างใบประกาศทั้งโครงการ...", "กรุณารอสักครู่");
    try {
      let query = supabase
        .from("_user_assign_project")
        .select("*")
        .eq("_project_id", project.id);

      if (selectedPart !== "all") {
        query = query.eq("_part", selectedPart);
      }

      const { data: assigns } = await query;
      if (!assigns || assigns.length === 0) {
        swalWarning("ไม่พบข้อมูล", "ไม่พบผู้เข้าร่วมอบรมในเงื่อนไขที่เลือก");
        return;
      }

      const [tplRes, sigRes] = await Promise.all([
        supabase.from("_cert_template").select("*"),
        supabase.from("_signature").select("*"),
      ]);
      const tplMap = new Map<number, CertTemplateRow>();
      (tplRes.data || []).forEach((t) => tplMap.set(t.id, t as CertTemplateRow));
      const sigMap = new Map<number, SignatureRow>();
      (sigRes.data || []).forEach((s) => sigMap.set(s.id, s as SignatureRow));

      const items = await Promise.all(
        (assigns as UserAssignProjectRow[]).map((a) =>
          buildCertificateDataForAssignment(a, project, tplMap, sigMap)
        )
      );

      const bytes = await generateCertificatePdfBytes(items);
      swalClose();
      openPdfInNewTab(bytes, `cert-project-${project.id}.pdf`);
    } catch (err) {
      swalError("สร้าง PDF ไม่สำเร็จ", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading && projects.length === 0) {
    return null;
  }

  // Enforce recipients-only visibility:
  // Non-recipients (who are also not admin and not the project creator) cannot see recipients-only projects.
  const visibleProjects = projects.filter((p) => {
    const joined = myAssignments.has(p.id);
    if (isRecipientsOnlyProject(p)) {
      const isOwner = String(p._user_create) === String(user.id);
      if (!joined && !isAdmin && !isOwner) return false;
    }
    if (viewFilter === "mine" && !joined) return false;
    return true;
  });

  const myCertCount = projects.filter((p) => myAssignments.has(p.id)).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-xl border border-gdms-line shadow-sm overflow-hidden">
        <div className="bg-gdms-navy800 text-white px-5 py-4 border-b-2 border-gdms-gold w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-wide">
              รายการโครงการและใบประกาศ ({visibleProjects.length} รายการ)
            </h2>
            <p className="text-xs text-gdms-goldSoft">
              เข้าร่วมโครงการอบรม หรือย้อนกลับมาพิมพ์ใบประกาศนียบัตร / เกียรติคุณที่คุณได้รับได้ตลอดเวลา
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <div className="inline-flex rounded-lg bg-white/10 p-0.5 border border-white/20">
              <button
                type="button"
                onClick={() => setViewFilter("all")}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                  viewFilter === "all"
                    ? "bg-white text-gdms-navy800 shadow-xs"
                    : "text-white/90 hover:text-white"
                }`}
              >
                ทั้งหมด
              </button>
              <button
                type="button"
                onClick={() => setViewFilter("mine")}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                  viewFilter === "mine"
                    ? "bg-gdms-gold text-white shadow-xs"
                    : "text-white/90 hover:text-white"
                }`}
              >
                ใบประกาศของฉัน ({myCertCount})
              </button>
            </div>

            {isAdmin && (
              <div className="flex items-center gap-2 text-sm">
                <Users className="w-4 h-4 text-gdms-goldSoft shrink-0" />
                <span className="text-xs text-white/90 shrink-0">พิมพ์ทั้งโครงการตามฝ่าย:</span>
                <select
                  value={selectedPart}
                  onChange={(e) => setSelectedPart(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-gdms-gold/50 text-xs bg-white text-gdms-ink font-medium"
                >
                  <option value="all">ทุกฝ่าย/กลุ่มงาน</option>
                  {parts.map((pt) => (
                    <option key={pt.id} value={pt._part}>
                      {pt._part}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gdms-line shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gdms-navy50 text-gdms-navy800 font-semibold border-b border-gdms-line">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">ชื่อโครงการอบรม</th>
                <th className="px-4 py-3">วันที่อบรม</th>
                <th className="px-4 py-3">ชั่วโมง IDP</th>
                <th className="px-4 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gdms-line/60">
              {visibleProjects.map((p, idx) => {
                const joined = myAssignments.has(p.id);
                const isBusy = busyId === p.id;
                const elig = checkPrintEligibility(p);
                const joinElig = checkJoinEligibility(p);
                const canUserPrint = elig.canPrint;
                const recipientsOnly = isRecipientsOnlyProject(p);
                const manualAddOnly = isManualAddAllowed(p);
                return (
                  <tr key={p.id} className="hover:bg-gdms-navy50/50 transition">
                    <td className="px-4 py-3 text-gdms-muted">{idx + 1}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-gdms-ink">{p._project_name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${getCertTypeOption(p._cert_type).badgeClass}`}
                        >
                          <Award className="w-3 h-3" />
                          {getCertTypeDisplayLabel(p)}
                        </span>
                        {recipientsOnly && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200">
                            <Lock className="w-3 h-3" /> เฉพาะผู้ได้รับใบประกาศ
                          </span>
                        )}
                      </div>
                      {p._training_location && (
                        <div className="text-xs text-gdms-muted mt-0.5">{p._training_location}</div>
                      )}
                      {joined && !canUserPrint && (
                        <div className="text-[11px] text-amber-700 font-medium mt-0.5">{elig.reason}</div>
                      )}
                      {!joined && !recipientsOnly && !joinElig.canJoin && (
                        <div className="text-[11px] text-slate-500 font-medium mt-0.5">{joinElig.reason}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gdms-muted whitespace-nowrap">
                      <div>{formatThaiDate(p._date_start_training)}</div>
                      {isTrainingCert(p) && p._time_end && (
                        <div className="text-[11px] text-gdms-muted/80">
                          สิ้นสุด {p._time_end} น.
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gdms-muted">
                      {Number(p._idp_count_hours || 0) > 0 ? `${p._idp_count_hours} ชม.` : "-"}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {joined ? (
                        <button
                          onClick={() => handlePrintMine(p)}
                          disabled={isBusy || !canUserPrint}
                          title={!canUserPrint ? elig.reason : "พิมพ์ใบประกาศ"}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                          {canUserPrint ? "พิมพ์ใบประกาศ" : "ยังไม่ถึงกำหนดพิมพ์"}
                        </button>
                      ) : recipientsOnly ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 text-xs font-medium">
                          <Lock className="w-3 h-3" /> กำหนดรายชื่อโดยผู้สร้าง
                        </span>
                      ) : (
                        <button
                          onClick={() => handleJoin(p)}
                          disabled={isBusy || !joinElig.canJoin || manualAddOnly}
                          title={
                            manualAddOnly
                              ? "โครงการนี้กำหนดให้ผู้สร้างโครงการเพิ่มรายชื่อผู้ได้รับใบประกาศด้วยตนเอง"
                              : !joinElig.canJoin
                                ? joinElig.reason
                                : "เข้าร่วมอบรม"
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gdms-navy800 hover:bg-gdms-navy900 text-white rounded-lg text-xs font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed border-b border-gdms-gold"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5 text-gdms-goldSoft" />}
                          {manualAddOnly
                            ? "เข้าร่วมอบรม"
                            : joinElig.canJoin
                              ? "เข้าร่วมอบรม"
                              : "หมดเขตเข้าร่วม"}
                        </button>
                      )}

                      {isAdmin && (
                        <button
                          onClick={() => handlePrintAllForProject(p)}
                          disabled={isBusy || !canUserPrint}
                          title={!canUserPrint ? elig.reason : "พิมพ์ทั้งหมด"}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gdms-gold hover:bg-[#a38232] text-white rounded-lg text-xs font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          พิมพ์ทั้งหมด
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
