"use client";

import { useState } from "react";
import { Eye, FileText, Loader2, QrCode } from "lucide-react";
import { formatThaiDate, toThaiDigits } from "@/lib/thai";
import {
  CertOrientation,
  generateCertificatePdfBytes,
  openPdfInNewTab,
} from "@/lib/pdf";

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
}

export function CertificateLivePreview(props: CertificateLivePreviewProps) {
  const [side, setSide] = useState<"front" | "back">("front");
  const [testingPdf, setTestingPdf] = useState(false);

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

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gdms-navy800">
            <Eye className="w-4 h-4 text-gdms-gold" />
            ตัวอย่างใบประกาศจริง ({isPortrait ? "แนวตั้ง A4" : "แนวนอน A4"})
          </span>
        </div>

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
            title="เปิดดูไฟล์ PDF จริง 2 หน้า (ด้านหน้า + ด้านหลัง QR/Barcode)"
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
      <div className="flex-1 bg-gdms-navy900/95 rounded-xl p-4 flex items-center justify-center border border-gdms-gold/40 shadow-inner min-h-[340px]">
        <div
          className={`relative bg-white shadow-2xl overflow-hidden select-none font-cert transition-all duration-300 ${
            isPortrait
              ? "aspect-[210/297] w-full max-w-[335px]"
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
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-white via-gdms-navy50 to-amber-50/40 border-[6px] border-double border-gdms-gold/50" />
              )}

              {/* Subtle Top-Right Reference Code */}
              <div className="absolute top-[2.5%] right-[3%] text-[8px] text-slate-500 font-sans">
                เลขอ้างอิง 2569-0001-00001-999
              </div>

              {/* Front Text Overlay (proportional percentages matching pdf.ts) */}
              <div
                className={`absolute inset-x-[9%] flex flex-col items-center text-center leading-tight ${
                  isPortrait ? "top-[36%]" : "top-[34%]"
                }`}
              >
                {/* Recipient Name */}
                <div
                  className={`font-bold text-gdms-navy800 tracking-wide ${
                    isPortrait ? "text-[18px]" : "text-[21px]"
                  }`}
                >
                  {sampleRecipient}
                </div>

                {/* Gold Divider Line (like Image 1) */}
                <div className="w-[62%] h-[1.5px] bg-gdms-gold/75 my-1.5" />

                {/* Subtitle */}
                <div className="text-[11px] text-gdms-ink">ได้ผ่านการอบรม</div>

                {/* Project Name */}
                <div
                  className={`font-bold text-gdms-navy800 mt-0.5 line-clamp-2 ${
                    isPortrait ? "text-[13px]" : "text-[14px]"
                  }`}
                >
                  {toThaiDigits(displayProject)}
                </div>

                {/* Details */}
                {displayDetails && (
                  <div className="text-[10.5px] text-gdms-ink mt-0.5 line-clamp-2">
                    {toThaiDigits(displayDetails)}
                  </div>
                )}

                {/* Date & IDP Hours */}
                <div className="text-[11px] font-bold text-gdms-ink mt-1">
                  {dateLine}
                </div>

                {/* Location */}
                {displayLocation && (
                  <div className="text-[10.5px] text-gdms-ink mt-0.5 line-clamp-1">
                    {toThaiDigits(displayLocation)}
                  </div>
                )}

                {/* Issue Date */}
                <div className="text-[11px] font-bold text-gdms-ink mt-1">
                  ให้ไว้ ณ วันที่ {issueDate}
                </div>
              </div>

              {/* Signature & Signer Block */}
              <div
                className={`absolute inset-x-[10%] flex flex-col items-center text-center ${
                  isPortrait ? "bottom-[8%]" : "bottom-[7%]"
                }`}
              >
                <div className="h-[36px] w-[110px] flex items-center justify-center mb-0.5">
                  {props.signatureUrl ? (
                    <img
                      src={props.signatureUrl}
                      alt="ลายเซ็นผู้ลงนาม"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[9px] text-slate-400 italic">
                      (ไม่มีรูปลายเซ็น)
                    </span>
                  )}
                </div>
                <div className="text-[11.5px] font-bold text-gdms-ink leading-tight">
                  {displaySignerName}
                </div>
                {props.signerPosition1 && (
                  <div className="text-[10.5px] text-gdms-ink leading-tight">
                    {props.signerPosition1}
                  </div>
                )}
                {props.signerPosition2 && (
                  <div className="text-[10.5px] text-gdms-ink leading-tight">
                    {props.signerPosition2}
                  </div>
                )}
                {props.signerPosition3 && (
                  <div className="text-[10.5px] text-gdms-ink leading-tight">
                    {props.signerPosition3}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Back Page Preview (Custom Back Image OR System-Generated) */
            <div className="absolute inset-0 bg-white">
              {props.backTemplateUrl ? (
                <img
                  src={props.backTemplateUrl}
                  alt="พื้นหลังด้านหลังใบประกาศ"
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

      <p className="text-[11px] text-gdms-muted mt-2 text-center">
        * ข้อความจะอัปเดตตามที่กรอกทันที (หากยังไม่ได้กรอก ระบบจะแสดงข้อความตัวอย่างแทน และใช้ลายเซ็นผู้ลงนามปัจจุบัน)
      </p>
    </div>
  );
}
