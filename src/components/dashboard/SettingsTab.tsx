"use client";

import { useEffect, useState } from "react";
import {
  Plus,
  Upload,
  Loader2,
  Star,
  CheckCircle2,
  Sparkles,
  Image as ImageIcon,
  PenTool,
  FileBadge,
  ListChecks,
  Sliders,
  RectangleHorizontal,
  RectangleVertical,
} from "lucide-react";
import {
  supabase,
  resolveAssetUrl,
  LookupRow,
  SignatureRow,
  CertTemplateRow,
} from "@/lib/supabase";
import {
  analyzeAndRemoveSignatureBackground,
  ProcessedSignatureResult,
} from "@/lib/removeBackground";
import { CertOrientation } from "@/lib/pdf";

type SettingSection =
  | "signature"
  | "template"
  | "front_name"
  | "position"
  | "lposition"
  | "part";

export function SettingsTab() {
  const [section, setSection] = useState<SettingSection>("signature");
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<LookupRow[]>([]);
  const [signatures, setSignatures] = useState<SignatureRow[]>([]);
  const [templates, setTemplates] = useState<CertTemplateRow[]>([]);
  const [newText, setNewText] = useState("");
  const [settingDefaultId, setSettingDefaultId] = useState<number | null>(null);

  // Signature upload + automatic background removal state
  const [signName, setSignName] = useState("");
  const [signPos1, setSignPos1] = useState("");
  const [signPos2, setSignPos2] = useState("");
  const [signPos3, setSignPos3] = useState("");
  const [setAsDefaultOnUpload, setSetAsDefaultOnUpload] = useState(true);
  const [rawSignFile, setRawSignFile] = useState<File | null>(null);
  const [bgRemoveEnabled, setBgRemoveEnabled] = useState(true);
  const [bgThreshold, setBgThreshold] = useState(44);
  const [autoTrim, setAutoTrim] = useState(true);
  const [processingBg, setProcessingBg] = useState(false);
  const [processedSign, setProcessedSign] = useState<ProcessedSignatureResult | null>(null);
  const [uploadingSign, setUploadingSign] = useState(false);

  // Template upload + preview state (front & optional back)
  const [tplName, setTplName] = useState("");
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [tplPreviewUrl, setTplPreviewUrl] = useState("");
  const [tplBackFile, setTplBackFile] = useState<File | null>(null);
  const [tplBackPreviewUrl, setTplBackPreviewUrl] = useState("");
  const [tplOrientation, setTplOrientation] = useState<CertOrientation>("landscape");
  const [uploadingTpl, setUploadingTpl] = useState(false);

  const loadSection = async (sec: SettingSection) => {
    setLoading(true);
    try {
      if (sec === "signature") {
        const { data } = await supabase
          .from("_signature")
          .select("*")
          .order("id", { ascending: false });
        setSignatures((data as SignatureRow[]) || []);
      } else if (sec === "template") {
        const { data } = await supabase
          .from("_cert_template")
          .select("*")
          .order("id", { ascending: false });
        setTemplates((data as CertTemplateRow[]) || []);
      } else {
        const table = `_${sec}`;
        const { data } = await supabase
          .from(table)
          .select("*")
          .order("id", { ascending: true });
        setItems((data as LookupRow[]) || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSection(section);
  }, [section]);

  // Re-run automatic background detection & removal whenever file or tuning changes
  useEffect(() => {
    let cancelled = false;
    if (!rawSignFile) {
      setProcessedSign(null);
      return;
    }

    setProcessingBg(true);
    analyzeAndRemoveSignatureBackground(rawSignFile, {
      threshold: bgThreshold,
      enabled: bgRemoveEnabled,
      autoTrim,
    })
      .then((res) => {
        if (!cancelled) {
          setProcessedSign((prev) => {
            if (prev) {
              URL.revokeObjectURL(prev.previewUrl);
              URL.revokeObjectURL(prev.originalPreviewUrl);
            }
            return res;
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          alert("ไม่สามารถประมวลผลภาพลายเซ็นได้: " + (err instanceof Error ? err.message : String(err)));
        }
      })
      .finally(() => {
        if (!cancelled) setProcessingBg(false);
      });

    return () => {
      cancelled = true;
    };
  }, [rawSignFile, bgRemoveEnabled, bgThreshold, autoTrim]);

  // Cleanup template preview URLs
  useEffect(() => {
    return () => {
      if (tplPreviewUrl) URL.revokeObjectURL(tplPreviewUrl);
    };
  }, [tplPreviewUrl]);

  useEffect(() => {
    return () => {
      if (tplBackPreviewUrl) URL.revokeObjectURL(tplBackPreviewUrl);
    };
  }, [tplBackPreviewUrl]);

  const handleSelectTplBackFile = (file: File | null) => {
    if (tplBackPreviewUrl) URL.revokeObjectURL(tplBackPreviewUrl);
    setTplBackFile(file);
    if (!file) {
      setTplBackPreviewUrl("");
      return;
    }
    setTplBackPreviewUrl(URL.createObjectURL(file));
  };

  const handleSetDefaultSignature = async (targetId: number) => {
    setSettingDefaultId(targetId);
    try {
      // Clear current default(s)
      await supabase
        .from("_signature")
        .update({ _signature_work_now: "0" })
        .eq("_signature_work_now", "1");

      // Set selected signature as default
      const { error } = await supabase
        .from("_signature")
        .update({ _signature_work_now: "1", _signature_self_select: "1" })
        .eq("id", targetId);

      if (error) {
        alert("ตั้งค่าลายเซ็นพื้นฐานไม่สำเร็จ: " + error.message);
        return;
      }

      setSignatures((prev) =>
        prev.map((s) => ({
          ...s,
          _signature_work_now: s.id === targetId ? "1" : "0",
        }))
      );
    } finally {
      setSettingDefaultId(null);
    }
  };

  const handleAddLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    const table = `_${section}`;
    const col = `_${section}`;
    const { error } = await supabase
      .from(table)
      .insert({ [col]: newText.trim(), _use: "1" });
    if (error) {
      alert("เพิ่มข้อมูลไม่สำเร็จ: " + error.message);
      return;
    }
    setNewText("");
    loadSection(section);
  };

  const handleAddSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signName.trim() || !rawSignFile) {
      alert("กรุณากรอกชื่อผู้ลงนามและเลือกไฟล์รูปลายเซ็น");
      return;
    }
    setUploadingSign(true);
    try {
      const fileToUpload = processedSign ? processedSign.file : rawSignFile;
      const ext = fileToUpload.name.split(".").pop() || "png";
      const fileName = `sign-${Date.now()}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from("sign")
        .upload(fileName, fileToUpload, { upsert: true });
      if (upErr) {
        alert("อัปโหลดรูปลายเซ็นไม่สำเร็จ: " + upErr.message);
        return;
      }
      const { data: pubUrl } = supabase.storage.from("sign").getPublicUrl(fileName);

      if (setAsDefaultOnUpload) {
        await supabase
          .from("_signature")
          .update({ _signature_work_now: "0" })
          .eq("_signature_work_now", "1");
      }

      const { error } = await supabase.from("_signature").insert({
        _signature_self_sign_name: signName.trim(),
        _signature_self_sign_position: signPos1.trim(),
        _signature_self_sign_position_2: signPos2.trim() || null,
        _signature_self_sign_position_3: signPos3.trim() || null,
        _signature_self_file_name: fileToUpload.name,
        _signature_self_file_real_name: pubUrl.publicUrl,
        _signature_self_file_path: "",
        _signature_self_select: "1",
        _signature_work_now: setAsDefaultOnUpload ? "1" : "0",
      });

      if (error) {
        alert("บันทึกลายเซ็นไม่สำเร็จ: " + error.message);
        return;
      }

      setSignName("");
      setSignPos1("");
      setSignPos2("");
      setSignPos3("");
      setRawSignFile(null);
      setProcessedSign(null);
      await loadSection("signature");
    } finally {
      setUploadingSign(false);
    }
  };

  const handleSelectTplFile = (file: File | null) => {
    if (tplPreviewUrl) URL.revokeObjectURL(tplPreviewUrl);
    setTplFile(file);
    if (!file) {
      setTplPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(file);
    setTplPreviewUrl(url);
    if (!tplName.trim()) {
      setTplName(file.name.replace(/\.[^.]+$/, ""));
    }
    const img = new Image();
    img.onload = () => {
      setTplOrientation(img.naturalHeight > img.naturalWidth ? "portrait" : "landscape");
    };
    img.src = url;
  };

  const handleAddTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || !tplFile) {
      alert("กรุณากรอกชื่อเทมเพลตและเลือกไฟล์รูปภาพ");
      return;
    }
    setUploadingTpl(true);
    try {
      const ext = tplFile.name.split(".").pop() || "jpg";
      const fileName = `cert-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("cert")
        .upload(fileName, tplFile, { upsert: true });
      if (upErr) {
        alert("อัปโหลดเทมเพลตไม่สำเร็จ: " + upErr.message);
        return;
      }
      const { data: pubUrl } = supabase.storage.from("cert").getPublicUrl(fileName);

      let backPublicUrl: string | null = null;
      if (tplBackFile) {
        const backExt = tplBackFile.name.split(".").pop() || "jpg";
        const backFileName = `cert-back-${Date.now()}.${backExt}`;
        const { error: backErr } = await supabase.storage
          .from("cert")
          .upload(backFileName, tplBackFile, { upsert: true });
        if (backErr) {
          alert("อัปโหลดภาพด้านหลังไม่สำเร็จ: " + backErr.message);
          return;
        }
        const { data: backPub } = supabase.storage
          .from("cert")
          .getPublicUrl(backFileName);
        backPublicUrl = backPub.publicUrl;
      }

      const { error } = await supabase.from("_cert_template").insert({
        _cert_template_name: tplName.trim(),
        _cert_template_real_name: pubUrl.publicUrl,
        _cert_template_path_file: "",
        _cert_template_lname_file: `.${ext}`,
        _user_upload: "1",
        _use: "1",
        _orientation: tplOrientation,
        _cert_template_back_file: backPublicUrl,
      });

      if (error) {
        alert("บันทึกเทมเพลตไม่สำเร็จ: " + error.message);
        return;
      }
      setTplName("");
      handleSelectTplFile(null);
      handleSelectTplBackFile(null);
      await loadSection("template");
    } finally {
      setUploadingTpl(false);
    }
  };

  const tabs: { key: SettingSection; label: string; icon: React.ReactNode }[] = [
    { key: "signature", label: "ลายเซ็นผู้ลงนาม", icon: <PenTool className="w-3.5 h-3.5" /> },
    { key: "template", label: "แบบใบประกาศ", icon: <FileBadge className="w-3.5 h-3.5" /> },
    { key: "front_name", label: "คำนำหน้า", icon: <ListChecks className="w-3.5 h-3.5" /> },
    { key: "position", label: "ตำแหน่ง", icon: <ListChecks className="w-3.5 h-3.5" /> },
    { key: "lposition", label: "ระดับตำแหน่ง", icon: <ListChecks className="w-3.5 h-3.5" /> },
    { key: "part", label: "ฝ่าย/กลุ่มงาน", icon: <ListChecks className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-4">
      {/* Header & GDMS Tabs */}
      <div className="bg-white rounded-xl border border-gdms-line shadow-sm overflow-hidden">
        <div className="bg-gdms-navy800 text-white px-5 py-3.5 border-b-2 border-gdms-gold flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-base font-bold tracking-wide">ตั้งค่าระบบ e-Certificate</h2>
            <p className="text-xs text-gdms-goldSoft">
              จัดการลายเซ็นผู้ลงนาม แบบใบประกาศ และข้อมูลพื้นฐานของหน่วยงาน
            </p>
          </div>
        </div>
        <div className="p-3 bg-gdms-navy50 flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setSection(t.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                section === t.key
                  ? "bg-gdms-navy800 text-white shadow-xs ring-1 ring-gdms-gold/70"
                  : "bg-white text-gdms-navy800 border border-gdms-line hover:bg-gdms-navy100/70"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Card */}
      <div className="bg-white p-5 sm:p-6 rounded-xl border border-gdms-line shadow-sm">
        {loading ? (
          <div className="p-10 text-center text-gdms-muted flex items-center justify-center gap-2 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-gdms-navy800" /> กำลังโหลดข้อมูล...
          </div>
        ) : section === "signature" ? (
          <div className="space-y-8">
            {/* Section 1: Clickable Default Signature Picker */}
            <div>
              <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                <div className="border-l-4 border-gdms-gold pl-3">
                  <h3 className="text-base font-bold text-gdms-navy800">
                    เลือกลายเซ็นค่าพื้นฐานของระบบ ({signatures.length} รายการ)
                  </h3>
                  <p className="text-xs text-gdms-muted">
                    คลิกที่การ์ดหรือภาพลายเซ็นใดก็ได้ เพื่อกำหนดเป็นลายเซ็นผู้ลงนามค่าพื้นฐานปัจจุบัน
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {signatures.map((s) => {
                  const isDefault = s._signature_work_now === "1";
                  const isUpdating = settingDefaultId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSetDefaultSignature(s.id)}
                      disabled={isUpdating}
                      className={`group relative text-left rounded-xl p-4 transition-all border-2 ${
                        isDefault
                          ? "border-gdms-gold bg-gdms-navy50/70 shadow-md ring-2 ring-gdms-gold/30"
                          : "border-gdms-line bg-white hover:border-gdms-navy600 hover:shadow-sm"
                      }`}
                    >
                      {/* Top Status Badge */}
                      <div className="flex items-center justify-between mb-2">
                        {isDefault ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gdms-navy800 text-gdms-goldSoft text-[11px] font-bold">
                            <Star className="w-3 h-3 fill-gdms-goldSoft" />
                            ค่าพื้นฐานปัจจุบัน
                          </span>
                        ) : (
                          <span className="text-[11px] text-gdms-muted group-hover:text-gdms-navy800 font-medium transition">
                            คลิกเพื่อตั้งเป็นค่าพื้นฐาน
                          </span>
                        )}

                        {isUpdating ? (
                          <Loader2 className="w-4 h-4 animate-spin text-gdms-navy800" />
                        ) : isDefault ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                        ) : null}
                      </div>

                      {/* Signature Image on subtle light stage */}
                      <div className="h-20 w-full rounded-lg bg-checkerboard border border-gdms-line/70 flex items-center justify-center p-2 mb-3">
                        <img
                          src={resolveAssetUrl(
                            s._signature_self_file_path,
                            s._signature_self_file_real_name
                          )}
                          alt={s._signature_self_sign_name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>

                      <div className="text-center space-y-0.5">
                        <div className="font-bold text-sm text-gdms-navy800">
                          {s._signature_self_sign_name}
                        </div>
                        <div className="text-xs text-gdms-muted">
                          {s._signature_self_sign_position}
                        </div>
                        {s._signature_self_sign_position_2 && (
                          <div className="text-[11px] text-gdms-muted">
                            {s._signature_self_sign_position_2}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section 2: Import New Signature with Auto Background Detection & Removal */}
            <div className="border-t border-gdms-line pt-6">
              <div className="border-l-4 border-gdms-gold pl-3 mb-4">
                <h3 className="text-base font-bold text-gdms-navy800 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-gdms-gold" />
                  นำเข้าลายเซ็นผู้ลงนามใหม่ (ตรวจสอบและลบพื้นหลังอัตโนมัติ)
                </h3>
                <p className="text-xs text-gdms-muted">
                  รองรับทั้งไฟล์ JPG และ PNG ระบบจะตรวจสอบพื้นหลังภาพและลบพื้นหลังให้อัตโนมัติพร้อมแสดงตัวอย่างก่อนบันทึก
                </p>
              </div>

              <form
                onSubmit={handleAddSignature}
                className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 bg-gdms-navy50/70 rounded-xl border border-gdms-line text-sm"
              >
                {/* Form Fields */}
                <div className="lg:col-span-6 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      ชื่อ-สกุล ผู้ลงนาม *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="เช่น นายธีรทัย เจริญวงศ์"
                      value={signName}
                      onChange={(e) => setSignName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      ตำแหน่งบรรทัดที่ 1 *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="เช่น เลขาธิการสำนักงานศาลยุติธรรม"
                      value={signPos1}
                      onChange={(e) => setSignPos1(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                        ตำแหน่งบรรทัดที่ 2 (ถ้ามี)
                      </label>
                      <input
                        type="text"
                        placeholder="ตำแหน่งเพิ่มเติม"
                        value={signPos2}
                        onChange={(e) => setSignPos2(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                        ตำแหน่งบรรทัดที่ 3 (ถ้ามี)
                      </label>
                      <input
                        type="text"
                        placeholder="ตำแหน่งเพิ่มเติม"
                        value={signPos3}
                        onChange={(e) => setSignPos3(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                      />
                    </div>
                  </div>

                  {/* File Picker */}
                  <div>
                    <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                      ไฟล์รูปลายเซ็น (JPG / PNG) *
                    </label>
                    <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg border-2 border-dashed border-gdms-navy600/40 bg-white hover:bg-gdms-navy50 cursor-pointer transition text-xs font-semibold text-gdms-navy800">
                      <Upload className="w-4 h-4 text-gdms-gold" />
                      <span className="truncate">
                        {rawSignFile
                          ? `เลือกไฟล์แล้ว: ${rawSignFile.name}`
                          : "คลิกเพื่อเลือกไฟล์ลายเซ็น (JPG หรือ PNG)..."}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        onChange={(e) => setRawSignFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium text-gdms-navy800 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={setAsDefaultOnUpload}
                      onChange={(e) => setSetAsDefaultOnUpload(e.target.checked)}
                      className="rounded border-gdms-line text-gdms-navy800 focus:ring-gdms-navy600"
                    />
                    ตั้งเป็นลายเซ็นค่าพื้นฐานทันทีหลังบันทึก
                  </label>

                  <button
                    type="submit"
                    disabled={uploadingSign || processingBg || !rawSignFile}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gdms-navy800 hover:bg-gdms-navy900 text-white rounded-lg font-semibold text-sm transition border-b-2 border-gdms-gold disabled:opacity-50"
                  >
                    {uploadingSign ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4 text-gdms-goldSoft" />
                    )}
                    {uploadingSign ? "กำลังอัปโหลดขึ้น Neon Storage..." : "บันทึกลายเซ็น"}
                  </button>
                </div>

                {/* Live Signature Preview & Background Removal Studio */}
                <div className="lg:col-span-6 bg-white rounded-xl border border-gdms-line p-4 flex flex-col justify-between space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gdms-navy800 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-gdms-gold" />
                      ตัวอย่างภาพลายเซ็น & เครื่องมือลบพื้นหลัง
                    </span>
                    {processedSign && (
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          processedSign.backgroundRemoved
                            ? "bg-emerald-100 text-emerald-800"
                            : processedSign.hadBackground
                              ? "bg-amber-100 text-amber-800"
                              : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {processedSign.backgroundRemoved
                          ? "ตรวจพบพื้นหลัง • ลบอัตโนมัติแล้ว"
                          : processedSign.hadBackground
                            ? "ปิดการลบพื้นหลัง"
                            : "พื้นโปร่งใสอยู่แล้ว"}
                      </span>
                    )}
                  </div>

                  {processingBg ? (
                    <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-gdms-muted gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-gdms-navy800" />
                      กำลังตรวจสอบและลบพื้นหลังภาพ...
                    </div>
                  ) : processedSign ? (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <div className="text-[11px] font-semibold text-gdms-muted text-center">
                            ภาพต้นฉบับ ({processedSign.originalWidth}×{processedSign.originalHeight})
                          </div>
                          <div className="h-28 rounded-lg border border-gdms-line bg-slate-100 flex items-center justify-center p-2">
                            <img
                              src={processedSign.originalPreviewUrl}
                              alt="ลายเซ็นต้นฉบับ"
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[11px] font-semibold text-gdms-navy800 text-center">
                            ภาพที่จะนำไปใช้ ({processedSign.outputWidth}×{processedSign.outputHeight})
                          </div>
                          <div className="h-28 rounded-lg border-2 border-gdms-gold/70 bg-checkerboard flex items-center justify-center p-2">
                            <img
                              src={processedSign.previewUrl}
                              alt="ลายเซ็นหลังลบพื้นหลัง"
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Tuning Controls */}
                      <div className="bg-gdms-navy50 rounded-lg p-3 space-y-2 border border-gdms-line/80 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-1.5 font-semibold text-gdms-navy800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={bgRemoveEnabled}
                              onChange={(e) => setBgRemoveEnabled(e.target.checked)}
                            />
                            ลบพื้นหลังอัตโนมัติ (JPG/PNG)
                          </label>
                          <label className="inline-flex items-center gap-1.5 font-medium text-gdms-ink cursor-pointer">
                            <input
                              type="checkbox"
                              checked={autoTrim}
                              onChange={(e) => setAutoTrim(e.target.checked)}
                            />
                            ตัดขอบว่างอัตโนมัติ
                          </label>
                        </div>

                        {bgRemoveEnabled && (
                          <div className="flex items-center gap-3">
                            <span className="text-[11px] text-gdms-muted shrink-0">
                              ความไวในการลบพื้นหลัง ({bgThreshold})
                            </span>
                            <input
                              type="range"
                              min={15}
                              max={90}
                              value={bgThreshold}
                              onChange={(e) => setBgThreshold(Number(e.target.value))}
                              className="flex-1 accent-gdms-navy800"
                            />
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="flex-1 min-h-[160px] rounded-lg border border-dashed border-gdms-line bg-gdms-bg flex flex-col items-center justify-center text-center p-4 text-gdms-muted text-xs gap-2">
                      <ImageIcon className="w-8 h-8 text-gdms-navy600/40" />
                      <div>เลือกไฟล์รูปลายเซ็นด้านซ้ายเพื่อดูตัวอย่างและลบพื้นหลังอัตโนมัติ</div>
                    </div>
                  )}
                </div>
              </form>
            </div>
          </div>
        ) : section === "template" ? (
          <div className="space-y-6">
            <div className="border-l-4 border-gdms-gold pl-3">
              <h3 className="text-base font-bold text-gdms-navy800">
                อัปโหลดแบบใบประกาศใหม่ (รองรับ A4 แนวนอน และ แนวตั้ง)
              </h3>
              <p className="text-xs text-gdms-muted">
                ระบบจะตรวจจับแนวตั้ง/แนวนอนอัตโนมัติจากขนาดภาพ และแสดงตัวอย่างก่อนบันทึก
              </p>
            </div>

            <form
              onSubmit={handleAddTemplate}
              className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 bg-gdms-navy50/70 rounded-xl border border-gdms-line text-sm"
            >
              <div className="lg:col-span-7 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    ชื่อแบบใบประกาศ *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="เช่น แบบใบประกาศสำนักงานศาลยุติธรรม แนวนอน"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTplOrientation("landscape")}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border-2 text-xs font-semibold transition ${
                      tplOrientation === "landscape"
                        ? "border-gdms-navy800 bg-white text-gdms-navy800"
                        : "border-gdms-line bg-white/60 text-gdms-muted"
                    }`}
                  >
                    <RectangleHorizontal className="w-4 h-4 text-gdms-gold" />
                    แนวนอน (A4)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTplOrientation("portrait")}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border-2 text-xs font-semibold transition ${
                      tplOrientation === "portrait"
                        ? "border-gdms-navy800 bg-white text-gdms-navy800"
                        : "border-gdms-line bg-white/60 text-gdms-muted"
                    }`}
                  >
                    <RectangleVertical className="w-4 h-4 text-gdms-gold" />
                    แนวตั้ง (A4)
                  </button>
                </div>

                <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border-2 border-dashed border-gdms-navy600/40 bg-white hover:bg-gdms-navy50 cursor-pointer text-xs font-semibold text-gdms-navy800 transition">
                  <Upload className="w-4 h-4 text-gdms-gold" />
                  <span className="truncate">
                    {tplFile ? `ด้านหน้า: ${tplFile.name}` : "เลือกไฟล์ภาพด้านหน้าใบประกาศ (JPG/PNG) *"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(e) => handleSelectTplFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>

                <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-gdms-line bg-white hover:bg-gdms-navy50 cursor-pointer text-xs font-semibold text-gdms-navy700 transition">
                  <ImageIcon className="w-4 h-4 text-gdms-navy600" />
                  <span className="truncate">
                    {tplBackFile
                      ? `ด้านหลัง: ${tplBackFile.name}`
                      : "เลือกภาพด้านหลังใบประกาศ (ไม่บังคับ — หากไม่แนบระบบจะสร้างให้อัตโนมัติ)"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(e) => handleSelectTplBackFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>

                <button
                  type="submit"
                  disabled={uploadingTpl || !tplFile}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-gdms-navy800 hover:bg-gdms-navy900 text-white rounded-lg font-semibold text-sm border-b-2 border-gdms-gold disabled:opacity-50 transition"
                >
                  {uploadingTpl ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4 text-gdms-goldSoft" />
                  )}
                  {uploadingTpl ? "กำลังอัปโหลด..." : "อัปโหลดแบบใบประกาศ"}
                </button>
              </div>

              <div className="lg:col-span-5 bg-white rounded-xl border border-gdms-line p-3 grid grid-cols-2 gap-2.5 items-center min-h-[170px]">
                <div className="flex flex-col items-center justify-center gap-1">
                  <span className="text-[10px] font-semibold text-gdms-navy800">ด้านหน้า</span>
                  {tplPreviewUrl ? (
                    <img
                      src={tplPreviewUrl}
                      alt="ตัวอย่างแบบใบประกาศด้านหน้า"
                      className={`max-h-40 object-contain rounded shadow-sm border border-gdms-line ${
                        tplOrientation === "portrait" ? "aspect-[210/297]" : "aspect-[297/210]"
                      }`}
                    />
                  ) : (
                    <div className="w-full h-28 rounded border border-dashed border-gdms-line bg-gdms-bg flex flex-col items-center justify-center text-[10px] text-gdms-muted">
                      <ImageIcon className="w-5 h-5 text-gdms-navy600/40 mb-1" />
                      ยังไม่ได้เลือก
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-center justify-center gap-1">
                  <span className="text-[10px] font-semibold text-gdms-muted">
                    ด้านหลัง (ไม่บังคับ)
                  </span>
                  {tplBackPreviewUrl ? (
                    <img
                      src={tplBackPreviewUrl}
                      alt="ตัวอย่างแบบใบประกาศด้านหลัง"
                      className={`max-h-40 object-contain rounded shadow-sm border border-gdms-line ${
                        tplOrientation === "portrait" ? "aspect-[210/297]" : "aspect-[297/210]"
                      }`}
                    />
                  ) : (
                    <div className="w-full h-28 rounded border border-dashed border-gdms-line bg-gdms-bg flex flex-col items-center justify-center text-center px-2 text-[10px] text-gdms-muted">
                      ใช้ด้านหลังมาตรฐานของระบบ
                    </div>
                  )}
                </div>
              </div>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {templates.map((t) => {
                const isPortrait = t._orientation === "portrait";
                return (
                  <div
                    key={t.id}
                    className="border border-gdms-line rounded-xl overflow-hidden bg-white shadow-xs hover:shadow-md transition"
                  >
                    <div className="bg-gdms-navy50 p-2 flex items-center justify-center h-44">
                      <img
                        src={resolveAssetUrl(
                          t._cert_template_path_file,
                          t._cert_template_real_name
                        )}
                        alt={t._cert_template_name}
                        className="max-h-full max-w-full object-contain rounded shadow-xs"
                      />
                    </div>
                    <div className="p-3 flex items-center justify-between gap-2 border-t border-gdms-line/70">
                      <span className="text-xs font-bold text-gdms-navy800 truncate">
                        {t._cert_template_name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {t._cert_template_back_file && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            มีด้านหลัง
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                            isPortrait
                              ? "bg-amber-50 text-amber-800 border border-amber-200"
                              : "bg-gdms-navy100 text-gdms-navy800"
                          }`}
                        >
                          {isPortrait ? "แนวตั้ง" : "แนวนอน"}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <form onSubmit={handleAddLookup} className="flex gap-2">
              <input
                type="text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="เพิ่มรายการใหม่..."
                className="flex-1 px-3 py-2 rounded-lg border border-gdms-line text-sm focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-gdms-navy800 hover:bg-gdms-navy900 text-white rounded-lg text-sm font-semibold border-b-2 border-gdms-gold transition"
              >
                <Plus className="w-4 h-4 text-gdms-goldSoft" /> เพิ่ม
              </button>
            </form>

            <ul className="divide-y divide-gdms-line/70 border border-gdms-line rounded-xl overflow-hidden">
              {items.map((item) => {
                const val =
                  item._front_name ||
                  item._position ||
                  item._lposition ||
                  item._part ||
                  "";
                return (
                  <li
                    key={item.id}
                    className="px-4 py-2.5 text-sm text-gdms-ink flex justify-between hover:bg-gdms-navy50/50 transition"
                  >
                    <span>{val}</span>
                    <span className="text-xs text-gdms-muted font-mono">#{item.id}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
