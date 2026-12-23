"use client";

import { useEffect, useRef, useState } from "react";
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
  getPageDimensions,
  openPdfInNewTab,
} from "@/lib/pdf";
import {
  CertificateLayoutConfig,
  CustomTextBox,
  DraggableBlockKey,
  getCustomFontCss,
  getDefaultLayout,
  normalizeSignatureSize,
} from "@/lib/certLayout";
import { getColoredSignatureUrl } from "@/lib/signatureColor";
import { swalLoading, swalClose, swalError } from "@/lib/swal";

export interface CertificateLivePreviewProps {
  orientation: CertOrientation;
  certType?: string;
  templateUrl: string;
  backTemplateUrl?: string;
  projectName: string;
  trainingLocation: string;
  dateStart: string;
  dateEnd: string;
  timeStart: string;
  timeEnd: string;
  idpHours: string;
  signatureUrl: string;
  signerName: string;
  signerPosition1: string;
  signerPosition2?: string | null;
  signerPosition3?: string | null;
  layout: CertificateLayoutConfig;
  onChangeLayout: (next: CertificateLayoutConfig) => void;
  selectedCustomId?: string | null;
  onSelectCustomId?: (id: string | null) => void;
  previewSideTrigger?: { side: "front" | "back"; seq: number } | null;
}

const BLOCK_LABELS: Record<DraggableBlockKey, string> = {
  recipient: "ชื่อผู้ได้รับใบประกาศ",
  project: "หัวข้อโครงการ",
  dateBlock: "วันที่ / ระยะเวลา / ชั่วโมง / สถานที่",
  signature: "ลายมือชื่อผู้ลงนาม",
};

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function CertificateLivePreview(props: CertificateLivePreviewProps) {
  const { layout, onChangeLayout } = props;
  const [side, setSide] = useState<"front" | "back">("front");
  const [imgLoadError, setImgLoadError] = useState(false);
  const [testingPdf, setTestingPdf] = useState(false);
  const isTraining = !props.certType || props.certType === "training";

  // Auto-switch between front/back preview whenever user attaches a new front or back image
  useEffect(() => {
    if (!isTraining) {
      setSide("front");
      return;
    }
    if (props.previewSideTrigger?.side) {
      setSide(props.previewSideTrigger.side);
    }
  }, [props.previewSideTrigger?.seq, props.previewSideTrigger?.side, isTraining]);

  // Reset image error state whenever URL changes
  useEffect(() => {
    setImgLoadError(false);
  }, [props.templateUrl, props.backTemplateUrl, side]);
  const [selectedBlock, setSelectedBlock] = useState<DraggableBlockKey>("recipient");
  const [draggingKey, setDraggingKey] = useState<DraggableBlockKey | null>(null);
  const [draggingCustomId, setDraggingCustomId] = useState<string | null>(null);
  const [resizingCustomId, setResizingCustomId] = useState<string | null>(null);
  const [snappedCenter, setSnappedCenter] = useState(false);
  const [stageWidth, setStageWidth] = useState(540);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const resizeOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    startWidth: number;
    startFontSize: number;
  } | null>(null);

  const dims = getPageDimensions(props.orientation);
  const isPortrait = dims.isPortrait;
  const pdfPageWidth = dims.width;
  const ptToPx = stageWidth / pdfPageWidth;

  // Measure preview stage width for accurate WYSIWYG font size scaling
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 50) setStageWidth(w);
    };
    update();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [isPortrait, side]);

  const sampleRecipient = "นายตัวอย่าง นามสมมติ";
  const displayProject =
    props.projectName.trim() || "โครงการเสริมสร้างความรู้การพัฒนางานศาลดิจิทัล";
  const displayLocation = props.trainingLocation.trim();
  const todayIso = new Date().toISOString().slice(0, 10);
  const effectiveDateStart = props.dateStart || todayIso;

  const dStart = formatThaiDate(effectiveDateStart, false);
  const dEnd = props.dateEnd ? formatThaiDate(props.dateEnd, false) : "";
  const tStart = (props.timeStart || "").trim();
  const tEnd = (props.timeEnd || "").trim();
  const timeRange =
    tStart && tEnd
      ? `เวลา ${toThaiDigits(tStart)} - ${toThaiDigits(tEnd)} น.`
      : tStart
        ? `เวลา ${toThaiDigits(tStart)} น.`
        : "";
  const idpNum = Number(props.idpHours || 6);
  const idpText = idpNum > 0 ? `จำนวน ${toThaiDigits(idpNum)} ชั่วโมง` : "";
  const dateLine = dEnd
    ? `ระหว่างวันที่ ${dStart} ถึง ${dEnd}`
    : `วันที่ ${dStart}`;
  const durationAndHours = [timeRange, idpText].filter(Boolean).join("  ");

  const displaySignerName = props.signerName
    ? props.signerName.startsWith("(")
      ? props.signerName
      : `(${props.signerName})`
    : "(ชื่อผู้ลงนามรับรอง)";

  const customTexts = layout.customTexts || [];
  const showSignatureImage = layout.showSignatureImage !== false;
  const showSignerName = layout.showSignerName !== false;
  const recipientTextColor = layout.recipientTextColor || "#0b2a5b";
  const signerTextColor = layout.signerTextColor || "#1d2433";
  const signatureColor = layout.signatureColor || "";
  const signatureSize = normalizeSignatureSize(layout.signatureSize);
  const hasAnySignerPart = showSignatureImage || showSignerName;

  const [signatureSrc, setSignatureSrc] = useState(props.signatureUrl);
  useEffect(() => {
    let cancelled = false;
    getColoredSignatureUrl(props.signatureUrl, signatureColor).then((src) => {
      if (!cancelled) setSignatureSrc(src);
    });
    return () => {
      cancelled = true;
    };
  }, [props.signatureUrl, signatureColor]);

  const updateCustomBox = (id: string, patch: Partial<CustomTextBox>) => {
    const nextList = customTexts.map((b) =>
      b.id === id ? { ...b, ...patch } : b
    );
    onChangeLayout({ ...layout, customTexts: nextList });
  };

  // --- Standard Block Dragging ---
  const handlePointerDown = (
    key: DraggableBlockKey,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedBlock(key);
    props.onSelectCustomId?.(null);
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
    setDraggingCustomId(null);
    setResizingCustomId(null);
    setSnappedCenter(false);
    dragOriginRef.current = null;
    resizeOriginRef.current = null;
  };

  // --- Custom Text Box Dragging ---
  const handleCustomDragDown = (
    box: CustomTextBox,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    props.onSelectCustomId?.(box.id);
    setDraggingCustomId(box.id);
    dragOriginRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: box.x,
      startY: box.y,
    };
  };

  const handleCustomDragMove = (
    box: CustomTextBox,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (draggingCustomId !== box.id || !dragOriginRef.current || !stageRef.current)
      return;
    const rect = stageRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dx = (e.clientX - dragOriginRef.current.pointerX) / rect.width;
    const dy = (e.clientY - dragOriginRef.current.pointerY) / rect.height;

    let nextX = clamp(dragOriginRef.current.startX + dx, 0.08, 0.92);
    const nextY = clamp(dragOriginRef.current.startY + dy, 0.03, 0.92);

    if (Math.abs(nextX - 0.5) < 0.018) {
      nextX = 0.5;
      setSnappedCenter(true);
    } else {
      setSnappedCenter(false);
    }

    updateCustomBox(box.id, {
      x: Number(nextX.toFixed(4)),
      y: Number(nextY.toFixed(4)),
    });
  };

  // --- Custom Text Box Proportional Resize (scales box width AND fontSize together!) ---
  const handleCustomResizeDown = (
    box: CustomTextBox,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    props.onSelectCustomId?.(box.id);
    setResizingCustomId(box.id);
    resizeOriginRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startWidth: box.width,
      startFontSize: box.fontSize,
    };
  };

  const handleCustomResizeMove = (
    box: CustomTextBox,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (resizingCustomId !== box.id || !resizeOriginRef.current || !stageRef.current)
      return;
    e.stopPropagation();
    const rect = stageRef.current.getBoundingClientRect();
    if (!rect.width) return;

    // Because box is centered around x, dragging right corner by dx changes width by 2*dx
    const dxRatio = ((e.clientX - resizeOriginRef.current.pointerX) * 2) / rect.width;
    const dyRatio = (e.clientY - resizeOriginRef.current.pointerY) / rect.height;
    const delta = Math.abs(dxRatio) >= Math.abs(dyRatio) ? dxRatio : dyRatio * 1.4;

    const nextWidth = clamp(resizeOriginRef.current.startWidth + delta, 0.16, 0.94);
    const ratio = nextWidth / resizeOriginRef.current.startWidth;
    const nextFontSize = clamp(
      Math.round(resizeOriginRef.current.startFontSize * ratio),
      12,
      88
    );

    updateCustomBox(box.id, {
      width: Number(nextWidth.toFixed(4)),
      fontSize: nextFontSize,
    });
  };

  const selectedCustomBox =
    customTexts.find((b) => b.id === props.selectedCustomId) || null;

  const adjustScale = (delta: number) => {
    if (selectedCustomBox) {
      const nextSize = clamp(
        Math.round(selectedCustomBox.fontSize + (delta > 0 ? 2 : -2)),
        12,
        88
      );
      updateCustomBox(selectedCustomBox.id, { fontSize: nextSize });
      return;
    }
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
      customTexts: customTexts.map((b) => ({ ...b, x: 0.5 })),
      showSignatureImage,
      showSignerName,
      recipientTextColor,
      signerTextColor,
      signatureColor,
      signatureSize,
    });
  };

  const handleResetLayout = () => {
    const def = getDefaultLayout(props.orientation);
    onChangeLayout({
      ...def,
      customTexts,
      showSignatureImage,
      showSignerName,
      recipientTextColor,
      signerTextColor,
      signatureColor,
      signatureSize,
    });
  };

  const handleTestPdf = async () => {
    setTestingPdf(true);
    swalLoading("กำลังสร้าง PDF ตัวอย่าง...", "กรุณารอสักครู่");
    try {
      const bytes = await generateCertificatePdfBytes([
        {
          recipientName: sampleRecipient,
          projectName: displayProject,
          trainingLocation: displayLocation,
          dateStart: isTraining ? effectiveDateStart : null,
          dateEnd: isTraining ? props.dateEnd || null : null,
          timeStart: isTraining ? props.timeStart || "" : "",
          timeEnd: isTraining ? props.timeEnd || "" : "",
          idpHours: isTraining ? props.idpHours || "6" : "0",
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
          watermarkText: "ตัวอย่าง",
          certType: props.certType || "training",
        },
      ]);
      swalClose();
      openPdfInNewTab(bytes, "preview-certificate.pdf");
    } catch (err) {
      swalError(
        "ไม่สามารถสร้าง PDF ตัวอย่างได้",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setTestingPdf(false);
    }
  };

  const blockClass = (key: DraggableBlockKey) => {
    const isSelected = !selectedCustomBox && selectedBlock === key;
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
          ตัวอย่างใบประกาศ ({dims.label}) — ลาก/ยืดหดจัดวางได้
        </span>

        <div className="flex items-center gap-1.5">
          {isTraining && (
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
          )}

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
          onClick={() => props.onSelectCustomId?.(null)}
          style={{
            aspectRatio: `${dims.width} / ${dims.height}`,
            width: "100%",
            maxWidth: `${dims.maxPreviewWidth}px`,
          }}
          className="relative bg-white shadow-2xl overflow-hidden select-none font-cert"
        >
          {side === "front" ? (
            <>
              {/* Background Template */}
              {props.templateUrl && !imgLoadError ? (
                <img
                  key={`front-${props.templateUrl.length}-${props.templateUrl.slice(0, 48)}`}
                  src={props.templateUrl}
                  alt="พื้นหลังใบประกาศ"
                  draggable={false}
                  onError={() => setImgLoadError(true)}
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none z-0"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-white via-gdms-navy50 to-amber-50/40 border-[6px] border-double border-gdms-gold/50 pointer-events-none z-0 flex items-end justify-center pb-3">
                  {imgLoadError && (
                    <span className="text-[10px] text-rose-600 bg-white/90 px-2 py-0.5 rounded border border-rose-200">
                      ไม่สามารถโหลดภาพพื้นหลังนี้ได้ กรุณาลองเลือกไฟล์ภาพใหม่ (JPG/PNG)
                    </span>
                  )}
                </div>
              )}

              {/* Center Snap Vertical Guide Line */}
              {snappedCenter && (
                <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1.5px] bg-gdms-gold pointer-events-none z-40" />
              )}

              {/* 1. Draggable Recipient Name */}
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
                      fontSize: `${(isPortrait ? 32 : 34) * (layout.recipient.scale ?? 1) * ptToPx}px`,
                      color: recipientTextColor,
                    }}
                    className="font-bold tracking-wide"
                  >
                    {sampleRecipient}
                  </div>
                </div>
              </div>

              {/* 2 & 3. Training-Only Project Title + Date/Time/Hours/Location */}
              {isTraining && (
                <>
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
                    title="ลากเพื่อขยับตำแหน่งหัวข้อโครงการ"
                  >
                    <div className="flex flex-col items-center text-center leading-tight">
                      <div
                        style={{
                          fontSize: `${22 * (layout.project.scale ?? 1) * ptToPx}px`,
                        }}
                        className="font-bold text-gdms-navy800 line-clamp-2"
                      >
                        {toThaiDigits(displayProject)}
                      </div>
                    </div>
                  </div>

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
                    title="ลากเพื่อขยับตำแหน่งวันที่ ระยะเวลา จำนวนชั่วโมง และสถานที่"
                  >
                    <div className="flex flex-col items-center text-center leading-tight">
                      <div
                        style={{
                          fontSize: `${19 * (layout.dateBlock.scale ?? 1) * ptToPx}px`,
                        }}
                        className="font-bold text-gdms-ink"
                      >
                        {dateLine}
                      </div>
                      {durationAndHours && (
                        <div
                          style={{
                            fontSize: `${18.5 * (layout.dateBlock.scale ?? 1) * ptToPx}px`,
                          }}
                          className="font-bold text-gdms-ink mt-0.5"
                        >
                          {durationAndHours}
                        </div>
                      )}
                      {displayLocation && (
                        <div
                          style={{
                            fontSize: `${18 * (layout.dateBlock.scale ?? 1) * ptToPx}px`,
                          }}
                          className="text-gdms-ink mt-0.5 line-clamp-1"
                        >
                          {toThaiDigits(displayLocation)}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Custom Draggable & Proportinally Resizable Text Boxes */}
              {customTexts.map((box) => {
                const isSelected = props.selectedCustomId === box.id;
                const isActive =
                  draggingCustomId === box.id || resizingCustomId === box.id;
                return (
                  <div
                    key={box.id}
                    style={{
                      left: `${box.x * 100}%`,
                      top: `${box.y * 100}%`,
                      width: `${box.width * 100}%`,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onSelectCustomId?.(box.id);
                    }}
                    onPointerDown={(e) => handleCustomDragDown(box, e)}
                    onPointerMove={(e) => handleCustomDragMove(box, e)}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className={`group absolute -translate-x-1/2 touch-none select-none rounded px-1.5 py-0.5 transition-shadow ${
                      isActive
                        ? "cursor-grabbing ring-2 ring-gdms-gold bg-white/75 shadow-lg z-30"
                        : isSelected
                          ? "cursor-grab ring-2 ring-sky-500 bg-white/40 z-25"
                          : "cursor-grab ring-1 ring-dashed ring-sky-400/70 hover:ring-gdms-gold hover:bg-white/25 z-20"
                    }`}
                    title="ลากเพื่อย้ายตำแหน่ง หรือดึงมุมขวาล่างเพื่อยืด-หดขนาดข้อความ"
                  >
                    <div
                      style={{
                        fontFamily: getCustomFontCss(box.fontFamily),
                        fontSize: `${box.fontSize * ptToPx}px`,
                        fontWeight: box.bold ? 700 : 400,
                        color: box.color || "#0b2a5b",
                        textAlign: box.align || "center",
                        lineHeight: 1.2,
                      }}
                      className="whitespace-pre-wrap break-words"
                    >
                      {box.text || "(ข้อความว่าง)"}
                    </div>

                    {/* Bottom-Right Proportional Resize Handle */}
                    <div
                      onPointerDown={(e) => handleCustomResizeDown(box, e)}
                      onPointerMove={(e) => handleCustomResizeMove(box, e)}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      title="ลากเพื่อยืด/หดกล่องข้อความและปรับขนาดตัวอักษรตาม"
                      className={`absolute -right-2 -bottom-2 w-4 h-4 rounded-sm border-2 border-white bg-gdms-gold shadow cursor-nwse-resize flex items-center justify-center transition ${
                        isSelected || isActive
                          ? "opacity-100 scale-100"
                          : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      <span className="w-1.5 h-1.5 border-r border-b border-white block" />
                    </div>
                  </div>
                );
              })}

              {/* 4. Draggable Signature & Signer Block (independently toggleable) */}
              {hasAnySignerPart && (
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
                    {showSignatureImage && (
                      <div
                        style={{
                          height: `${36 * (layout.signature.scale ?? 1)}px`,
                          width: `${110 * (layout.signature.scale ?? 1)}px`,
                        }}
                        className="relative flex items-center justify-center mb-0.5"
                      >
                        {props.signatureUrl ? (
                          <img
                            src={signatureSrc || props.signatureUrl}
                            alt="ลายเซ็นผู้ลงนาม"
                            draggable={false}
                            style={{
                              width: `${signatureSize}%`,
                              height: `${signatureSize}%`,
                            }}
                            className="absolute bottom-0 left-1/2 -translate-x-1/2 max-w-none object-contain pointer-events-none"
                          />
                        ) : (
                          <span className="text-[9px] text-slate-400 italic">
                            (ไม่มีรูปลายเซ็น)
                          </span>
                        )}
                      </div>
                    )}
                    {showSignerName && (
                      <>
                        <div
                          style={{
                            fontSize: `${11.5 * (layout.signature.scale ?? 1)}px`,
                            color: signerTextColor,
                          }}
                          className="font-bold"
                        >
                          {displaySignerName}
                        </div>
                        {props.signerPosition1 && (
                          <div
                            style={{
                              fontSize: `${10.5 * (layout.signature.scale ?? 1)}px`,
                              color: signerTextColor,
                            }}
                          >
                            {props.signerPosition1}
                          </div>
                        )}
                        {props.signerPosition2 && (
                          <div
                            style={{
                              fontSize: `${10.5 * (layout.signature.scale ?? 1)}px`,
                              color: signerTextColor,
                            }}
                          >
                            {props.signerPosition2}
                          </div>
                        )}
                        {props.signerPosition3 && (
                          <div
                            style={{
                              fontSize: `${10.5 * (layout.signature.scale ?? 1)}px`,
                              color: signerTextColor,
                            }}
                          >
                            {props.signerPosition3}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Back Page Preview (Custom Back Image OR System-Generated) */
            <div className="absolute inset-0 bg-white">
              {props.backTemplateUrl && !imgLoadError ? (
                <img
                  key={`back-${props.backTemplateUrl.length}-${props.backTemplateUrl.slice(0, 48)}`}
                  src={props.backTemplateUrl}
                  alt="พื้นหลังด้านหลังใบประกาศ"
                  draggable={false}
                  onError={() => setImgLoadError(true)}
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none z-0"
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
                      เอกสารรับรองอิเล็กทรอนิกส์ (e-Certificate Verification)
                    </div>
                    <div className="text-[10px] text-gdms-ink mt-1">
                      ผู้ได้รับประกาศนียบัตร: {sampleRecipient}
                    </div>
                    <div className="text-[9.5px] text-gdms-muted mt-0.5 line-clamp-2">
                      หัวข้อ: {toThaiDigits(displayProject)}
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
            {selectedCustomBox ? (
              <>
                <span>กำลังเลือก: กล่องข้อความที่เพิ่มเอง</span>
                <span className="font-mono text-[10px] text-gdms-muted">
                  ({selectedCustomBox.fontSize} pt)
                </span>
              </>
            ) : (
              <>
                <span>
                  กำลังเลือก:{" "}
                  {BLOCK_LABELS[
                    selectedBlock === "signature" && !hasAnySignerPart
                      ? "recipient"
                      : selectedBlock
                  ]}
                </span>
                <span className="font-mono text-[10px] text-gdms-muted">
                  (
                  {Math.round(
                    (layout[
                      selectedBlock === "signature" && !hasAnySignerPart
                        ? "recipient"
                        : selectedBlock
                    ].scale ?? 1) * 100
                  )}
                  %)
                </span>
              </>
            )}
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
