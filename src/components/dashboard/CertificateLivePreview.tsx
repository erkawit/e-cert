"use client";

import { useRef, useState } from "react";
import {
  Eye,
  FileText,
  Loader2,
  QrCode,
  Move,
  RotateCcw,
  AlignCenterHorizontal,
  Minus,
  Plus,
} from "lucide-react";
import { formatThaiDate, toThaiDigits } from "@/lib/thai";
import {
  CertOrientation,
  generateCertificatePdfBytes,
  openPdfInNewTab,
} from "@/lib/pdf";
import {
  CertificateLayoutConfig,
  DraggableBlockKey,
  getDefaultLayout,
} from "@/lib/certLayout";

export interface CertificateLivePreviewProps {
  orientation: CertOrientation;
  templateUrl: string;
  backTemplateUrl?: string;
  projectName: string;
  projectDetails: string;
  trainingLocation: string;
  dateStart: string;
  dateEnd: string;
  idpHours: string;
  signatureUrl: string;
  signerName: string;
  signerPosition1: string;
  signerPosition2?: string | null;
  signerPosition3?: string | null;
  layout: CertificateLayoutConfig;
  onChangeLayout: (next: CertificateLayoutConfig) => void;
}

const BLOCK_LABELS: Record<DraggableBlockKey, string> = {
  recipient: "ชื่อผู้ได้รับใบประกาศ",
  project: "ชื่อโครงการ / รายละเอียด",
  dateBlock: "วันที่ / ชั่วโมง / สถานที่",
  signature: "ลายเซ็น / ผู้ลงนาม",
};

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function CertificateLivePreview(props: CertificateLivePreviewProps) {
  const { layout, onChangeLayout } = props;
  const [side, setSide] = useState<"front" | "back">("front");
  const [testingPdf, setTestingPdf] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<DraggableBlockKey>("recipient");
  const [draggingKey, setDraggingKey] = useState<DraggableBlockKey | null>(null);
  const [snappedCenter, setSnappedCenter] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);

  const isPortrait = props.orientation === "portrait";

  // Use entered form values, or graceful sample text when user hasn't typed yet
  const sampleRecipient = "นายตัวอย่าง นามสมมติ";
  const displayProject =
    props.projectName.trim() || "โครงการเสริมสร้างความรู้การพัฒนางานศาลดิจิทัล";
  const displayDetails = props.projectDetails.trim();
  const displayLocation = props.trainingLocation.trim();
  const todayIso = new Date().toISOString().slice(0, 10);
  const effectiveDateStart = props.dateStart || todayIso;

  const dStart = formatThaiDate(effectiveDateStart, false);
  const dEnd = props.dateEnd ? formatThaiDate(props.dateEnd, false) : "";
  const idpNum = Number(props.idpHours || 6);
  const idpText = idpNum > 0 ? `(จำนวน ${toThaiDigits(idpNum)} ชั่วโมง)` : "";
  const dateLine = dEnd
    ? `ระหว่างวันที่ ${dStart} ถึง ${dEnd}${idpText ? "  " + idpText : ""}`
    : `ในวันที่ ${dStart}${idpText ? "  " + idpText : ""}`;
  const issueDate = formatThaiDate(effectiveDateStart, true);

  const displaySignerName = props.signerName
    ? props.signerName.startsWith("(")
      ? props.signerName
      : `(${props.signerName})`
    : "(ชื่อผู้ลงนามรับรอง)";

  const handlePointerDown = (
    key: DraggableBlockKey,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedBlock(key);
    setDraggingKey(key);
    dragOriginRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: layout[key].x,
      startY: layout[key].y,
    };
  };

  const handlePointerMove = (
    key: DraggableBlockKey,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (draggingKey !== key || !dragOriginRef.current || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dx = (e.clientX - dragOriginRef.current.pointerX) / rect.width;
    const dy = (e.clientY - dragOriginRef.current.pointerY) / rect.height;

    let nextX = clamp(dragOriginRef.current.startX + dx, 0.12, 0.88);
    const nextY = clamp(dragOriginRef.current.startY + dy, 0.04, 0.9);

    // Magnetic snap to horizontal center (0.5)
    if (Math.abs(nextX - 0.5) < 0.018) {
      nextX = 0.5;
      setSnappedCenter(true);
    } else {
      setSnappedCenter(false);
    }

    onChangeLayout({
      ...layout,
      [key]: {
        ...layout[key],
        x: Number(nextX.toFixed(4)),
        y: Number(nextY.toFixed(4)),
      },
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingKey(null);
    setSnappedCenter(false);
    dragOriginRef.current = null;
  };

  const adjustScale = (delta: number) => {
    const curr = layout[selectedBlock].scale ?? 1;
    const nextScale = Number(clamp(curr + delta, 0.7, 1.45).toFixed(2));
    onChangeLayout({
      ...layout,
      [selectedBlock]: { ...layout[selectedBlock], scale: nextScale },
    });
  };

  const handleCenterAll = () => {
    onChangeLayout({
      recipient: { ...layout.recipient, x: 0.5 },
      project: { ...layout.project, x: 0.5 },
      dateBlock: { ...layout.dateBlock, x: 0.5 },
      signature: { ...layout.signature, x: 0.5 },
    });
  };

  const handleResetLayout = () => {
    onChangeLayout(getDefaultLayout(props.orientation));
  };

  const handleTestPdf = async () => {
    setTestingPdf(true);
    try {
      const bytes = await generateCertificatePdfBytes([
        {
          recipientName: sampleRecipient,
          projectName: displayProject,
          projectDetails: displayDetails,
          trainingLocation: displayLocation,
          dateStart: effectiveDateStart,
          dateEnd: props.dateEnd || null,
          idpHours: props.idpHours || "6",
          templateUrl: props.templateUrl,
          backTemplateUrl: props.backTemplateUrl || null,
          signatureUrl: props.signatureUrl,
          signerName: props.signerName || "ผู้ลงนามรับรอง",
          signerPosition1: props.signerPosition1 || "ตำแหน่งผู้ลงนาม",
          signerPosition2: props.signerPosition2 || null,
          signerPosition3: props.signerPosition3 || null,
          verifyCode: "2569000100001999",
          orientation: props.orientation,
          layout,
        },
      ]);
      openPdfInNewTab(bytes, "preview-certificate.pdf");
    } catch (err) {
      alert(
        "ไม่สามารถสร้าง PDF ตัวอย่างได้: " +
          (err instanceof Error ? err.message : String(err))
      );
    } finally {
      setTestingPdf(false);
    }
  };

  const blockClass = (key: DraggableBlockKey) => {
    const isSelected = selectedBlock === key;
    const isDragging = draggingKey === key;
    return `group absolute -translate-x-1/2 touch-none select-none rounded px-2 py-0.5 transition-shadow ${
      isDragging
        ? "cursor-grabbing ring-2 ring-gdms-gold bg-white/75 shadow-lg z-30"
        : isSelected
          ? "cursor-grab ring-1 ring-dashed ring-gdms-navy800 bg-white/35 z-20"
          : "cursor-grab hover:ring-1 hover:ring-dashed hover:ring-gdms-gold hover:bg-white/25 z-10"
    }`;
  };

  return (
    <div className="flex flex-col h-full">
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gdms-navy800">
          <Eye className="w-4 h-4 text-gdms-gold" />
          ตัวอย่างใบประกาศ ({isPortrait ? "แนวตั้ง A4" : "แนวนอน A4"}) — ลากจัดตำแหน่งได้
        </span>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-md border border-gdms-line bg-white p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setSide("front")}
              className={`px-2.5 py-1 rounded transition ${
                side === "front"
                  ? "bg-gdms-navy800 text-white"
                  : "text-gdms-muted hover:text-gdms-navy800"
              }`}
            >
              ด้านหน้า
            </button>
            <button
              type="button"
              onClick={() => setSide("back")}
              className={`px-2.5 py-1 rounded transition flex items-center gap-1 ${
                side === "back"
                  ? "bg-gdms-navy800 text-white"
                  : "text-gdms-muted hover:text-gdms-navy800"
              }`}
            >
              <QrCode className="w-3 h-3" />
              ด้านหลัง
            </button>
          </div>

          <button
            type="button"
            onClick={handleTestPdf}
            disabled={testingPdf}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-gdms-gold hover:bg-[#a38232] text-white text-[11px] font-semibold transition disabled:opacity-60"
            title="เปิดดูไฟล์ PDF จริง 2 หน้าตามตำแหน่งที่ลากจัดวาง"
          >
            {testingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            ทดลองดู PDF
          </button>
        </div>
      </div>

      {/* Certificate Canvas Stage */}
      <div className="flex-1 bg-gdms-navy900/95 rounded-xl p-3.5 flex items-center justify-center border border-gdms-gold/40 shadow-inner min-h-[340px]">
        <div
          ref={stageRef}
          className={`relative bg-white shadow-2xl overflow-hidden select-none font-cert ${
            isPortrait
              ? "aspect-[210/297] w-full max-w-[340px]"
              : "aspect-[297/210] w-full max-w-[540px]"
          }`}
        >
          {side === "front" ? (
            <>
              {/* Background Template */}
              {props.templateUrl ? (
                <img
                  src={props.templateUrl}
                  alt="พื้นหลังใบประกาศ"
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-white via-gdms-navy50 to-amber-50/40 border-[6px] border-double border-gdms-gold/50 pointer-events-none" />
              )}

              {/* Center Snap Vertical Guide Line */}
              {snappedCenter && (
                <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1.5px] bg-gdms-gold pointer-events-none z-40" />
              )}

              {/* Subtle Top-Right Reference Code */}
              <div className="absolute top-[2.5%] right-[3%] text-[8px] text-slate-500 font-sans pointer-events-none">
                เลขอ้างอิง 2569-0001-00001-999
              </div>

              {/* 1. Draggable Recipient Name + Gold Divider */}
              <div
                style={{
                  left: `${layout.recipient.x * 100}%`,
                  top: `${layout.recipient.y * 100}%`,
                  width: "84%",
                }}
                onPointerDown={(e) => handlePointerDown("recipient", e)}
                onPointerMove={(e) => handlePointerMove("recipient", e)}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={blockClass("recipient")}
                title="ลากเพื่อขยับตำแหน่งชื่อผู้รับ"
              >
                <div className="flex flex-col items-center text-center leading-tight">
                  <div
                    style={{
                      fontSize: `${(isPortrait ? 18 : 21) * (layout.recipient.scale ?? 1)}px`,
                    }}
                    className="font-bold text-gdms-navy800 tracking-wide"
                  >
                    {sampleRecipient}
                  </div>
                  <div className="w-[65%] h-[1.5px] bg-gdms-gold/75 mt-1" />
                </div>
              </div>

              {/* 2. Draggable Project Name & Details */}
              <div
                style={{
                  left: `${layout.project.x * 100}%`,
                  top: `${layout.project.y * 100}%`,
                  width: "86%",
                }}
                onPointerDown={(e) => handlePointerDown("project", e)}
                onPointerMove={(e) => handlePointerMove("project", e)}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={blockClass("project")}
                title="ลากเพื่อขยับตำแหน่งชื่อโครงการ"
              >
                <div className="flex flex-col items-center text-center leading-tight">
                  <div
                    style={{ fontSize: `${11 * (layout.project.scale ?? 1)}px` }}
                    className="text-gdms-ink"
                  >
                    ได้ผ่านการอบรม
                  </div>
                  <div
                    style={{
                      fontSize: `${(isPortrait ? 13 : 14) * (layout.project.scale ?? 1)}px`,
                    }}
                    className="font-bold text-gdms-navy800 mt-0.5 line-clamp-2"
                  >
                    {toThaiDigits(displayProject)}
                  </div>
                  {displayDetails && (
                    <div
                      style={{ fontSize: `${10.5 * (layout.project.scale ?? 1)}px` }}
                      className="text-gdms-ink mt-0.5 line-clamp-2"
                    >
                      {toThaiDigits(displayDetails)}
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Draggable Date / Hours / Location / Issue Date */}
              <div
                style={{
                  left: `${layout.dateBlock.x * 100}%`,
                  top: `${layout.dateBlock.y * 100}%`,
                  width: "84%",
                }}
                onPointerDown={(e) => handlePointerDown("dateBlock", e)}
                onPointerMove={(e) => handlePointerMove("dateBlock", e)}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={blockClass("dateBlock")}
                title="ลากเพื่อขยับตำแหน่งวันที่และสถานที่"
              >
                <div className="flex flex-col items-center text-center leading-tight">
                  <div
                    style={{ fontSize: `${11 * (layout.dateBlock.scale ?? 1)}px` }}
                    className="font-bold text-gdms-ink"
                  >
                    {dateLine}
                  </div>
                  {displayLocation && (
                    <div
                      style={{ fontSize: `${10.5 * (layout.dateBlock.scale ?? 1)}px` }}
                      className="text-gdms-ink mt-0.5 line-clamp-1"
                    >
                      {toThaiDigits(displayLocation)}
                    </div>
                  )}
                  <div
                    style={{ fontSize: `${11 * (layout.dateBlock.scale ?? 1)}px` }}
                    className="font-bold text-gdms-ink mt-0.5"
                  >
                    ให้ไว้ ณ วันที่ {issueDate}
                  </div>
                </div>
              </div>

              {/* 4. Draggable Signature & Signer Block */}
              <div
                style={{
                  left: `${layout.signature.x * 100}%`,
                  top: `${layout.signature.y * 100}%`,
                  width: "70%",
                }}
                onPointerDown={(e) => handlePointerDown("signature", e)}
                onPointerMove={(e) => handlePointerMove("signature", e)}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={blockClass("signature")}
                title="ลากเพื่อขยับตำแหน่งลายเซ็นและผู้ลงนาม"
              >
                <div className="flex flex-col items-center text-center leading-tight">
                  <div
                    style={{
                      height: `${36 * (layout.signature.scale ?? 1)}px`,
                      width: `${110 * (layout.signature.scale ?? 1)}px`,
                    }}
                    className="flex items-center justify-center mb-0.5"
                  >
                    {props.signatureUrl ? (
                      <img
                        src={props.signatureUrl}
                        alt="ลายเซ็นผู้ลงนาม"
                        draggable={false}
                        className="max-h-full max-w-full object-contain pointer-events-none"
                      />
                    ) : (
                      <span className="text-[9px] text-slate-400 italic">
                        (ไม่มีรูปลายเซ็น)
                      </span>
                    )}
                  </div>
                  <div
                    style={{ fontSize: `${11.5 * (layout.signature.scale ?? 1)}px` }}
                    className="font-bold text-gdms-ink"
                  >
                    {displaySignerName}
                  </div>
                  {props.signerPosition1 && (
                    <div
                      style={{ fontSize: `${10.5 * (layout.signature.scale ?? 1)}px` }}
                      className="text-gdms-ink"
                    >
                      {props.signerPosition1}
                    </div>
                  )}
                  {props.signerPosition2 && (
                    <div
                      style={{ fontSize: `${10.5 * (layout.signature.scale ?? 1)}px` }}
                      className="text-gdms-ink"
                    >
                      {props.signerPosition2}
                    </div>
                  )}
                  {props.signerPosition3 && (
                    <div
                      style={{ fontSize: `${10.5 * (layout.signature.scale ?? 1)}px` }}
                      className="text-gdms-ink"
                    >
                      {props.signerPosition3}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            /* Back Page Preview (Custom Back Image OR System-Generated) */
            <div className="absolute inset-0 bg-white">
              {props.backTemplateUrl ? (
                <img
                  src={props.backTemplateUrl}
                  alt="พื้นหลังด้านหลังใบประกาศ"
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                />
              ) : (
                <div className="absolute inset-0 p-[4%]">
                  <div className="border border-gdms-line h-full w-full flex flex-col items-center pt-[10%] px-[8%] text-center">
                    <img
                      src="/logo.jpg"
                      alt="โลโก้หน่วยงาน"
                      className="w-12 h-12 rounded-full object-contain mb-2"
                    />
                    <div className="text-[12px] font-bold text-gdms-navy800">
                      เอกสารรับรองการอบรมอิเล็กทรอนิกส์ (e-Certificate Verification)
                    </div>
                    <div className="text-[10px] text-gdms-ink mt-1">
                      ผู้ได้รับหนังสือรับรอง: {sampleRecipient}
                    </div>
                    <div className="text-[9.5px] text-gdms-muted mt-0.5 line-clamp-2">
                      โครงการ: {toThaiDigits(displayProject)}
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom-Left Verification Box */}
              <div className="absolute bottom-[4%] left-[4%] w-[64%] max-w-[240px] border border-gdms-navy800 bg-white/95 p-2 flex items-center gap-2 text-left shadow-sm">
                <div className="w-12 h-12 bg-gdms-navy50 border border-gdms-line flex items-center justify-center shrink-0">
                  <QrCode className="w-9 h-9 text-gdms-navy800" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[8px] font-bold text-gdms-navy800 leading-tight">
                    ตรวจสอบความถูกต้องของหนังสือรับรอง
                  </div>
                  <div className="h-4 bg-[repeating-linear-gradient(90deg,#0b2a5b_0px,#0b2a5b_2px,transparent_2px,transparent_4px)] opacity-85" />
                  <div className="text-[8px] font-bold font-mono text-gdms-ink">
                    2569-0001-00001-999
                  </div>
                  <div className="text-[6.5px] text-gdms-muted leading-tight">
                    สแกน QR Code หรือกรอกรหัสที่เมนูตรวจสอบใบประกาศ
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Interactive Position & Scale Bar */}
      {side === "front" ? (
        <div className="mt-2.5 bg-white border border-gdms-line rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-gdms-navy800 font-semibold">
            <Move className="w-3.5 h-3.5 text-gdms-gold shrink-0" />
            <span>กำลังเลือก: {BLOCK_LABELS[selectedBlock]}</span>
            <span className="font-mono text-[10px] text-gdms-muted">
              ({Math.round((layout[selectedBlock].scale ?? 1) * 100)}%)
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => adjustScale(-0.08)}
              className="p-1 rounded border border-gdms-line hover:bg-gdms-navy50 text-gdms-navy800"
              title="ลดขนาดข้อความ/ลายเซ็น"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => adjustScale(0.08)}
              className="p-1 rounded border border-gdms-line hover:bg-gdms-navy50 text-gdms-navy800"
              title="เพิ่มขนาดข้อความ/ลายเซ็น"
            >
              <Plus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleCenterAll}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gdms-line hover:bg-gdms-navy50 text-gdms-navy800 font-medium"
              title="จัดกึ่งกลางแนวนอนทุกส่วน"
            >
              <AlignCenterHorizontal className="w-3 h-3 text-gdms-gold" />
              กึ่งกลาง
            </button>
            <button
              type="button"
              onClick={handleResetLayout}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gdms-line hover:bg-gdms-navy50 text-gdms-muted hover:text-gdms-navy800 font-medium"
              title="รีเซ็ตตำแหน่งเริ่มต้น"
            >
              <RotateCcw className="w-3 h-3" />
              รีเซ็ต
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-gdms-muted mt-2 text-center">
          * หากแนบภาพด้านหลัง ระบบจะใช้ภาพนั้นพร้อมวางกล่อง QR Code และบาร์โค้ดที่มุมซ้ายล่างอัตโนมัติ
        </p>
      )}
    </div>
  );
}
