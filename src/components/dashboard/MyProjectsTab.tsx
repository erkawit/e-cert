"use client";

import { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import QRCode from "qrcode";
import {
  Plus,
  Users,
  Upload,
  Loader2,
  RectangleHorizontal,
  RectangleVertical,
  X,
  CheckCircle2,
  Image as ImageIcon,
  Pencil,
  FileDown,
  Printer,
  Share2,
} from "lucide-react";
import {
  supabase,
  resolveAssetUrl,
  UserRow,
  ProjectRow,
  CertTemplateRow,
  SignatureRow,
  UserAssignProjectRow,
  LookupRow,
} from "@/lib/supabase";
import { formatThaiDate } from "@/lib/thai";
import {
  CertOrientation,
  generateCertificatePdfBytes,
  openPdfInNewTab,
} from "@/lib/pdf";
import { buildCertificateDataForAssignment } from "@/lib/certHelper";
import { generateParticipantsReportPdfBytes } from "@/lib/participantsReportPdf";
import {
  CertificateLayoutConfig,
  getDefaultLayout,
  parseLayoutConfig,
} from "@/lib/certLayout";
import { CertificateLivePreview } from "./CertificateLivePreview";
import {
  swalLoading,
  swalClose,
  swalSuccess,
  swalError,
  swalWarning,
  swalToast,
} from "@/lib/swal";

interface Props {
  user: UserRow;
}

export function MyProjectsTab({ user }: Props) {
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [templates, setTemplates] = useState<CertTemplateRow[]>([]);
  const [signatures, setSignatures] = useState<SignatureRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRow | null>(null);
  const [existingBackImageUrl, setExistingBackImageUrl] = useState<string>("");
  const [saving, setSaving] = useState(false);

  // Create form state
  const [projectName, setProjectName] = useState("");
  const [details, setDetails] = useState("");
  const [idpHours, setIdpHours] = useState("6");
  const [location, setLocation] = useState("");
  const [dateStart, setDateStart] = useState("");
  const [dateEnd, setDateEnd] = useState("");
  const [timeStart, setTimeStart] = useState("08:30");
  const [timeEnd, setTimeEnd] = useState("16:30");
  const [templateId, setTemplateId] = useState("");
  const [signatureId, setSignatureId] = useState("");
  const [statusPublish, setStatusPublish] = useState("1");
  const [orientation, setOrientation] = useState<CertOrientation>("landscape");
  const [layoutConfig, setLayoutConfig] = useState<CertificateLayoutConfig>(() =>
    getDefaultLayout("landscape")
  );

  const handleChangeOrientation = (next: CertOrientation) => {
    setOrientation(next);
    setLayoutConfig(getDefaultLayout(next));
  };

  // New template upload state + live preview URLs (front & optional back)
  const [newTplFile, setNewTplFile] = useState<File | null>(null);
  const [newTplPreviewUrl, setNewTplPreviewUrl] = useState<string>("");
  const [newTplBackFile, setNewTplBackFile] = useState<File | null>(null);
  const [newTplBackPreviewUrl, setNewTplBackPreviewUrl] = useState<string>("");
  const [newTplName, setNewTplName] = useState("");

  // Participants modal
  const [viewingProject, setViewingProject] = useState<ProjectRow | null>(null);
  const [participants, setParticipants] = useState<UserAssignProjectRow[]>([]);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [printingSampleId, setPrintingSampleId] = useState<number | null>(null);

  const isAdmin = String(user._authentication_level) === "1";

  const loadData = async (silent = false) => {
    setLoading(true);
    if (!silent) {
      swalLoading("กำลังโหลดรายการโครงการของฉัน...", "กรุณารอสักครู่");
    }
    try {
      let projQuery = supabase
        .from("_project")
        .select("*")
        .order("id", { ascending: false });
      if (!isAdmin) {
        projQuery = projQuery.eq("_user_create", String(user.id));
      }

      const [projRes, tplRes, sigRes] = await Promise.all([
        projQuery,
        supabase
          .from("_cert_template")
          .select("*")
          .eq("_use", "1")
          .order("id", { ascending: false }),
        supabase
          .from("_signature")
          .select("*")
          .eq("_signature_self_select", "1")
          .order("id", { ascending: false }),
      ]);

      setProjects((projRes.data as ProjectRow[]) || []);
      const tpls = (tplRes.data as CertTemplateRow[]) || [];
      setTemplates(tpls);
      if (tpls.length > 0 && !templateId) {
        setTemplateId(String(tpls[0].id));
        if (tpls[0]._orientation === "portrait") setOrientation("portrait");
      }

      const sigs = (sigRes.data as SignatureRow[]) || [];
      setSignatures(sigs);
      if (sigs.length > 0 && !signatureId) {
        // Pick current active/default signature (_signature_work_now === "1") first
        const activeSig = sigs.find((s) => s._signature_work_now === "1") || sigs[0];
        setSignatureId(String(activeSig.id));
      }
    } finally {
      setLoading(false);
      if (!silent) swalClose();
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  // Clean up object URLs when modal closes or files change
  useEffect(() => {
    return () => {
      if (newTplPreviewUrl) URL.revokeObjectURL(newTplPreviewUrl);
    };
  }, [newTplPreviewUrl]);

  useEffect(() => {
    return () => {
      if (newTplBackPreviewUrl) URL.revokeObjectURL(newTplBackPreviewUrl);
    };
  }, [newTplBackPreviewUrl]);

  const handleSelectNewTemplateBackFile = (file: File | null) => {
    if (newTplBackPreviewUrl) URL.revokeObjectURL(newTplBackPreviewUrl);
    setNewTplBackFile(file);
    if (!file) {
      setNewTplBackPreviewUrl("");
      return;
    }
    setNewTplBackPreviewUrl(URL.createObjectURL(file));
  };

  const handleSelectNewTemplateFile = (file: File | null) => {
    if (newTplPreviewUrl) URL.revokeObjectURL(newTplPreviewUrl);
    setNewTplFile(file);
    if (!file) {
      setNewTplPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(file);
    setNewTplPreviewUrl(url);
    if (!newTplName.trim()) {
      setNewTplName(file.name.replace(/\.[^.]+$/, ""));
    }
    // Auto-detect landscape vs portrait from uploaded image dimensions
    const img = new Image();
    img.onload = () => {
      if (img.naturalHeight > img.naturalWidth) {
        handleChangeOrientation("portrait");
      } else {
        handleChangeOrientation("landscape");
      }
    };
    img.src = url;
  };

  const handleSelectExistingTemplate = (id: string) => {
    setTemplateId(id);
    const found = templates.find((t) => String(t.id) === id);
    if (found && !newTplFile) {
      handleChangeOrientation(found._orientation === "portrait" ? "portrait" : "landscape");
    }
  };

  const selectedTemplate = useMemo(
    () => templates.find((t) => String(t.id) === templateId) || null,
    [templates, templateId]
  );

  const selectedSignature = useMemo(
    () =>
      signatures.find((s) => String(s.id) === signatureId) ||
      signatures.find((s) => s._signature_work_now === "1") ||
      signatures[0] ||
      null,
    [signatures, signatureId]
  );

  const previewTemplateUrl = newTplPreviewUrl
    ? newTplPreviewUrl
    : selectedTemplate
      ? resolveAssetUrl(
          selectedTemplate._cert_template_path_file,
          selectedTemplate._cert_template_real_name
        )
      : "";

  const openCreateModal = () => {
    setEditingProject(null);
    setProjectName("");
    setDetails("");
    setIdpHours("6");
    setLocation("");
    setDateStart("");
    setDateEnd("");
    setTimeStart("08:30");
    setTimeEnd("16:30");
    setStatusPublish("1");
    const defaultOrient: CertOrientation =
      templates[0]?._orientation === "portrait" ? "portrait" : "landscape";
    setOrientation(defaultOrient);
    setLayoutConfig(getDefaultLayout(defaultOrient));
    if (templates.length > 0) setTemplateId(String(templates[0].id));
    const activeSig =
      signatures.find((s) => s._signature_work_now === "1") || signatures[0];
    if (activeSig) setSignatureId(String(activeSig.id));
    handleSelectNewTemplateFile(null);
    handleSelectNewTemplateBackFile(null);
    setExistingBackImageUrl("");
    setNewTplName("");
    setShowCreate(true);
  };

  const openEditModal = (p: ProjectRow) => {
    const canEdit = isAdmin || String(p._user_create) === String(user.id);
    if (!canEdit) {
      swalWarning(
        "ไม่มีสิทธิ์แก้ไข",
        "แก้ไขได้เฉพาะผู้สร้างโครงการหรือผู้ดูแลระบบเท่านั้น"
      );
      return;
    }
    setEditingProject(p);
    setProjectName(p._project_name || "");
    setDetails(p._details_project || "");
    setIdpHours(p._idp_count_hours || "0");
    setLocation(p._training_location || "");
    setDateStart(p._date_start_training || "");
    setDateEnd(p._date_end_training || "");
    setTimeStart(p._time_start || "08:30");
    setTimeEnd(p._time_end || "16:30");
    setStatusPublish(p._status_publish || "1");
    setTemplateId(p._cert_template ? String(p._cert_template) : String(templates[0]?.id || ""));
    setSignatureId(p._signature_id ? String(p._signature_id) : String(signatures[0]?.id || ""));
    const orient: CertOrientation =
      p._orientation === "portrait" ? "portrait" : "landscape";
    setOrientation(orient);
    setLayoutConfig(parseLayoutConfig(p._layout_config, orient));
    handleSelectNewTemplateFile(null);
    handleSelectNewTemplateBackFile(null);
    setExistingBackImageUrl(p._cert_back_image || "");
    setNewTplName("");
    setShowCreate(true);
  };

  const previewBackTemplateUrl = newTplBackPreviewUrl || existingBackImageUrl || "";

  const previewSignatureUrl = selectedSignature
    ? resolveAssetUrl(
        selectedSignature._signature_self_file_path,
        selectedSignature._signature_self_file_real_name
      )
    : "";

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim()) return;
    setSaving(true);
    swalLoading(
      editingProject ? "กำลังบันทึกการแก้ไขโครงการ..." : "กำลังสร้างโครงการอบรมใหม่...",
      "กรุณารอสักครู่"
    );
    try {
      let finalTemplateId = templateId;
      let uploadedBackUrl: string | null = null;

      if (newTplBackFile) {
        const backExt = newTplBackFile.name.split(".").pop() || "jpg";
        const backFileName = `cert-back-${Date.now()}.${backExt}`;
        const { error: backErr } = await supabase.storage
          .from("cert")
          .upload(backFileName, newTplBackFile, { upsert: true });

        if (backErr) {
          swalError("อัปโหลดภาพด้านหลังไม่สำเร็จ", backErr.message);
          return;
        }
        const { data: backPubUrl } = supabase.storage
          .from("cert")
          .getPublicUrl(backFileName);
        uploadedBackUrl = backPubUrl.publicUrl;
      }

      if (newTplFile) {
        const ext = newTplFile.name.split(".").pop() || "jpg";
        const fileName = `cert-${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("cert")
          .upload(fileName, newTplFile, { upsert: true });

        if (upErr) {
          swalError("อัปโหลดเทมเพลตไม่สำเร็จ", upErr.message);
          return;
        }
        const { data: pubUrl } = supabase.storage.from("cert").getPublicUrl(fileName);

        const { data: tplInserted, error: tplErr } = await supabase
          .from("_cert_template")
          .insert({
            _cert_template_name: newTplName.trim() || newTplFile.name,
            _cert_template_real_name: pubUrl.publicUrl,
            _cert_template_path_file: "",
            _cert_template_lname_file: `.${ext}`,
            _user_upload: String(user.id),
            _use: "1",
            _orientation: orientation,
          })
          .select()
          .single();

        if (tplErr) {
          swalError("บันทึกข้อมูลเทมเพลตไม่สำเร็จ", tplErr.message);
          return;
        }
        finalTemplateId = String(tplInserted.id);
      }

      const finalBackImage = uploadedBackUrl
        ? uploadedBackUrl
        : existingBackImageUrl || null;

      const projectPayload = {
        _project_name: projectName.trim(),
        _details_project: details.trim(),
        _idp_count_hours: idpHours,
        _training_location: location.trim(),
        _date_start_training: dateStart || null,
        _date_end_training: dateEnd || null,
        _time_start: timeStart,
        _time_end: timeEnd,
        _cert_template: finalTemplateId || null,
        _signature_id: signatureId || null,
        _status_publish: statusPublish,
        _orientation: orientation,
        _layout_config: JSON.stringify(layoutConfig),
        _cert_back_image: finalBackImage,
      };

      const { error } = editingProject
        ? await supabase
            .from("_project")
            .update(projectPayload)
            .eq("id", editingProject.id)
        : await supabase.from("_project").insert({
            ...projectPayload,
            _user_create: String(user.id),
          });

      if (error) {
        swalError(
          editingProject ? "แก้ไขโครงการไม่สำเร็จ" : "สร้างโครงการไม่สำเร็จ",
          error.message
        );
        return;
      }

      const wasEditing = Boolean(editingProject);
      setShowCreate(false);
      setEditingProject(null);
      setExistingBackImageUrl("");
      setProjectName("");
      setDetails("");
      setLocation("");
      handleSelectNewTemplateFile(null);
      handleSelectNewTemplateBackFile(null);
      setNewTplName("");
      await loadData(true);
      swalSuccess(
        wasEditing ? "บันทึกการแก้ไขเรียบร้อยแล้ว" : "สร้างโครงการอบรมเรียบร้อยแล้ว"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleShareJoinLink = async (p: ProjectRow) => {
    const shareUrl = `${window.location.origin}/quick-join?project=${p.id}`;
    let qrDataUrl = "";
    try {
      qrDataUrl = await QRCode.toDataURL(shareUrl, {
        width: 240,
        margin: 1,
        color: { dark: "#0b2a5b", light: "#ffffff" },
      });
    } catch {
      qrDataUrl = "";
    }

    Swal.fire({
      title: "",
      width: "min(94vw, 540px)",
      padding: 0,
      showConfirmButton: false,
      showCloseButton: true,
      background: "#ffffff",
      customClass: {
        popup: "rounded-xl overflow-hidden border-2 border-[#b8963e] shadow-2xl",
        closeButton: "!text-white hover:!text-[#d8c38a] !top-3 !right-3",
      },
      html: `
        <div style="text-align:left; font-family:'Sarabun', Tahoma, sans-serif;">
          <div style="background:#0b2a5b; color:#fff; padding:14px 44px 14px 20px; border-bottom:3px solid #b8963e;">
            <div style="font-size:16px; font-weight:700;">ลิงก์เข้าร่วมอบรมภายในหน่วยงาน (ไม่ต้องล็อกอิน)</div>
            <div style="font-size:12px; color:#d8c38a; margin-top:2px;">${p._project_name.replace(/</g, "&lt;")}</div>
          </div>

          <div style="padding:18px; text-align:center;">
            ${
              qrDataUrl
                ? `<img src="${qrDataUrl}" alt="QR Code" style="width:180px; height:180px; margin:0 auto 12px; border:1px solid #dbe2ec; border-radius:10px; padding:6px; background:#fff;" />`
                : ""
            }
            <div style="font-size:12px; color:#5f6b7d; margin-bottom:10px;">
              แชร์ลิงก์หรือ QR Code นี้ให้เจ้าหน้าที่ในหน่วยงาน เพื่อให้ค้นหาชื่อตนเองและกดเข้าร่วมอบรมได้ทันที
            </div>
            <div style="background:#f3f6fb; border:1px solid #dbe2ec; border-radius:8px; padding:10px 12px; font-family:monospace; font-size:12px; color:#0b2a5b; word-break:break-all; text-align:left;">
              ${shareUrl}
            </div>
            <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:8px; margin-top:14px;">
              <button
                type="button"
                id="ecert-copy-share-link"
                style="padding:9px 18px; border-radius:8px; background:#0b2a5b; color:#fff; font-size:13px; font-weight:600; border:none; border-bottom:2px solid #b8963e; cursor:pointer;"
              >
                คัดลอกลิงก์
              </button>
              <a
                href="${shareUrl}"
                target="_blank"
                rel="noopener noreferrer"
                style="padding:9px 16px; border-radius:8px; background:#f3f6fb; color:#0b2a5b; font-size:13px; font-weight:600; text-decoration:none; border:1px solid #dbe2ec;"
              >
                เปิดหน้าลิงก์
              </a>
            </div>
          </div>
        </div>
      `,
      didOpen: () => {
        const copyBtn = document.getElementById("ecert-copy-share-link");
        copyBtn?.addEventListener("click", () => {
          navigator.clipboard?.writeText(shareUrl);
          swalToast("success", "คัดลอกลิงก์เข้าร่วมอบรมเรียบร้อยแล้ว");
        });
      },
    });
  };

  const handlePrintSampleCertificate = async (p: ProjectRow) => {
    setPrintingSampleId(p.id);
    swalLoading("กำลังสร้างตัวอย่างใบประกาศ PDF...", "กรุณารอสักครู่");
    try {
      // Resolve project creator's full name (with front name prefix)
      let creatorUser: UserRow = user;
      if (p._user_create && String(p._user_create) !== String(user.id)) {
        const { data: foundCreator } = await supabase
          .from("_user")
          .select("*")
          .eq("id", Number(p._user_create))
          .maybeSingle();
        if (foundCreator) {
          creatorUser = foundCreator as UserRow;
        }
      }

      const { data: fnList } = await supabase.from("_front_name").select("*");
      const frontNameStr =
        ((fnList as LookupRow[]) || []).find(
          (f) => String(f.id) === String(creatorUser._front_name)
        )?._front_name || "";

      const sampleAssignment: UserAssignProjectRow = {
        id: 0,
        _project_id: p.id,
        _user_id: String(creatorUser.id),
        _front_name: frontNameStr,
        _fname: creatorUser._fname,
        _lname: creatorUser._lname,
        _position: null,
        _lposition: null,
        _part: null,
        _datetime_assign: new Date().toISOString(),
        _verify_code: "2569000000000000",
      };

      const tplMap = new Map<number, CertTemplateRow>();
      templates.forEach((t) => tplMap.set(t.id, t));
      const sigMap = new Map<number, SignatureRow>();
      signatures.forEach((s) => sigMap.set(s.id, s));

      const certData = await buildCertificateDataForAssignment(
        sampleAssignment,
        p,
        tplMap,
        sigMap
      );
      certData.watermarkText = "ตัวอย่าง";

      const bytes = await generateCertificatePdfBytes([certData]);
      swalClose();
      openPdfInNewTab(bytes, `sample-cert-project-${p.id}.pdf`);
    } catch (err) {
      swalError(
        "ไม่สามารถสร้างตัวอย่างใบประกาศได้",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setPrintingSampleId(null);
    }
  };

  const handleViewParticipants = async (p: ProjectRow) => {
    swalLoading("กำลังโหลดรายชื่อผู้เข้าร่วมอบรม...", p._project_name);
    try {
      const { data } = await supabase
        .from("_user_assign_project")
        .select("*")
        .eq("_project_id", p.id)
        .order("id", { ascending: true });
      setParticipants((data as UserAssignProjectRow[]) || []);
      setViewingProject(p);
    } finally {
      swalClose();
    }
  };

  const handleGenerateParticipantsReportPdf = async () => {
    if (!viewingProject) return;
    if (participants.length === 0) {
      swalWarning("ไม่พบข้อมูล", "ยังไม่มีรายชื่อผู้เข้าร่วมอบรมสำหรับออกรายงาน");
      return;
    }
    setGeneratingReport(true);
    swalLoading("กำลังสร้างรายงานรายชื่อผู้เข้าร่วมอบรม PDF...", "กรุณารอสักครู่");
    try {
      const bytes = await generateParticipantsReportPdfBytes(
        viewingProject,
        participants
      );
      swalClose();
      openPdfInNewTab(bytes, `participants-report-${viewingProject.id}.pdf`);
    } catch (err) {
      swalError(
        "ไม่สามารถสร้างรายงาน PDF ได้",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setGeneratingReport(false);
    }
  };

  if (loading && projects.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between bg-white p-4 sm:p-5 rounded-xl border border-gdms-line shadow-sm">
        <div className="border-l-4 border-gdms-gold pl-3">
          <h2 className="text-lg font-bold text-gdms-navy800">โครงการของฉัน</h2>
          <p className="text-xs text-gdms-muted">
            สร้างโครงการอบรมใหม่ เลือกรูปแบบใบประกาศแนวตั้ง/แนวนอน พร้อมดูตัวอย่างก่อนบันทึก
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-gdms-navy800 hover:bg-gdms-navy900 text-white rounded-lg text-sm font-semibold transition border-b-2 border-gdms-gold shadow-sm"
        >
          <Plus className="w-4 h-4 text-gdms-goldSoft" /> สร้างโครงการใหม่
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gdms-line shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gdms-navy50 text-gdms-navy800 font-semibold border-b border-gdms-line">
              <tr>
                <th className="px-4 py-3">ชื่อโครงการ</th>
                <th className="px-4 py-3">รูปแบบ</th>
                <th className="px-4 py-3">วันที่อบรม</th>
                <th className="px-4 py-3">สถานะ</th>
                <th className="px-4 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gdms-line/60">
              {projects.map((p) => {
                const canEdit = isAdmin || String(p._user_create) === String(user.id);
                return (
                <tr key={p.id} className="hover:bg-gdms-navy50/50 transition">
                  <td className="px-4 py-3 font-medium text-gdms-ink">{p._project_name}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                        p._orientation === "portrait"
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-gdms-navy100 text-gdms-navy800"
                      }`}
                    >
                      {p._orientation === "portrait" ? (
                        <>
                          <RectangleVertical className="w-3 h-3" /> แนวตั้ง
                        </>
                      ) : (
                        <>
                          <RectangleHorizontal className="w-3 h-3" /> แนวนอน
                        </>
                      )}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gdms-muted whitespace-nowrap">
                    {formatThaiDate(p._date_start_training)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        p._status_publish === "1"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {p._status_publish === "1" ? "เผยแพร่" : "ไม่เผยแพร่"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                    {canEdit && (
                      <button
                        onClick={() => handleShareJoinLink(p)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition"
                        title="สร้างลิงก์และ QR Code สำหรับแชร์ให้เจ้าหน้าที่ภายในหน่วยงานกดเข้าร่วมอบรมโดยไม่ต้องล็อกอิน"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        สร้างลิงก์เข้าร่วม
                      </button>
                    )}
                    <button
                      onClick={() => handlePrintSampleCertificate(p)}
                      disabled={printingSampleId === p.id}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-gdms-gold hover:bg-[#a38232] text-white rounded-lg text-xs font-semibold transition disabled:opacity-50"
                      title="พิมพ์ตัวอย่างใบประกาศพร้อมลายน้ำ ตัวอย่าง โดยใช้ชื่อผู้สร้างโครงการ"
                    >
                      {printingSampleId === p.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Printer className="w-3.5 h-3.5" />
                      )}
                      พิมพ์ตัวอย่างใบประกาศ
                    </button>
                    {canEdit && (
                      <button
                        onClick={() => openEditModal(p)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-gdms-navy50 hover:bg-gdms-navy100 text-gdms-navy800 border border-gdms-line rounded-lg text-xs font-semibold transition"
                      >
                        <Pencil className="w-3.5 h-3.5 text-gdms-gold" /> แก้ไข
                      </button>
                    )}
                    <button
                      onClick={() => handleViewParticipants(p)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gdms-navy800 hover:bg-gdms-navy900 text-white rounded-lg text-xs font-semibold transition"
                    >
                      <Users className="w-3.5 h-3.5 text-gdms-goldSoft" /> ดูรายชื่อ
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Project Studio Modal (2-Column with Live Full Certificate Preview) */}
      {showCreate && (
        <div className="fixed inset-0 bg-gdms-navy900/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-[1440px] w-full shadow-2xl my-4 overflow-hidden border border-gdms-gold/50">
            {/* Modal Header (GDMS Navy + Gold Bar) */}
            <div className="bg-gdms-navy800 text-white px-6 py-4 flex items-center justify-between border-b-2 border-gdms-gold">
              <div>
                <h3 className="text-lg font-bold tracking-wide">
                  {editingProject
                    ? "แก้ไขโครงการอบรม & จัดวางใบประกาศ"
                    : "สร้างโครงการอบรมใหม่ & ออกแบบใบประกาศ"}
                </h3>
                <p className="text-xs text-gdms-goldSoft/90">
                  รองรับกระดาษ A4 แนวนอนและแนวตั้ง พร้อมลากจัดตำแหน่งข้อความและลายเซ็นจริงแบบ Real-time
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-lg hover:bg-gdms-navy700 text-white/80 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="grid grid-cols-1 lg:grid-cols-12">
              {/* LEFT: Project Form */}
              <div className="lg:col-span-6 p-5 sm:p-6 space-y-3.5 text-sm border-b lg:border-b-0 lg:border-r border-gdms-line max-h-[78vh] overflow-y-auto">
                {/* Orientation Selector */}
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1.5">
                    รูปแบบหน้ากระดาษใบประกาศ (A4)
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleChangeOrientation("landscape")}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border-2 text-xs font-semibold transition ${
                        orientation === "landscape"
                          ? "border-gdms-navy800 bg-gdms-navy50 text-gdms-navy800 shadow-xs"
                          : "border-gdms-line bg-white text-gdms-muted hover:border-gdms-navy600/40"
                      }`}
                    >
                      <RectangleHorizontal className="w-4 h-4 text-gdms-gold" />
                      <span>แนวนอน (A4 Landscape)</span>
                      {orientation === "landscape" && (
                        <CheckCircle2 className="w-4 h-4 text-gdms-navy800" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeOrientation("portrait")}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border-2 text-xs font-semibold transition ${
                        orientation === "portrait"
                          ? "border-gdms-navy800 bg-gdms-navy50 text-gdms-navy800 shadow-xs"
                          : "border-gdms-line bg-white text-gdms-muted hover:border-gdms-navy600/40"
                      }`}
                    >
                      <RectangleVertical className="w-4 h-4 text-gdms-gold" />
                      <span>แนวตั้ง (A4 Portrait)</span>
                      {orientation === "portrait" && (
                        <CheckCircle2 className="w-4 h-4 text-gdms-navy800" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    ชื่อโครงการ / หลักสูตรอบรม *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="เช่น โครงการเสริมสร้างความรู้การพัฒนางานศาลดิจิทัล"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    รายละเอียด / หัวข้อกิจกรรม (แสดงบนใบประกาศ)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="เช่น กิจกรรมเสวนาวิชาการ เรื่อง การใช้งานระบบอิเล็กทรอนิกส์..."
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      สถานที่อบรม
                    </label>
                    <input
                      type="text"
                      placeholder="เช่น ห้องประชุมศาล..."
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      จำนวนชั่วโมง IDP
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={idpHours}
                      onChange={(e) => setIdpHours(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      การเผยแพร่
                    </label>
                    <select
                      value={statusPublish}
                      onChange={(e) => setStatusPublish(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    >
                      <option value="1">อนุญาตบุคคลภายนอกเข้าร่วมได้ (เผยแพร่)</option>
                      <option value="2">เฉพาะเจ้าหน้าที่ในระบบ (ไม่เผยแพร่ภายนอก)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      วันที่เริ่ม
                    </label>
                    <input
                      type="date"
                      value={dateStart}
                      onChange={(e) => setDateStart(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-gdms-line text-xs focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      วันที่สิ้นสุด (ถ้ามี)
                    </label>
                    <input
                      type="date"
                      value={dateEnd}
                      onChange={(e) => setDateEnd(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-gdms-line text-xs focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      เวลาเริ่ม
                    </label>
                    <input
                      type="time"
                      value={timeStart}
                      onChange={(e) => setTimeStart(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-gdms-line text-xs focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      เวลาสิ้นสุด
                    </label>
                    <input
                      type="time"
                      value={timeEnd}
                      onChange={(e) => setTimeEnd(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-gdms-line text-xs focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      เลือกแบบใบประกาศที่มีอยู่
                    </label>
                    <select
                      value={templateId}
                      onChange={(e) => handleSelectExistingTemplate(e.target.value)}
                      disabled={!!newTplFile}
                      className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    >
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t._cert_template_name} (
                          {t._orientation === "portrait" ? "แนวตั้ง" : "แนวนอน"})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      ลายเซ็นผู้รับรอง
                    </label>
                    <select
                      value={signatureId}
                      onChange={(e) => setSignatureId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    >
                      {signatures.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s._signature_self_sign_name}
                          {s._signature_work_now === "1" ? " ★ (ค่าพื้นฐาน)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Upload New Front Template (Optional) */}
                <div className="p-3.5 bg-gdms-navy50 rounded-xl border border-dashed border-gdms-navy600/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-gdms-navy800 flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-gdms-gold" />
                      หรืออัปโหลดภาพพื้นหลังด้านหน้าใหม่ (JPG/PNG)
                    </label>
                    {newTplFile && (
                      <button
                        type="button"
                        onClick={() => handleSelectNewTemplateFile(null)}
                        className="text-[11px] text-gdms-danger hover:underline font-medium"
                      >
                        ยกเลิก
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="ตั้งชื่อแบบใบประกาศใหม่"
                      value={newTplName}
                      onChange={(e) => setNewTplName(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-gdms-line bg-white text-xs focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                    <label className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gdms-line hover:bg-gdms-navy100/60 text-gdms-navy800 text-xs font-semibold cursor-pointer transition">
                      <ImageIcon className="w-3.5 h-3.5 text-gdms-gold" />
                      <span className="truncate">
                        {newTplFile ? newTplFile.name : "เลือกภาพด้านหน้า (JPG/PNG)"}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        onChange={(e) =>
                          handleSelectNewTemplateFile(e.target.files?.[0] || null)
                        }
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* Project-specific Back-Side Image (Used immediately for THIS project only) */}
                <div className="p-3.5 bg-white rounded-xl border border-gdms-line space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-gdms-navy800 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-gdms-navy600" />
                      แนบภาพด้านหลังใบประกาศสำหรับโครงการนี้ (ไม่บังคับ)
                    </label>
                    {(newTplBackFile || existingBackImageUrl) && (
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectNewTemplateBackFile(null);
                          setExistingBackImageUrl("");
                        }}
                        className="text-[11px] text-gdms-danger hover:underline font-medium"
                      >
                        ลบภาพด้านหลัง
                      </button>
                    )}
                  </div>
                  <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gdms-navy50 border border-dashed border-gdms-navy600/40 hover:bg-gdms-navy100/60 text-gdms-navy800 text-xs font-semibold cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5 text-gdms-gold" />
                    <span className="truncate">
                      {newTplBackFile
                        ? `แนบใหม่: ${newTplBackFile.name}`
                        : existingBackImageUrl
                          ? "มีภาพด้านหลังเดิมอยู่แล้ว (คลิกเพื่อเปลี่ยนภาพใหม่)"
                          : "เลือกภาพด้านหลัง (JPG/PNG) — หากไม่แนบ ระบบจะสร้างด้านหลังมาตรฐานให้อัตโนมัติ"}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) =>
                        handleSelectNewTemplateBackFile(e.target.files?.[0] || null)
                      }
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Action Buttons */}
                <div className="flex justify-end gap-2.5 pt-3 border-t border-gdms-line">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-gdms-ink font-medium text-sm transition"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-6 py-2 rounded-lg bg-gdms-navy800 hover:bg-gdms-navy900 text-white font-semibold text-sm disabled:opacity-60 transition border-b-2 border-gdms-gold flex items-center gap-2"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    {saving
                      ? "กำลังบันทึก..."
                      : editingProject
                        ? "บันทึกการแก้ไข"
                        : "บันทึกโครงการ"}
                  </button>
                </div>
              </div>

              {/* RIGHT: Live Full Certificate Preview */}
              <div className="lg:col-span-6 p-5 sm:p-6 bg-gdms-bg flex flex-col justify-between">
                <CertificateLivePreview
                  orientation={orientation}
                  templateUrl={previewTemplateUrl}
                  backTemplateUrl={previewBackTemplateUrl}
                  projectName={projectName}
                  trainingLocation={location}
                  dateStart={dateStart}
                  dateEnd={dateEnd}
                  timeStart={timeStart}
                  timeEnd={timeEnd}
                  idpHours={idpHours}
                  signatureUrl={previewSignatureUrl}
                  signerName={selectedSignature?._signature_self_sign_name || ""}
                  signerPosition1={selectedSignature?._signature_self_sign_position || ""}
                  signerPosition2={selectedSignature?._signature_self_sign_position_2}
                  signerPosition3={selectedSignature?._signature_self_sign_position_3}
                  layout={layoutConfig}
                  onChangeLayout={setLayoutConfig}
                />
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Participants Modal */}
      {viewingProject && (
        <div className="fixed inset-0 bg-gdms-navy900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-3xl w-full shadow-2xl max-h-[85vh] flex flex-col overflow-hidden border border-gdms-gold/40">
            <div className="bg-gdms-navy800 text-white px-6 py-4 flex items-center justify-between gap-3 border-b-2 border-gdms-gold">
              <div className="min-w-0">
                <h3 className="text-base font-bold">
                  รายชื่อผู้เข้าร่วมอบรม ({participants.length} คน)
                </h3>
                <p className="text-xs text-gdms-goldSoft truncate">
                  {viewingProject._project_name}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleGenerateParticipantsReportPdf}
                  disabled={generatingReport || participants.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gdms-gold hover:bg-[#a38232] text-white text-xs font-semibold transition disabled:opacity-50"
                >
                  {generatingReport ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileDown className="w-3.5 h-3.5" />
                  )}
                  สร้างรายงานรายชื่อ PDF
                </button>
                <button
                  type="button"
                  onClick={() => setViewingProject(null)}
                  className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold transition"
                >
                  ปิด
                </button>
              </div>
            </div>
            <div className="overflow-y-auto flex-1">
              <table className="w-full text-sm text-left">
                <thead className="bg-gdms-navy50 text-gdms-navy800 font-semibold sticky top-0 border-b border-gdms-line">
                  <tr>
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">ชื่อ-นามสกุล</th>
                    <th className="px-4 py-2.5">ตำแหน่ง</th>
                    <th className="px-4 py-2.5">ฝ่าย/กลุ่มงาน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gdms-line/60">
                  {participants.map((pt, i) => (
                    <tr key={pt.id} className="hover:bg-gdms-navy50/40">
                      <td className="px-4 py-2 text-gdms-muted">{i + 1}</td>
                      <td className="px-4 py-2 font-medium text-gdms-ink">
                        {pt._front_name}
                        {pt._fname} {pt._lname}
                      </td>
                      <td className="px-4 py-2 text-gdms-muted">
                        {pt._position} {pt._lposition}
                      </td>
                      <td className="px-4 py-2 text-gdms-muted">{pt._part}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
