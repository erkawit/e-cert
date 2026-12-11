"use client";

import { useEffect, useState } from "react";
import { FileDown, UserCheck, Printer, Loader2, Users } from "lucide-react";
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

  const isAdmin = String(user._authentication_level) === "1";

  const loadData = async () => {
    setLoading(true);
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
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const handleJoin = async (project: ProjectRow) => {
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
      await loadData();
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

  if (loading) {
    return (
      <div className="p-12 text-center text-gdms-muted flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-gdms-navy800" /> กำลังโหลดรายการโครงการอบรม...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-xl border border-gdms-line shadow-sm overflow-hidden">
        <div className="bg-gdms-navy800 text-white px-5 py-4 border-b-2 border-gdms-gold w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-wide">
              รายการโครงการอบรมทั้งหมด ({projects.length} โครงการ)
            </h2>
            <p className="text-xs text-gdms-goldSoft">
              เข้าร่วมโครงการและพิมพ์หนังสือรับรองการอบรมอิเล็กทรอนิกส์ของคุณ
            </p>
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
              {projects.map((p, idx) => {
                const joined = myAssignments.has(p.id);
                const isBusy = busyId === p.id;
                const elig = checkPrintEligibility(p);
                const joinElig = checkJoinEligibility(p);
                const canUserPrint = elig.canPrint;
                return (
                  <tr key={p.id} className="hover:bg-gdms-navy50/50 transition">
                    <td className="px-4 py-3 text-gdms-muted">{idx + 1}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-gdms-ink">{p._project_name}</div>
                      <div className="text-xs text-gdms-muted">{p._training_location}</div>
                      {joined && !canUserPrint && (
                        <div className="text-[11px] text-amber-700 font-medium mt-0.5">{elig.reason}</div>
                      )}
                      {!joined && !joinElig.canJoin && (
                        <div className="text-[11px] text-slate-500 font-medium mt-0.5">{joinElig.reason}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gdms-muted whitespace-nowrap">
                      <div>{formatThaiDate(p._date_start_training)}</div>
                      {p._time_end && (
                        <div className="text-[11px] text-gdms-muted/80">
                          สิ้นสุด {p._time_end} น.
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gdms-muted">{p._idp_count_hours || "0"} ชม.</td>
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
                      ) : (
                        <button
                          onClick={() => handleJoin(p)}
                          disabled={isBusy || !joinElig.canJoin}
                          title={!joinElig.canJoin ? joinElig.reason : "เข้าร่วมอบรม"}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gdms-navy800 hover:bg-gdms-navy900 text-white rounded-lg text-xs font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed border-b border-gdms-gold"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5 text-gdms-goldSoft" />}
                          {joinElig.canJoin ? "เข้าร่วมอบรม" : "หมดเขตเข้าร่วม"}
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
