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
  Award,
  Lock,
  UserPlus,
  Search,
  Trash2,
  ShieldCheck,
  Type,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Copy,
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
  getPageDimensions,
  normalizeOrientation,
  openPdfInNewTab,
} from "@/lib/pdf";
import { buildCertificateDataForAssignment } from "@/lib/certHelper";
import { generateParticipantsReportPdfBytes } from "@/lib/participantsReportPdf";
import {
  CertificateLayoutConfig,
  CUSTOM_FONT_OPTIONS,
  CustomTextAlign,
  CustomTextBox,
  CustomTextFont,
  createDefaultCustomText,
  getDefaultLayout,
  normalizeSignatureSize,
  parseLayoutConfig,
  SIGNATURE_SIZE_MAX,
  SIGNATURE_SIZE_MIN,
} from "@/lib/certLayout";
import {
  analyzeBackgroundColors,
  ColorPaletteSuggestion,
  DEFAULT_LIGHT_PALETTE,
} from "@/lib/colorSuggest";
import { ColorSwatchPicker } from "./ColorSwatchPicker";
import { CertificateLivePreview } from "./CertificateLivePreview";
import {
  CERT_TYPE_OPTIONS,
  CertTypeKey,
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
  const [certType, setCertType] = useState<CertTypeKey>("training");
  const [certTypeLabel, setCertTypeLabel] = useState("");
  const [allowManualAdd, setAllowManualAdd] = useState(false);
  const [recipientsOnly, setRecipientsOnly] = useState(false);
  const [orientation, setOrientation] = useState<CertOrientation>("landscape");
  const [layoutConfig, setLayoutConfig] = useState<CertificateLayoutConfig>(() =>
    getDefaultLayout("landscape")
  );
  const [selectedCustomId, setSelectedCustomId] = useState<string | null>(null);

  const handleChangeOrientation = (next: CertOrientation) => {
    setOrientation(next);
    setLayoutConfig((prev) => ({
      ...getDefaultLayout(next),
      customTexts: prev.customTexts || [],
      showSignatureImage: prev.showSignatureImage !== false,
      showSignerName: prev.showSignerName !== false,
      recipientTextColor: prev.recipientTextColor || "#0b2a5b",
      signerTextColor: prev.signerTextColor || "#1d2433",
      signatureColor: prev.signatureColor || "",
      signatureSize: normalizeSignatureSize(prev.signatureSize),
    }));
  };

  const handleAddCustomText = () => {
    const curr = layoutConfig.customTexts || [];
    const newBox = createDefaultCustomText(curr.length);
    setLayoutConfig({
      ...layoutConfig,
      customTexts: [...curr, newBox],
    });
    setSelectedCustomId(newBox.id);
  };

  const handleUpdateCustomText = (id: string, patch: Partial<CustomTextBox>) => {
    setLayoutConfig((prev) => ({
      ...prev,
      customTexts: (prev.customTexts || []).map((b) =>
        b.id === id ? { ...b, ...patch } : b
      ),
    }));
  };

  const handleDeleteCustomText = (id: string) => {
    setLayoutConfig((prev) => {
      const next = (prev.customTexts || []).filter((b) => b.id !== id);
      if (selectedCustomId === id) {
        setSelectedCustomId(next[0]?.id || null);
      }
      return { ...prev, customTexts: next };
    });
  };

  // New template upload state + live preview URLs (front & optional back)
  const [newTplFile, setNewTplFile] = useState<File | null>(null);
  const [newTplPreviewUrl, setNewTplPreviewUrl] = useState<string>("");
  const [newTplBackFile, setNewTplBackFile] = useState<File | null>(null);
  const [newTplBackPreviewUrl, setNewTplBackPreviewUrl] = useState<string>("");
  const [newTplName, setNewTplName] = useState("");
  const [previewSideTrigger, setPreviewSideTrigger] = useState<{
    side: "front" | "back";
    seq: number;
  } | null>(null);

  // Participants / Recipients modal
  const [viewingProject, setViewingProject] = useState<ProjectRow | null>(null);
  const [participants, setParticipants] = useState<UserAssignProjectRow[]>([]);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [printingSampleId, setPrintingSampleId] = useState<number | null>(null);

  // Manual Recipient Adding state
  const [addMode, setAddMode] = useState<"staff" | "custom">("staff");
  const [staffQuery, setStaffQuery] = useState("");
  const [staffResults, setStaffResults] = useState<
    Array<{
      id: number;
      front_name: string;
      fname: string;
      lname: string;
      position: string;
      lposition: string;
      part: string;
    }>
  >([]);
  const [searchingStaff, setSearchingStaff] = useState(false);
  const [addingRecipient, setAddingRecipient] = useState(false);
  const [customFrontName, setCustomFrontName] = useState("");
  const [customFname, setCustomFname] = useState("");
  const [customLname, setCustomLname] = useState("");
  const [customPosition, setCustomPosition] = useState("");
  const [customPart, setCustomPart] = useState("");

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

  // Use FileReader Data URLs (with ObjectURL fallback) and auto-switch preview side
  const handleSelectNewTemplateBackFile = (file: File | null) => {
    setNewTplBackFile(file);
    if (!file) {
      setNewTplBackPreviewUrl("");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url =
        typeof reader.result === "string"
          ? reader.result
          : URL.createObjectURL(file);
      setNewTplBackPreviewUrl(url);
      setPreviewSideTrigger((prev) => ({
        side: "back",
        seq: (prev?.seq || 0) + 1,
      }));
    };
    reader.onerror = () => {
      setNewTplBackPreviewUrl(URL.createObjectURL(file));
      setPreviewSideTrigger((prev) => ({
        side: "back",
        seq: (prev?.seq || 0) + 1,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSelectNewTemplateFile = (file: File | null) => {
    setNewTplFile(file);
    if (!file) {
      setNewTplPreviewUrl("");
      return;
    }
    if (!newTplName.trim()) {
      setNewTplName(file.name.replace(/\.[^.]+$/, ""));
    }
    const applyPreview = (url: string) => {
      setNewTplPreviewUrl(url);
      setPreviewSideTrigger((prev) => ({
        side: "front",
        seq: (prev?.seq || 0) + 1,
      }));
      const img = new Image();
      img.onload = () => {
        if (img.naturalHeight > img.naturalWidth) {
          handleChangeOrientation("portrait");
        } else {
          const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
          if (ratio >= 1.62) {
            handleChangeOrientation("landscape-16-9");
          } else if (ratio <= 1.37) {
            handleChangeOrientation("landscape-4-3");
          } else {
            handleChangeOrientation("landscape");
          }
        }
      };
      img.src = url;
    };
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        applyPreview(reader.result);
      } else {
        applyPreview(URL.createObjectURL(file));
      }
    };
    reader.onerror = () => {
      applyPreview(URL.createObjectURL(file));
    };
    reader.readAsDataURL(file);
  };

  const handleSelectExistingTemplate = (id: string) => {
    setTemplateId(id);
    const found = templates.find((t) => String(t.id) === id);
    if (found && !newTplFile) {
      handleChangeOrientation(normalizeOrientation(found._orientation));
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

  const [suggestedPalette, setSuggestedPalette] =
    useState<ColorPaletteSuggestion>(DEFAULT_LIGHT_PALETTE);

  // Automatically analyze the active certificate background image to suggest matching readable text colors
  useEffect(() => {
    if (!showCreate) return;
    let cancelled = false;
    analyzeBackgroundColors(previewTemplateUrl).then((palette) => {
      if (!cancelled) setSuggestedPalette(palette);
    });
    return () => {
      cancelled = true;
    };
  }, [previewTemplateUrl, showCreate]);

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
    setCertType("training");
    setCertTypeLabel("");
    setAllowManualAdd(false);
    setRecipientsOnly(false);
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
    setCertType(((p._cert_type || "training") as CertTypeKey));
    setCertTypeLabel(p._cert_type_label || "");
    setAllowManualAdd(isManualAddAllowed(p));
    setRecipientsOnly(isRecipientsOnlyProject(p));
    setTemplateId(p._cert_template ? String(p._cert_template) : String(templates[0]?.id || ""));
    setSignatureId(p._signature_id ? String(p._signature_id) : String(signatures[0]?.id || ""));
    const orient = normalizeOrientation(p._orientation);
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

      const finalRecipientsOnly = isAdmin
        ? recipientsOnly
        : editingProject
          ? isRecipientsOnlyProject(editingProject)
          : false;
      const finalAllowManualAdd = isAdmin
        ? allowManualAdd
        : editingProject
          ? isManualAddAllowed(editingProject)
          : false;

      const isTrainingType = certType === "training";
      const projectPayload = {
        _project_name: projectName.trim(),
        _details_project: isTrainingType ? details.trim() : "",
        _idp_count_hours: isTrainingType ? idpHours || "0" : "0",
        _training_location: isTrainingType ? location.trim() : "",
        _date_start_training: isTrainingType ? dateStart || null : null,
        _date_end_training: isTrainingType ? dateEnd || null : null,
        _time_start: isTrainingType ? timeStart : "",
        _time_end: isTrainingType ? timeEnd : "",
        _cert_template: finalTemplateId || null,
        _signature_id: signatureId || null,
        _status_publish:
          !isTrainingType || finalRecipientsOnly ? "2" : statusPublish,
        _orientation: orientation,
        _layout_config: JSON.stringify(layoutConfig),
        _cert_back_image: isTrainingType ? finalBackImage : null,
        _cert_type: certType,
        _cert_type_label: certType === "other" ? certTypeLabel.trim() || null : null,
        _allow_manual_add: finalAllowManualAdd ? "1" : "0",
        _recipients_only: finalRecipientsOnly ? "1" : "0",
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

  const handleDuplicateProject = async (p: ProjectRow) => {
    const result = await Swal.fire({
      title: "สำเนาโครงการใบประกาศ",
      text: "ระบุชื่อโครงการใหม่สำหรับสำเนา (ระบบจะคัดลอกรูปแบบใบประกาศ ข้อความ ตำแหน่งจัดวาง ลายเซ็น และตั้งค่าต่างๆ ไปทั้งหมด)",
      input: "text",
      inputValue: `${p._project_name} (สำเนา)`,
      inputPlaceholder: "ชื่อโครงการใหม่",
      showCancelButton: true,
      confirmButtonText: "สร้างสำเนา",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#0b2a5b",
      inputValidator: (val) => {
        if (!val || !val.trim()) return "กรุณาระบุชื่อโครงการ";
        return null;
      },
    });
    if (!result.isConfirmed || !result.value) return;

    const newName = String(result.value).trim();
    swalLoading("กำลังสร้างสำเนาโครงการ...", newName);
    try {
      const { error } = await supabase.from("_project").insert({
        _project_name: newName,
        _details_project: p._details_project || "",
        _idp_count_hours: p._idp_count_hours || "0",
        _training_location: p._training_location || "",
        _user_create: String(user.id),
        _date_start_training: p._date_start_training || null,
        _date_end_training: p._date_end_training || null,
        _time_start: p._time_start || "",
        _time_end: p._time_end || "",
        _cert_template: p._cert_template || null,
        _signature_id: p._signature_id || null,
        _status_publish: p._status_publish || "2",
        _orientation: p._orientation || "landscape",
        _layout_config: p._layout_config || null,
        _cert_back_image: p._cert_back_image || null,
        _cert_type: p._cert_type || "training",
        _cert_type_label: p._cert_type_label || null,
        _allow_manual_add: isAdmin ? p._allow_manual_add || "0" : "0",
        _recipients_only: isAdmin ? p._recipients_only || "0" : "0",
      });
      if (error) {
        swalError("สำเนาโครงการไม่สำเร็จ", error.message);
        return;
      }
      await loadData(true);
      swalSuccess("สำเนาโครงการเรียบร้อยแล้ว", `สร้าง "${newName}" เรียบร้อย`);
    } catch (err) {
      swalError(
        "สำเนาโครงการไม่สำเร็จ",
        err instanceof Error ? err.message : String(err)
      );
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

  const refreshParticipants = async (projectId: number) => {
    const { data } = await supabase
      .from("_user_assign_project")
      .select("*")
      .eq("_project_id", projectId)
      .order("id", { ascending: false });
    setParticipants((data as UserAssignProjectRow[]) || []);
  };

  // Debounced staff Smart Search inside Participants modal
  useEffect(() => {
    if (!viewingProject || addMode !== "staff") return;
    const q = staffQuery.trim();
    if (!q) {
      setStaffResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearchingStaff(true);
      try {
        const res = await fetch(`/api/internal-join/staff?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        setStaffResults(json.staff || []);
      } catch {
        setStaffResults([]);
      } finally {
        setSearchingStaff(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [staffQuery, viewingProject, addMode]);

  const handleAddStaffRecipient = async (staffId: number) => {
    if (!viewingProject || addingRecipient) return;
    setAddingRecipient(true);
    try {
      const res = await fetch("/api/projects/recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: viewingProject.id,
          actorUserId: user.id,
          staffUserId: staffId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        swalWarning("ไม่สามารถเพิ่มรายชื่อได้", json.message || "เกิดข้อผิดพลาด");
        return;
      }
      await refreshParticipants(viewingProject.id);
      swalToast("success", "เพิ่มรายชื่อผู้ได้รับใบประกาศแล้ว");
    } finally {
      setAddingRecipient(false);
    }
  };

  const handleAddCustomRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingProject || addingRecipient) return;
    if (!customFname.trim() || !customLname.trim()) {
      swalWarning("ข้อมูลไม่ครบถ้วน", "กรุณากรอกชื่อและนามสกุล");
      return;
    }
    setAddingRecipient(true);
    try {
      const res = await fetch("/api/projects/recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: viewingProject.id,
          actorUserId: user.id,
          frontName: customFrontName.trim(),
          fname: customFname.trim(),
          lname: customLname.trim(),
          position: customPosition.trim(),
          part: customPart.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        swalWarning("ไม่สามารถเพิ่มรายชื่อได้", json.message || "เกิดข้อผิดพลาด");
        return;
      }
      setCustomFrontName("");
      setCustomFname("");
      setCustomLname("");
      setCustomPosition("");
      setCustomPart("");
      await refreshParticipants(viewingProject.id);
      swalToast("success", "เพิ่มรายชื่อผู้ได้รับใบประกาศแล้ว");
    } finally {
      setAddingRecipient(false);
    }
  };

  const handleRemoveRecipient = async (pt: UserAssignProjectRow) => {
    if (!viewingProject) return;
    const confirm = await Swal.fire({
      icon: "warning",
      title: "ยืนยันลบรายชื่อ?",
      text: `ต้องการลบ "${pt._front_name || ""}${pt._fname || ""} ${pt._lname || ""}" ออกจากรายชื่อผู้ได้รับใบประกาศหรือไม่`,
      showCancelButton: true,
      confirmButtonText: "ลบรายชื่อ",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#dc2626",
    });
    if (!confirm.isConfirmed) return;
    const res = await fetch(
      `/api/projects/recipients?projectId=${viewingProject.id}&assignmentId=${pt.id}&actorUserId=${user.id}`,
      { method: "DELETE" }
    );
    const json = await res.json();
    if (!res.ok || !json.ok) {
      swalError("ลบรายชื่อไม่สำเร็จ", json.message || "เกิดข้อผิดพลาด");
      return;
    }
    await refreshParticipants(viewingProject.id);
    swalToast("success", "ลบรายชื่อเรียบร้อยแล้ว");
  };

  const handlePrintRecipientCert = async (pt: UserAssignProjectRow) => {
    if (!viewingProject) return;
    swalLoading("กำลังสร้างใบประกาศนียบัตร PDF...", "กรุณารอสักครู่");
    try {
      const certData = await buildCertificateDataForAssignment(pt, viewingProject);
      const bytes = await generateCertificatePdfBytes([certData]);
      swalClose();
      openPdfInNewTab(bytes, `cert-${viewingProject.id}-${pt.id}.pdf`);
    } catch (err) {
      swalError(
        "ไม่สามารถสร้างใบประกาศได้",
        err instanceof Error ? err.message : String(err)
      );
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
                  <td className="px-4 py-3 font-medium text-gdms-ink">
                    <div>{p._project_name}</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${getCertTypeOption(p._cert_type).badgeClass}`}
                      >
                        <Award className="w-3 h-3" />
                        {getCertTypeDisplayLabel(p)}
                      </span>
                      {isRecipientsOnlyProject(p) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200">
                          <Lock className="w-3 h-3" /> เฉพาะผู้ได้รับใบประกาศ
                        </span>
                      )}
                      {isManualAddAllowed(p) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                          <UserPlus className="w-3 h-3" /> เพิ่มรายชื่อเองได้
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {(() => {
                      const d = getPageDimensions(p._orientation);
                      return (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                            d.isPortrait
                              ? "bg-amber-50 text-amber-800 border border-amber-200"
                              : "bg-gdms-navy100 text-gdms-navy800"
                          }`}
                        >
                          {d.isPortrait ? (
                            <RectangleVertical className="w-3 h-3" />
                          ) : (
                            <RectangleHorizontal className="w-3 h-3" />
                          )}
                          {d.label}
                        </span>
                      );
                    })()}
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
                    {canEdit && !isRecipientsOnlyProject(p) && (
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
                        onClick={() => handleDuplicateProject(p)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg text-xs font-semibold transition"
                        title="สร้างสำเนาโครงการนี้ (คัดลอกรูปแบบใบประกาศและข้อความทั้งหมด)"
                      >
                        <Copy className="w-3.5 h-3.5 text-sky-600" /> สำเนา
                      </button>
                    )}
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
                {/* Orientation & Aspect Ratio Selector */}
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1.5">
                    รูปแบบและสัดส่วนหน้ากระดาษใบประกาศ
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        {
                          value: "landscape" as CertOrientation,
                          label: "แนวนอน A4",
                          sub: "297×210 mm",
                          portrait: false,
                        },
                        {
                          value: "landscape-4-3" as CertOrientation,
                          label: "แนวนอน 4:3",
                          sub: "สัดส่วน 4:3",
                          portrait: false,
                        },
                        {
                          value: "landscape-16-9" as CertOrientation,
                          label: "แนวนอน 16:9",
                          sub: "จอกว้าง 16:9",
                          portrait: false,
                        },
                        {
                          value: "portrait" as CertOrientation,
                          label: "แนวตั้ง A4",
                          sub: "210×297 mm",
                          portrait: true,
                        },
                      ]
                    ).map((opt) => {
                      const active = orientation === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleChangeOrientation(opt.value)}
                          className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-2 rounded-lg border-2 text-xs font-semibold transition ${
                            active
                              ? "border-gdms-navy800 bg-gdms-navy50 text-gdms-navy800 shadow-xs"
                              : "border-gdms-line bg-white text-gdms-muted hover:border-gdms-navy600/40"
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            {opt.portrait ? (
                              <RectangleVertical className="w-3.5 h-3.5 text-gdms-gold" />
                            ) : (
                              <RectangleHorizontal className="w-3.5 h-3.5 text-gdms-gold" />
                            )}
                            <span>{opt.label}</span>
                            {active && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-gdms-navy800" />
                            )}
                          </div>
                          <span className="text-[10px] font-normal opacity-75">
                            {opt.sub}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Certificate Type Selector */}
                <div className="p-3.5 bg-gdms-navy50/70 rounded-xl border border-gdms-line space-y-2.5">
                  <label className="block text-xs font-semibold text-gdms-navy800 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-gdms-gold" />
                    ประเภทใบประกาศนียบัตร
                  </label>
                  <select
                    value={certType}
                    onChange={(e) => {
                      const next = e.target.value as CertTypeKey;
                      setCertType(next);
                      if (next !== "training") {
                        setIdpHours("0");
                        setTimeStart("");
                        setTimeEnd("");
                      } else {
                        if (!idpHours || idpHours === "0") setIdpHours("6");
                        if (!timeStart) setTimeStart("08:30");
                        if (!timeEnd) setTimeEnd("16:30");
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white text-xs sm:text-sm font-medium text-gdms-navy800 focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                  >
                    {CERT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {certType === "other" && (
                    <input
                      type="text"
                      placeholder="ระบุชื่อประเภทใบประกาศเพิ่มเติม เช่น ใบประกาศจิตอาสา, ใบประกาศวิทยากร..."
                      value={certTypeLabel}
                      onChange={(e) => setCertTypeLabel(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white text-xs focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                  )}
                  <p className="text-[11px] text-gdms-muted">
                    {getCertTypeOption(certType).description}
                  </p>
                </div>

                {/* Admin-only Privacy & Manual Recipient Controls */}
                {isAdmin ? (
                  <div className="p-3.5 bg-amber-50/70 rounded-xl border border-amber-200 space-y-2.5">
                    <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-amber-600" />
                      การกำหนดสิทธิ์โครงการ (เฉพาะผู้ดูแลระบบ)
                    </div>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowManualAdd}
                        onChange={(e) => setAllowManualAdd(e.target.checked)}
                        className="mt-0.5 rounded border-amber-400 text-gdms-navy800 focus:ring-gdms-navy600"
                      />
                      <span className="text-xs text-slate-700 leading-relaxed">
                        <strong className="text-gdms-navy800">
                          อนุญาตให้ผู้สร้างโครงการเพิ่มรายชื่อผู้ได้รับใบประกาศด้วยตนเองได้
                        </strong>
                        <span className="block text-[11px] text-slate-500">
                          ผู้สร้างโครงการสามารถค้นหาบุคลากรหรือกรอกชื่อผู้ได้รับใบประกาศเข้าไปในโครงการได้โดยตรง
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={recipientsOnly}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setRecipientsOnly(checked);
                          if (checked) {
                            setStatusPublish("2");
                            setAllowManualAdd(true);
                          }
                        }}
                        className="mt-0.5 rounded border-amber-400 text-gdms-navy800 focus:ring-gdms-navy600"
                      />
                      <span className="text-xs text-slate-700 leading-relaxed">
                        <strong className="text-rose-700">
                          ไม่ให้ผู้ใช้งานอื่นนอกเหนือจากรายชื่อผู้ได้รับใบประกาศมองเห็นโครงการนี้
                        </strong>
                        <span className="block text-[11px] text-slate-500">
                          ซ่อนโครงการจากผู้ใช้งานทั่วไป เฉพาะผู้ที่มีรายชื่อได้รับใบประกาศเท่านั้นที่จะมองเห็นและสามารถย้อนกลับมาพิมพ์ใบประกาศในภายหลังได้ด้วยตนเอง
                        </span>
                      </span>
                    </label>
                  </div>
                ) : (
                  (allowManualAdd || recipientsOnly) && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-gdms-line text-xs text-slate-600 space-y-1">
                      <div className="font-semibold text-gdms-navy800 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-gdms-gold" />
                        สิทธิ์ที่ผู้ดูแลระบบกำหนดไว้สำหรับโครงการนี้
                      </div>
                      {allowManualAdd && (
                        <div>• อนุญาตให้เพิ่มรายชื่อผู้ได้รับใบประกาศด้วยตนเอง</div>
                      )}
                      {recipientsOnly && (
                        <div>• จำกัดการมองเห็นเฉพาะผู้มีรายชื่อได้รับใบประกาศเท่านั้น</div>
                      )}
                    </div>
                  )
                )}

                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    {certType === "training"
                      ? "ชื่อโครงการ / หลักสูตรอบรม *"
                      : "หัวข้อใบประกาศ (สำหรับแสดงในรายการระบบ) *"}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={
                      certType === "training"
                        ? "เช่น โครงการเสริมสร้างความรู้การพัฒนางานศาลดิจิทัล"
                        : "เช่น ประกาศเกียรติคุณข้าราชการดีเด่น ประจำปี พ.ศ. 2569"
                    }
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                  />
                </div>

                {/* Recipient Name Font Color + Recommended Palette */}
                <div className="p-3 bg-white rounded-xl border border-gdms-line flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gdms-navy800">
                    สีข้อความชื่อผู้ได้รับใบประกาศ
                  </span>
                  <ColorSwatchPicker
                    value={layoutConfig.recipientTextColor || "#0b2a5b"}
                    onChange={(hex) =>
                      setLayoutConfig((prev) => ({
                        ...prev,
                        recipientTextColor: hex,
                      }))
                    }
                    palette={suggestedPalette}
                    pickerTitle="เลือกสีข้อความชื่อผู้ได้รับใบประกาศเอง"
                  />
                </div>

                {certType === "training" ? (
                  <>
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
                  </>
                ) : (
                  /* Custom Text Boxes Manager for Non-Training Certificates */
                  <div className="p-3.5 bg-sky-50/70 rounded-xl border border-sky-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-gdms-navy800 flex items-center gap-1.5">
                        <Type className="w-4 h-4 text-gdms-gold" />
                        ข้อความบนใบประกาศ ({(layoutConfig.customTexts || []).length} กล่อง)
                      </div>
                      <button
                        type="button"
                        onClick={handleAddCustomText}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gdms-navy800 hover:bg-gdms-navy900 text-white text-xs font-semibold transition border-b border-gdms-gold"
                      >
                        <Plus className="w-3.5 h-3.5 text-gdms-goldSoft" /> เพิ่มข้อความ
                      </button>
                    </div>

                    {(layoutConfig.customTexts || []).length === 0 ? (
                      <p className="text-xs text-gdms-muted bg-white/80 rounded-lg p-3 border border-dashed border-sky-200 text-center">
                        กดปุ่ม <strong>&ldquo;+ เพิ่มข้อความ&rdquo;</strong> เพื่อเพิ่มข้อความลงบนใบประกาศ สามารถปรับแบบอักษร ขนาด สี ชิดซ้าย/กลาง/ขวา ตัวหนา และลากยืด-หดกล่องข้อความบนตัวอย่างด้านขวาได้ทันที
                      </p>
                    ) : (
                      <>
                        {/* Box Selector Pills */}
                        <div className="flex flex-wrap gap-1.5">
                          {(layoutConfig.customTexts || []).map((box, idx) => {
                            const active = selectedCustomId === box.id;
                            return (
                              <button
                                key={box.id}
                                type="button"
                                onClick={() => setSelectedCustomId(box.id)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition border ${
                                  active
                                    ? "bg-gdms-navy800 text-white border-gdms-navy800 shadow-xs"
                                    : "bg-white text-gdms-navy800 border-gdms-line hover:bg-gdms-navy50"
                                }`}
                              >
                                ข้อความ #{idx + 1}
                              </button>
                            );
                          })}
                        </div>

                        {/* Selected Custom Text Box Editor */}
                        {(() => {
                          const activeBox =
                            (layoutConfig.customTexts || []).find(
                              (b) => b.id === selectedCustomId
                            ) || (layoutConfig.customTexts || [])[0];
                          if (!activeBox) return null;
                          return (
                            <div className="bg-white rounded-xl border border-gdms-line p-3 space-y-2.5">
                              <textarea
                                rows={2}
                                value={activeBox.text}
                                onChange={(e) =>
                                  handleUpdateCustomText(activeBox.id, {
                                    text: e.target.value,
                                  })
                                }
                                placeholder="พิมพ์ข้อความที่ต้องการแสดงบนใบประกาศ..."
                                className="w-full px-3 py-2 rounded-lg border border-gdms-line text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                              />

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[11px] font-semibold text-gdms-muted mb-1">
                                    แบบอักษร
                                  </label>
                                  <select
                                    value={activeBox.fontFamily}
                                    onChange={(e) =>
                                      handleUpdateCustomText(activeBox.id, {
                                        fontFamily: e.target.value as CustomTextFont,
                                      })
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-gdms-line bg-white text-xs"
                                  >
                                    {CUSTOM_FONT_OPTIONS.map((f) => (
                                      <option key={f.value} value={f.value}>
                                        {f.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-gdms-muted mb-1">
                                    ขนาดอักษร (pt) — หรือดึงมุมขวาล่างในตัวอย่าง
                                  </label>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdateCustomText(activeBox.id, {
                                          fontSize: Math.max(12, activeBox.fontSize - 2),
                                        })
                                      }
                                      className="px-2 py-1 rounded border border-gdms-line hover:bg-gdms-navy50 text-xs font-bold"
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      min={12}
                                      max={88}
                                      value={activeBox.fontSize}
                                      onChange={(e) =>
                                        handleUpdateCustomText(activeBox.id, {
                                          fontSize: Math.max(
                                            12,
                                            Math.min(88, Number(e.target.value) || 24)
                                          ),
                                        })
                                      }
                                      className="w-full px-2 py-1 rounded-lg border border-gdms-line text-center text-xs font-mono"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdateCustomText(activeBox.id, {
                                          fontSize: Math.min(88, activeBox.fontSize + 2),
                                        })
                                      }
                                      className="px-2 py-1 rounded border border-gdms-line hover:bg-gdms-navy50 text-xs font-bold"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gdms-line/60">
                                {/* Alignment + Bold */}
                                <div className="flex items-center gap-1">
                                  {(
                                    [
                                      { v: "left", icon: AlignLeft, title: "ชิดซ้าย" },
                                      { v: "center", icon: AlignCenter, title: "กึ่งกลาง" },
                                      { v: "right", icon: AlignRight, title: "ชิดขวา" },
                                    ] as Array<{
                                      v: CustomTextAlign;
                                      icon: typeof AlignLeft;
                                      title: string;
                                    }>
                                  ).map(({ v, icon: Icon, title }) => (
                                    <button
                                      key={v}
                                      type="button"
                                      title={title}
                                      onClick={() =>
                                        handleUpdateCustomText(activeBox.id, { align: v })
                                      }
                                      className={`p-1.5 rounded-lg border transition ${
                                        activeBox.align === v
                                          ? "bg-gdms-navy800 text-white border-gdms-navy800"
                                          : "bg-white text-gdms-navy800 border-gdms-line hover:bg-gdms-navy50"
                                      }`}
                                    >
                                      <Icon className="w-3.5 h-3.5" />
                                    </button>
                                  ))}

                                  <button
                                    type="button"
                                    title="ตัวหนา"
                                    onClick={() =>
                                      handleUpdateCustomText(activeBox.id, {
                                        bold: !activeBox.bold,
                                      })
                                    }
                                    className={`px-2 py-1.5 rounded-lg border text-xs font-bold transition flex items-center gap-1 ${
                                      activeBox.bold
                                        ? "bg-gdms-navy800 text-white border-gdms-navy800"
                                        : "bg-white text-gdms-navy800 border-gdms-line hover:bg-gdms-navy50"
                                    }`}
                                  >
                                    <Bold className="w-3.5 h-3.5" />
                                    หนา
                                  </button>
                                </div>

                                {/* Color Picker + Background-Matched Recommendations + Delete */}
                                <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto justify-between sm:justify-end">
                                  <ColorSwatchPicker
                                    value={activeBox.color || "#0b2a5b"}
                                    onChange={(hex) =>
                                      handleUpdateCustomText(activeBox.id, {
                                        color: hex,
                                      })
                                    }
                                    palette={suggestedPalette}
                                    pickerTitle="เลือกสีตัวอักษรเอง"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCustomText(activeBox.id)}
                                    className="ml-1 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition"
                                    title="ลบกล่องข้อความนี้"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                )}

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
                      disabled={
                        layoutConfig.showSignatureImage === false &&
                        layoutConfig.showSignerName === false
                      }
                      className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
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

                {/* Signature & Signer Name Display Toggles + Text Color */}
                <div className="p-3 bg-white rounded-xl border border-gdms-line space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-5">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-gdms-navy800 select-none">
                      <input
                        type="checkbox"
                        checked={layoutConfig.showSignatureImage !== false}
                        onChange={(e) =>
                          setLayoutConfig((prev) => ({
                            ...prev,
                            showSignatureImage: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 rounded border-gdms-line text-gdms-navy800 focus:ring-gdms-navy600"
                      />
                      <span>แสดงลายเซ็นผู้ลงนามในใบประกาศ</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-gdms-navy800 select-none">
                      <input
                        type="checkbox"
                        checked={layoutConfig.showSignerName !== false}
                        onChange={(e) =>
                          setLayoutConfig((prev) => ({
                            ...prev,
                            showSignerName: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 rounded border-gdms-line text-gdms-navy800 focus:ring-gdms-navy600"
                      />
                      <span>แสดงชื่อผู้ลงนาม (และตำแหน่ง) ในใบประกาศ</span>
                    </label>
                    {layoutConfig.showSignatureImage === false &&
                      layoutConfig.showSignerName === false && (
                        <span className="text-[11px] text-amber-700 font-medium sm:ml-auto">
                          ซ่อนทั้งลายเซ็นและชื่อผู้ลงนามแล้ว
                        </span>
                      )}
                  </div>

                  {layoutConfig.showSignatureImage !== false && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gdms-line/60">
                        <span className="text-xs font-medium text-gdms-muted">
                          สีลายเซ็น
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setLayoutConfig((prev) => ({ ...prev, signatureColor: "" }))
                            }
                            className={`px-2 py-0.5 rounded-full border text-[11px] font-medium transition ${
                              layoutConfig.signatureColor
                                ? "border-gdms-line text-gdms-muted hover:bg-gdms-navy50"
                                : "border-gdms-navy800 bg-gdms-navy800 text-white"
                            }`}
                          >
                            สีเดิม
                          </button>
                          <ColorSwatchPicker
                            value={layoutConfig.signatureColor || "#000000"}
                            onChange={(hex) =>
                              setLayoutConfig((prev) => ({ ...prev, signatureColor: hex }))
                            }
                            palette={suggestedPalette}
                            pickerTitle="เลือกสีลายเซ็นเอง"
                            compact
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="signature-size"
                          className="text-xs font-medium text-gdms-muted"
                        >
                          ขนาดลายเซ็น
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id="signature-size"
                            type="range"
                            min={SIGNATURE_SIZE_MIN}
                            max={SIGNATURE_SIZE_MAX}
                            step={5}
                            value={normalizeSignatureSize(layoutConfig.signatureSize)}
                            onChange={(e) => {
                              const signatureSize = Number(e.target.value);
                              setLayoutConfig((prev) => ({ ...prev, signatureSize }));
                            }}
                            className="w-40 accent-gdms-navy800"
                          />
                          <span className="w-10 text-right text-xs font-mono text-gdms-navy800">
                            {normalizeSignatureSize(layoutConfig.signatureSize)}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLayoutConfig((prev) => ({ ...prev, signatureSize: 100 }))
                            }
                            className="text-[11px] text-gdms-navy800 hover:underline font-medium"
                          >
                            รีเซ็ต
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {layoutConfig.showSignerName !== false && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gdms-line/60">
                      <span className="text-xs font-medium text-gdms-muted">
                        สีตัวอักษรชื่อผู้ลงนามและตำแหน่ง
                      </span>
                      <ColorSwatchPicker
                        value={layoutConfig.signerTextColor || "#1d2433"}
                        onChange={(hex) =>
                          setLayoutConfig((prev) => ({
                            ...prev,
                            signerTextColor: hex,
                          }))
                        }
                        palette={suggestedPalette}
                        pickerTitle="เลือกสีตัวอักษรชื่อผู้ลงนามเอง"
                      />
                    </div>
                  )}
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
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          const picked = e.target.files?.[0] || null;
                          if (picked) handleSelectNewTemplateFile(picked);
                          e.currentTarget.value = "";
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {newTplPreviewUrl && (
                    <div className="flex items-center gap-2.5 pt-1">
                      <img
                        src={newTplPreviewUrl}
                        alt="ตัวอย่างภาพด้านหน้า"
                        className="h-12 w-16 object-cover rounded border border-gdms-gold/60 bg-white shadow-xs"
                      />
                      <span className="text-[11px] text-emerald-700 font-medium">
                        โหลดภาพด้านหน้าเรียบร้อยแล้ว (แสดงตัวอย่างด้านขวา)
                      </span>
                    </div>
                  )}
                </div>

                {/* Project-specific Back-Side Image (Training Certificates Only) */}
                {certType === "training" && (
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
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          const picked = e.target.files?.[0] || null;
                          if (picked) handleSelectNewTemplateBackFile(picked);
                          e.currentTarget.value = "";
                        }}
                        className="hidden"
                      />
                    </label>
                    {newTplBackPreviewUrl && (
                      <div className="flex items-center gap-2.5 pt-1">
                        <img
                          src={newTplBackPreviewUrl}
                          alt="ตัวอย่างภาพด้านหลัง"
                          className="h-12 w-16 object-cover rounded border border-gdms-gold/60 bg-white shadow-xs"
                        />
                        <span className="text-[11px] text-emerald-700 font-medium">
                          โหลดภาพด้านหลังเรียบร้อยแล้ว (แสดงตัวอย่างด้านขวา)
                        </span>
                      </div>
                    )}
                  </div>
                )}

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
                  certType={certType}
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
                  selectedCustomId={selectedCustomId}
                  onSelectCustomId={setSelectedCustomId}
                  previewSideTrigger={previewSideTrigger}
                />
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Participants / Manual Recipients Modal */}
      {viewingProject && (() => {
        const canManageRecipients =
          isAdmin ||
          (String(viewingProject._user_create) === String(user.id) &&
            isManualAddAllowed(viewingProject));
        return (
        <div className="fixed inset-0 bg-gdms-navy900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-4xl w-full shadow-2xl max-h-[88vh] flex flex-col overflow-hidden border border-gdms-gold/40">
            <div className="bg-gdms-navy800 text-white px-6 py-4 flex items-center justify-between gap-3 border-b-2 border-gdms-gold">
              <div className="min-w-0">
                <h3 className="text-base font-bold">
                  {isTrainingCert(viewingProject)
                    ? `รายชื่อผู้เข้าร่วมอบรม (${participants.length} คน)`
                    : `รายชื่อผู้ได้รับใบประกาศ (${participants.length} คน)`}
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
                  onClick={() => {
                    setViewingProject(null);
                    setStaffQuery("");
                    setStaffResults([]);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold transition"
                >
                  ปิด
                </button>
              </div>
            </div>

            {canManageRecipients && (
              <div className="p-4 bg-gdms-navy50/70 border-b border-gdms-line space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-gdms-navy800 flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-gdms-gold" />
                    เพิ่มรายชื่อผู้ได้รับใบประกาศด้วยตนเอง
                  </div>
                  <div className="flex rounded-lg bg-white border border-gdms-line p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setAddMode("staff")}
                      className={`px-3 py-1 rounded-md font-semibold transition ${
                        addMode === "staff"
                          ? "bg-gdms-navy800 text-white"
                          : "text-gdms-muted hover:text-gdms-navy800"
                      }`}
                    >
                      ค้นหาบุคลากรในระบบ
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddMode("custom")}
                      className={`px-3 py-1 rounded-md font-semibold transition ${
                        addMode === "custom"
                          ? "bg-gdms-navy800 text-white"
                          : "text-gdms-muted hover:text-gdms-navy800"
                      }`}
                    >
                      พิมพ์เพิ่มรายชื่อเอง
                    </button>
                  </div>
                </div>

                {addMode === "staff" ? (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="w-4 h-4 text-gdms-muted absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={staffQuery}
                        onChange={(e) => setStaffQuery(e.target.value)}
                        placeholder="พิมพ์ชื่อ นามสกุล หรือฝ่าย/กลุ่มงาน เพื่อค้นหาบุคลากรในระบบ..."
                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-gdms-line bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                      />
                    </div>
                    {searchingStaff && (
                      <div className="text-xs text-gdms-muted flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> กำลังค้นหา...
                      </div>
                    )}
                    {staffResults.length > 0 && (
                      <div className="max-h-40 overflow-y-auto bg-white rounded-lg border border-gdms-line divide-y divide-gdms-line/60">
                        {staffResults.map((st) => {
                          const alreadyAdded = participants.some(
                            (p) => String(p._user_id) === String(st.id)
                          );
                          return (
                            <div
                              key={st.id}
                              className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-gdms-navy50/50"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-gdms-ink">
                                  {st.front_name}
                                  {st.fname} {st.lname}
                                </div>
                                <div className="text-[11px] text-gdms-muted truncate">
                                  {st.position} {st.lposition}{" "}
                                  {st.part ? `• ${st.part}` : ""}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={alreadyAdded || addingRecipient}
                                onClick={() => handleAddStaffRecipient(st.id)}
                                className={`px-3 py-1 rounded-lg font-semibold shrink-0 transition ${
                                  alreadyAdded
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default"
                                    : "bg-gdms-navy800 hover:bg-gdms-navy900 text-white"
                                }`}
                              >
                                {alreadyAdded ? "เพิ่มแล้ว" : "+ เพิ่ม"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <form
                    onSubmit={handleAddCustomRecipient}
                    className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end"
                  >
                    <input
                      type="text"
                      placeholder="คำนำหน้า (เช่น นาย)"
                      value={customFrontName}
                      onChange={(e) => setCustomFrontName(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gdms-line bg-white text-xs"
                    />
                    <input
                      type="text"
                      required
                      placeholder="ชื่อ *"
                      value={customFname}
                      onChange={(e) => setCustomFname(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gdms-line bg-white text-xs"
                    />
                    <input
                      type="text"
                      required
                      placeholder="นามสกุล *"
                      value={customLname}
                      onChange={(e) => setCustomLname(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gdms-line bg-white text-xs"
                    />
                    <input
                      type="text"
                      placeholder="ตำแหน่ง (ถ้ามี)"
                      value={customPosition}
                      onChange={(e) => setCustomPosition(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gdms-line bg-white text-xs"
                    />
                    <input
                      type="text"
                      placeholder="ฝ่าย/หน่วยงาน"
                      value={customPart}
                      onChange={(e) => setCustomPart(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gdms-line bg-white text-xs"
                    />
                    <button
                      type="submit"
                      disabled={addingRecipient}
                      className="px-3 py-1.5 rounded-lg bg-gdms-navy800 hover:bg-gdms-navy900 text-white text-xs font-semibold transition disabled:opacity-50"
                    >
                      {addingRecipient ? "กำลังเพิ่ม..." : "+ เพิ่มรายชื่อ"}
                    </button>
                  </form>
                )}
              </div>
            )}

            <div className="overflow-y-auto flex-1">
              <table className="w-full text-sm text-left">
                <thead className="bg-gdms-navy50 text-gdms-navy800 font-semibold sticky top-0 border-b border-gdms-line">
                  <tr>
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">ชื่อ-นามสกุล</th>
                    <th className="px-4 py-2.5">ตำแหน่ง</th>
                    <th className="px-4 py-2.5">ฝ่าย/กลุ่มงาน</th>
                    <th className="px-4 py-2.5 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gdms-line/60">
                  {participants.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-xs text-gdms-muted"
                      >
                        ยังไม่มีรายชื่อในโครงการนี้
                      </td>
                    </tr>
                  ) : (
                    participants.map((pt, i) => (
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
                        <td className="px-4 py-2 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => handlePrintRecipientCert(pt)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gdms-navy50 hover:bg-gdms-navy100 text-gdms-navy800 text-xs font-semibold transition"
                            title="พิมพ์ใบประกาศของบุคคลนี้"
                          >
                            <Printer className="w-3 h-3 text-gdms-gold" /> พิมพ์
                          </button>
                          {canManageRecipients && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRecipient(pt)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition"
                              title="ลบรายชื่อ"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
