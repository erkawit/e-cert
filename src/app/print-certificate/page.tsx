"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  FileDown,
  Printer,
  Loader2,
  ShieldCheck,
  Copy,
  Check,
  Calendar,
  Clock,
  Filter,
  Layers,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { supabase, ProjectRow, UserAssignProjectRow, UserRow } from "@/lib/supabase";
import { buildCertificateDataForAssignment } from "@/lib/certHelper";
import {
  generateCertificatePdfBytes,
  openPdfInNewTab,
  downloadPdfFile,
} from "@/lib/pdf";
import { formatThaiDate } from "@/lib/thai";
import { formatVerifyCode } from "@/lib/verifyCode";
import { checkPrintEligibility } from "@/lib/printEligibility";
import {
  swalLoading,
  swalClose,
  swalError,
  swalWarning,
  swalToast,
} from "@/lib/swal";

interface SearchResultItem {
  assignment: UserAssignProjectRow;
  project: ProjectRow;
}

export default function PrintCertificatePage() {
  const [query, setQuery] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [allProjects, setAllProjects] = useState<ProjectRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [printingId, setPrintingId] = useState<number | null>(null);
  const [batchPrinting, setBatchPrinting] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [loggedInUser, setLoggedInUser] = useState<UserRow | null>(null);

  useEffect(() => {
    let currentUser: UserRow | null = null;
    try {
      const raw = sessionStorage.getItem("ecert_user");
      if (raw) {
        currentUser = JSON.parse(raw) as UserRow;
        setLoggedInUser(currentUser);
      }
    } catch {
      currentUser = null;
    }

    supabase
      .from("_project")
      .select("*")
      .order("id", { ascending: false })
      .limit(100)
      .then(({ data }) => {
        if (data) {
          const isAdmin = String(currentUser?._authentication_level || "") === "1";
          const visible = (data as ProjectRow[]).filter((p) => {
            if (String(p._recipients_only || "0") !== "1") return true;
            if (isAdmin) return true;
            if (currentUser && String(p._user_create) === String(currentUser.id)) return true;
            return false;
          });
          setAllProjects(visible);
        }
      });
  }, []);

  const executeSearch = async (searchText: string, projectFilter: string, onlyMine = false) => {
    const q = searchText.trim();
    const projId = projectFilter ? Number(projectFilter) : null;
    if (!q && !projId && !onlyMine) return;

    setSearching(true);
    setSearched(true);
    setSearchError("");
    swalLoading("กำลังค้นหาข้อมูลใบประกาศ...", "กรุณารอสักครู่");
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (projId) params.set("projectId", String(projId));
      if (loggedInUser?.id) params.set("viewerUserId", String(loggedInUser.id));

      const res = await fetch(`/api/certificates/search?${params.toString()}`);
      const json = (await res.json()) as {
        items?: SearchResultItem[];
        error?: { message: string } | null;
      };

      if (!res.ok || json.error) {
        const msg = json.error?.message || "ไม่สามารถค้นหาข้อมูลได้ในขณะนี้";
        setSearchError(msg);
        setResults([]);
        swalError("ค้นหาไม่สำเร็จ", msg);
        return;
      }

      setResults(json.items || []);
      swalClose();
    } catch (err) {
      const msg =
        "เกิดข้อผิดพลาดในการเชื่อมต่อ: " +
        (err instanceof Error ? err.message : String(err));
      setSearchError(msg);
      setResults([]);
      swalError("เชื่อมต่อไม่สำเร็จ", msg);
    } finally {
      setSearching(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSearch(query, selectedProjectId);
  };

  const handleProjectChange = async (val: string) => {
    setSelectedProjectId(val);
    if (val || query.trim()) {
      await executeSearch(query, val);
    }
  };

  const handlePrint = async (item: SearchResultItem, mode: "open" | "download") => {
    const elig = checkPrintEligibility(item.project);
    if (!elig.canPrint) {
      swalWarning("ยังไม่ถึงกำหนดพิมพ์", elig.reason);
      return;
    }
    setPrintingId(item.assignment.id);
    swalLoading("กำลังสร้างใบประกาศนียบัตร PDF...", "กรุณารอสักครู่");
    try {
      const certData = await buildCertificateDataForAssignment(
        item.assignment,
        item.project
      );
      const bytes = await generateCertificatePdfBytes([certData]);
      const safeName = `e-cert-${item.assignment._verify_code || item.assignment.id}.pdf`;
      swalClose();
      if (mode === "download") {
        downloadPdfFile(bytes, safeName);
        swalToast("success", "ดาวน์โหลดไฟล์ PDF เรียบร้อยแล้ว");
      } else {
        openPdfInNewTab(bytes, safeName);
      }
    } catch (err) {
      swalError(
        "ไม่สามารถสร้างไฟล์ PDF ได้",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setPrintingId(null);
    }
  };

  const handleBatchPrint = async () => {
    const printable = results.filter((r) => checkPrintEligibility(r.project).canPrint);
    if (printable.length === 0) {
      swalWarning(
        "ยังไม่ถึงกำหนดพิมพ์",
        "ยังไม่มีใบประกาศที่ถึงกำหนดเวลาพิมพ์ (พิมพ์ได้หลังเวลาสิ้นสุดการอบรมเป็นต้นไป)"
      );
      return;
    }
    if (printable.length > 30) {
      swalWarning("จำนวนรายการมากเกินไป", "กรุณากรองรายการให้ไม่เกิน 30 ใบต่อครั้งก่อนพิมพ์รวม");
      return;
    }
    setBatchPrinting(true);
    swalLoading(`กำลังสร้างไฟล์ PDF รวม (${printable.length} ใบ)...`, "กรุณารอสักครู่");
    try {
      const certs = await Promise.all(
        printable.map((item) =>
          buildCertificateDataForAssignment(item.assignment, item.project)
        )
      );
      const bytes = await generateCertificatePdfBytes(certs);
      swalClose();
      openPdfInNewTab(bytes, `e-cert-batch-${Date.now()}.pdf`);
    } catch (err) {
      swalError(
        "ไม่สามารถสร้างไฟล์ PDF รวมได้",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setBatchPrinting(false);
    }
  };

  const handleCopyCode = (item: SearchResultItem) => {
    const code = item.assignment._verify_code;
    if (!code) return;
    const formatted = formatVerifyCode(code);
    navigator.clipboard?.writeText(formatted);
    setCopiedId(item.assignment.id);
    swalToast("success", `คัดลอกรหัส ${formatted} แล้ว`);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="min-h-screen flex flex-col bg-gdms-bg">
      <Navbar mode="public" />

      <main className="flex-1 w-full max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 sm:py-10">
        {/* Search Hero Card */}
        <div className="bg-white rounded-xl shadow-sm border border-gdms-line overflow-hidden mb-6">
          <div className="bg-gdms-navy800 px-6 py-4 border-b-2 border-gdms-gold flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src="/logo.jpg"
                alt="โลโก้ระบบ e-Certificate"
                className="w-14 h-14 rounded-full object-contain bg-white p-1 ring-2 ring-gdms-gold/70 shrink-0"
              />
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-white">
                  ค้นหาและพิมพ์หนังสือรับรองการอบรม (e-Certificate)
                </h1>
                <p className="text-xs sm:text-sm text-gdms-goldSoft/90 mt-0.5">
                  พิมพ์ชื่อ นามสกุล หน่วยงาน หรือเลือกโครงการอบรม เพื่อดาวน์โหลดใบประกาศพร้อม QR Code และบาร์โค้ดยืนยันความถูกต้อง
                </p>
              </div>
            </div>

            <Link
              href="/verify"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gdms-gold hover:bg-[#a38232] text-white text-xs sm:text-sm font-semibold transition shrink-0 self-start sm:self-center shadow-xs"
            >
              <ShieldCheck className="w-4 h-4" />
              ตรวจสอบใบประกาศ
            </Link>
          </div>

          <form onSubmit={handleSearch} className="p-6 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="กรอกชื่อ, นามสกุล, หน่วยงาน หรือรหัสตรวจสอบ 16 หลัก..."
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={searching || (!query.trim() && !selectedProjectId)}
                className="px-7 py-3 bg-gdms-navy800 hover:bg-gdms-navy900 text-white font-semibold rounded-xl transition flex items-center justify-center gap-2 text-sm disabled:opacity-50 border-b-2 border-gdms-gold"
              >
                {searching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                ค้นหาใบประกาศ
              </button>
              {loggedInUser && (
                <button
                  type="button"
                  disabled={searching}
                  onClick={() => {
                    setQuery("");
                    setSelectedProjectId("");
                    executeSearch("", "", true);
                  }}
                  className="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl transition flex items-center justify-center gap-2 text-sm disabled:opacity-50"
                  title="แสดงใบประกาศทั้งหมดที่คุณได้รับ รวมถึงใบประกาศเกียรติคุณเฉพาะบุคคล"
                >
                  ดูใบประกาศของฉันทั้งหมด
                </button>
              )}
            </div>

            {/* Project Quick Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
              <label className="text-xs font-medium text-slate-500 flex items-center gap-1.5 shrink-0">
                <Filter className="w-3.5 h-3.5" />
                กรองตามโครงการอบรม:
              </label>
              <select
                value={selectedProjectId}
                onChange={(e) => handleProjectChange(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="">-- ทุกโครงการอบรม ({allProjects.length} โครงการ) --</option>
                {allProjects.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p._project_name}
                  </option>
                ))}
              </select>
            </div>
          </form>
        </div>

        {/* Results Section */}
        {searched && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between flex-wrap gap-3">
              <div className="text-sm font-semibold text-slate-700">
                พบใบประกาศนียบัตรทั้งหมด{" "}
                <span className="text-sky-600 font-bold">{results.length}</span> รายการ
              </div>
              {results.length > 1 && results.length <= 30 && (
                <button
                  onClick={handleBatchPrint}
                  disabled={batchPrinting}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition disabled:opacity-60"
                >
                  {batchPrinting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Layers className="w-3.5 h-3.5" />
                  )}
                  พิมพ์รวมทั้งหมด ({results.length} ใบ)
                </button>
              )}
            </div>

            {searchError ? (
              <div className="p-8 text-center text-rose-700 bg-rose-50 text-sm font-medium">
                {searchError}
              </div>
            ) : results.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                ไม่พบข้อมูลการอบรมสำหรับเงื่อนไขที่ค้นหา ลองพิมพ์ชื่อ นามสกุล ชื่อโครงการ หรือเลือกโครงการอบรมด้านบน
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {results.map(({ assignment, project }) => {
                  const formattedCode = formatVerifyCode(assignment._verify_code);
                  const isBusy = printingId === assignment.id;
                  const elig = checkPrintEligibility(project);
                  return (
                    <div
                      key={assignment.id}
                      className="p-4 sm:p-5 hover:bg-slate-50/80 transition flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-base">
                            {assignment._front_name}
                            {assignment._fname} {assignment._lname}
                          </span>
                          {assignment._part && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {assignment._part}
                            </span>
                          )}
                        </div>

                        <div className="text-sm font-medium text-sky-900">
                          {project._project_name}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {formatThaiDate(project._date_start_training)}
                            {project._date_end_training
                              ? ` - ${formatThaiDate(project._date_end_training)}`
                              : ""}
                            {project._time_end ? ` (สิ้นสุด ${project._time_end} น.)` : ""}
                          </span>
                          {Number(project._idp_count_hours || 0) > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              {project._idp_count_hours} ชั่วโมง
                            </span>
                          )}
                          {formattedCode && (
                            <span className="inline-flex items-center gap-1 font-mono bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded">
                              <ShieldCheck className="w-3 h-3" />
                              {formattedCode}
                              <button
                                type="button"
                                onClick={() => handleCopyCode({ assignment, project })}
                                className="ml-1 hover:text-emerald-900"
                                title="คัดลอกรหัสตรวจสอบ"
                              >
                                {copiedId === assignment.id ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </span>
                          )}
                        </div>

                        {!elig.canPrint && (
                          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg mt-1">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            {elig.reason}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => handlePrint({ assignment, project }, "open")}
                          disabled={isBusy || !elig.canPrint}
                          title={!elig.canPrint ? elig.reason : "เปิดและพิมพ์ใบประกาศ PDF"}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {isBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Printer className="w-4 h-4" />
                          )}
                          เปิด / พิมพ์ PDF
                        </button>
                        <button
                          onClick={() => handlePrint({ assignment, project }, "download")}
                          disabled={isBusy || !elig.canPrint}
                          title={!elig.canPrint ? elig.reason : "ดาวน์โหลดไฟล์ PDF"}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <FileDown className="w-4 h-4" />
                          ดาวน์โหลด
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
