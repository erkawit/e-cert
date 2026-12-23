import { PDFDocument, rgb, degrees } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";
import { formatThaiDate, toThaiDigits } from "./thai";
import { formatVerifyCode, normalizeVerifyCode } from "./verifyCode";
import {
  CertificateLayoutConfig,
  getDefaultLayout,
  normalizeSignatureSize,
} from "./certLayout";
import { getColoredSignatureUrl } from "./signatureColor";

export type CertOrientation =
  | "landscape"
  | "landscape-4-3"
  | "landscape-16-9"
  | "portrait";

export function normalizeOrientation(raw?: string | null): CertOrientation {
  if (raw === "portrait") return "portrait";
  if (raw === "landscape-4-3") return "landscape-4-3";
  if (raw === "landscape-16-9") return "landscape-16-9";
  return "landscape";
}

export function getPageDimensions(orientation?: CertOrientation | string | null) {
  const norm = normalizeOrientation(orientation);
  if (norm === "portrait") {
    return {
      orientation: norm as CertOrientation,
      width: 595.28,
      height: 841.89,
      contentMaxW: 475,
      isPortrait: true,
      maxPreviewWidth: 340,
      label: "แนวตั้ง (A4)",
    };
  }
  if (norm === "landscape-4-3") {
    return {
      orientation: norm as CertOrientation,
      width: 800,
      height: 600,
      contentMaxW: 680,
      isPortrait: false,
      maxPreviewWidth: 520,
      label: "แนวนอน 4:3",
    };
  }
  if (norm === "landscape-16-9") {
    return {
      orientation: norm as CertOrientation,
      width: 960,
      height: 540,
      contentMaxW: 820,
      isPortrait: false,
      maxPreviewWidth: 560,
      label: "แนวนอน 16:9",
    };
  }
  return {
    orientation: "landscape" as CertOrientation,
    width: 841.89,
    height: 595.28,
    contentMaxW: 700,
    isPortrait: false,
    maxPreviewWidth: 540,
    label: "แนวนอน A4",
  };
}

export interface CertificateRenderData {
  recipientName: string;
  projectName: string;
  trainingLocation: string;
  dateStart: string | null;
  dateEnd: string | null;
  timeStart?: string | null;
  timeEnd?: string | null;
  idpHours: string | null;
  templateUrl: string;
  backTemplateUrl?: string | null;
  signatureUrl: string;
  signerName: string;
  signerPosition1: string;
  signerPosition2?: string | null;
  signerPosition3?: string | null;
  verifyCode?: string | null;
  orientation?: CertOrientation;
  layout?: CertificateLayoutConfig | null;
  watermarkText?: string | null;
  certType?: string | null;
}

function hexToRgb(hex: string) {
  const clean = (hex || "").replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return rgb(r, g, b);
  }
  return rgb(0.043, 0.165, 0.357);
}

async function fetchBytes(url: string): Promise<Uint8Array | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function generateQrPngBytes(url: string): Promise<Uint8Array | null> {
  try {
    const dataUrl = await QRCode.toDataURL(url, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0b2a5b",
        light: "#ffffff",
      },
    });
    return dataUrlToBytes(dataUrl);
  } catch {
    return null;
  }
}

function generateBarcodePngBytes(code: string): Uint8Array | null {
  if (typeof document === "undefined" || !code) return null;
  try {
    const canvas = document.createElement("canvas");
    JsBarcode(canvas, code, {
      format: "CODE128",
      width: 2.2,
      height: 64,
      displayValue: false,
      margin: 6,
      background: "#ffffff",
      lineColor: "#0b2a5b",
    });
    const dataUrl = canvas.toDataURL("image/png");
    return dataUrlToBytes(dataUrl);
  } catch {
    return null;
  }
}

async function embedImageSafe(pdfDoc: PDFDocument, url: string) {
  const bytes = await fetchBytes(url);
  if (!bytes) return null;
  const isPng =
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  try {
    return isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
  } catch {
    try {
      return isPng ? await pdfDoc.embedJpg(bytes) : await pdfDoc.embedPng(bytes);
    } catch {
      return null;
    }
  }
}

/**
 * Fits an image proportionally inside a bounding box (maxWidth x maxHeight)
 * without any stretching or aspect-ratio distortion.
 */
export function fitAspectRatio(
  origWidth: number,
  origHeight: number,
  maxWidth: number,
  maxHeight: number
) {
  if (!origWidth || !origHeight) {
    return { width: maxWidth, height: maxHeight };
  }
  const scale = Math.min(maxWidth / origWidth, maxHeight / origHeight);
  return {
    width: origWidth * scale,
    height: origHeight * scale,
  };
}

function wrapTextLines(
  text: string,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  size: number,
  maxWidth: number
): string[] {
  if (!text) return [];
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = "";
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

function drawCenteredBlock(
  page: ReturnType<PDFDocument["addPage"]>,
  text: string,
  startY: number,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  size: number,
  maxWidth: number,
  color = rgb(0.11, 0.14, 0.2),
  lineHeightRatio = 1.22,
  centerX?: number
): number {
  if (!text) return startY;
  const { width } = page.getSize();
  const anchorX = centerX ?? width / 2;
  const lines = wrapTextLines(text, font, size, maxWidth);
  let currY = startY;
  for (const line of lines) {
    const textWidth = font.widthOfTextAtSize(line, size);
    page.drawText(line, {
      x: anchorX - textWidth / 2,
      y: currY,
      size,
      font,
      color,
    });
    currY -= size * lineHeightRatio;
  }
  return currY;
}

export async function generateCertificatePdfBytes(
  items: CertificateRenderData[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const [regularBytes, boldBytes] = await Promise.all([
    fetchBytes("/font/THSarabun/THSarabun.ttf"),
    fetchBytes("/font/THSarabun/THSarabun%20Bold.ttf"),
  ]);

  if (!regularBytes || !boldBytes) {
    throw new Error("ไม่พบไฟล์ฟอนต์ THSarabun ใน /font/THSarabun/");
  }

  const fontRegular = await pdfDoc.embedFont(regularBytes);
  const fontBold = await pdfDoc.embedFont(boldBytes);

  const imageCache = new Map<string, Awaited<ReturnType<typeof embedImageSafe>>>();
  const getImage = async (url: string) => {
    if (!url) return null;
    if (imageCache.has(url)) return imageCache.get(url) || null;
    const img = await embedImageSafe(pdfDoc, url);
    imageCache.set(url, img);
    return img;
  };

  const logoImg = await getImage("/logo.jpg");

  const siteOrigin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";

  const navyInk = rgb(0.043, 0.165, 0.357); // #0b2a5b
  const darkInk = rgb(0.11, 0.14, 0.2);     // #1d2433

  const drawDiagonalWatermark = (
    targetPage: ReturnType<PDFDocument["addPage"]>,
    text: string,
    isPortraitPage: boolean
  ) => {
    const { width: pw, height: ph } = targetPage.getSize();
    const angleDeg = isPortraitPage ? 45 : 32;
    const rad = (angleDeg * Math.PI) / 180;
    const wmSize = isPortraitPage ? 115 : 135;
    const textW = fontBold.widthOfTextAtSize(text, wmSize);
    const textH = wmSize * 0.65;
    const cx = pw / 2;
    const cy = ph / 2;
    // Exact center compensation for counter-clockwise rotation (bottom-left -> top-right)
    const x = cx - (textW / 2) * Math.cos(rad) + (textH / 2) * Math.sin(rad);
    const y = cy - (textW / 2) * Math.sin(rad) - (textH / 2) * Math.cos(rad);

    targetPage.drawText(text, {
      x,
      y,
      size: wmSize,
      font: fontBold,
      color: rgb(0.75, 0.12, 0.12),
      opacity: 0.22,
      rotate: degrees(angleDeg),
    });
  };

  for (const item of items) {
    const dims = getPageDimensions(item.orientation);
    const isPortrait = dims.isPortrait;
    const pageWidth = dims.width;
    const pageHeight = dims.height;
    const contentMaxW = dims.contentMaxW;

    // =========================================================================
    // PAGE 1: FRONT OF CERTIFICATE
    // Only renders the 7 required elements:
    // 1. Recipient name  2. Project title  3. Training dates
    // 4. Training time duration  5. Training hours  6. Location  7. Signer signature & name/positions
    // =========================================================================
    const page = pdfDoc.addPage([pageWidth, pageHeight]);

    // Background Template
    const bgImg = await getImage(item.templateUrl);
    if (bgImg) {
      page.drawImage(bgImg, {
        x: 0,
        y: 0,
        width: pageWidth,
        height: pageHeight,
      });
    }

    const rawCode = normalizeVerifyCode(item.verifyCode);

    // Resolve layout coordinates (custom dragged positions or default for orientation)
    const orientation: CertOrientation = dims.orientation;
    const layout = item.layout || getDefaultLayout(orientation);

    // 1. Recipient Name
    const recScale = layout.recipient.scale ?? 1;
    const recCenterX = pageWidth * layout.recipient.x;
    const nameSize = (isPortrait ? 32 : 34) * recScale;
    const nameY = pageHeight * (1 - layout.recipient.y) - nameSize * 0.85;
    const recipientTextColor = layout.recipientTextColor
      ? hexToRgb(layout.recipientTextColor)
      : navyInk;
    drawCenteredBlock(
      page,
      item.recipientName,
      nameY,
      fontBold,
      nameSize,
      contentMaxW,
      recipientTextColor,
      1.12,
      recCenterX
    );

    const isTraining = !item.certType || item.certType === "training";

    if (isTraining) {
      // 2. Project Title (หัวข้อโครงการ)
      const projScale = layout.project.scale ?? 1;
      const projCenterX = pageWidth * layout.project.x;
      const projSize = 22 * projScale;
      const projY = pageHeight * (1 - layout.project.y) - projSize * 0.85;

      drawCenteredBlock(
        page,
        toThaiDigits(item.projectName),
        projY,
        fontBold,
        projSize,
        contentMaxW,
        navyInk,
        1.18,
        projCenterX
      );

      // 3. Date, Duration (เวลาอบรม), Hours (จำนวนชั่วโมง), Location (สถานที่อบรม)
      const dateScale = layout.dateBlock.scale ?? 1;
      const dateCenterX = pageWidth * layout.dateBlock.x;
      const dateFontSize = 19 * dateScale;
      let dateY = pageHeight * (1 - layout.dateBlock.y) - dateFontSize * 0.85;

      const dStart = formatThaiDate(item.dateStart, false);
      const dEnd = item.dateEnd ? formatThaiDate(item.dateEnd, false) : "";
      const tStart = (item.timeStart || "").trim();
      const tEnd = (item.timeEnd || "").trim();
      const timeRange =
        tStart && tEnd
          ? `เวลา ${toThaiDigits(tStart)} - ${toThaiDigits(tEnd)} น.`
          : tStart
            ? `เวลา ${toThaiDigits(tStart)} น.`
            : "";
      const idpNum = Number(item.idpHours || 0);
      const idpText = idpNum > 0 ? `จำนวน ${toThaiDigits(idpNum)} ชั่วโมง` : "";

      const dateLine = dStart
        ? dEnd
          ? `ระหว่างวันที่ ${dStart} ถึง ${dEnd}`
          : `วันที่ ${dStart}`
        : "";
      const durationAndHours = [timeRange, idpText].filter(Boolean).join("  ");

      if (dateLine) {
        dateY = drawCenteredBlock(
          page,
          dateLine,
          dateY,
          fontBold,
          dateFontSize,
          contentMaxW,
          darkInk,
          1.15,
          dateCenterX
        );
      }

      if (durationAndHours) {
        dateY = drawCenteredBlock(
          page,
          durationAndHours,
          dateY - 2,
          fontBold,
          18.5 * dateScale,
          contentMaxW,
          darkInk,
          1.15,
          dateCenterX
        );
      }

      if (item.trainingLocation) {
        drawCenteredBlock(
          page,
          toThaiDigits(item.trainingLocation),
          dateY - 2,
          fontRegular,
          18 * dateScale,
          contentMaxW,
          darkInk,
          1.15,
          dateCenterX
        );
      }
    }

    // Custom User-Added Text Boxes (for non-training certs or any custom text added)
    const customTexts = Array.isArray(layout.customTexts) ? layout.customTexts : [];
    for (const box of customTexts) {
      const textContent = (box.text || "").trim();
      if (!textContent) continue;
      const boxFont = box.bold ? fontBold : fontRegular;
      const boxSize = Math.max(10, Math.min(96, Number(box.fontSize || 24)));
      const boxWidthPt =
        pageWidth * Math.max(0.15, Math.min(0.95, Number(box.width || 0.7)));
      const boxCenterX = pageWidth * Number(box.x ?? 0.5);
      const boxLeftX = boxCenterX - boxWidthPt / 2;
      const boxColor = hexToRgb(box.color || "#0b2a5b");
      const lines = wrapTextLines(textContent, boxFont, boxSize, boxWidthPt);
      let currY = pageHeight * (1 - Number(box.y ?? 0.5)) - boxSize * 0.85;
      for (const line of lines) {
        const lineW = boxFont.widthOfTextAtSize(line, boxSize);
        let drawX = boxCenterX - lineW / 2;
        if (box.align === "left") drawX = boxLeftX;
        else if (box.align === "right") drawX = boxLeftX + boxWidthPt - lineW;
        page.drawText(line, {
          x: drawX,
          y: currY,
          size: boxSize,
          font: boxFont,
          color: boxColor,
        });
        currY -= boxSize * 1.2;
      }
    }

    // 5. Signature & Signer Block (aspect-ratio preserved, independently toggleable)
    const showSignatureImage = layout.showSignatureImage !== false;
    const showSignerName = layout.showSignerName !== false;

    if (showSignatureImage || showSignerName) {
      const sigScale = layout.signature.scale ?? 1;
      const sigCenterX = pageWidth * layout.signature.x;
      const sigBoxMaxW = (isPortrait ? 160 : 165) * sigScale;
      const sigBoxMaxH = (isPortrait ? 60 : 58) * sigScale;
      const sigTopY = pageHeight * (1 - layout.signature.y);
      const sigBoxBottomY = showSignatureImage ? sigTopY - sigBoxMaxH : sigTopY;

      if (showSignatureImage) {
        const sigImg = await getImage(
          await getColoredSignatureUrl(item.signatureUrl, layout.signatureColor)
        );
        if (sigImg) {
          // Grows upward from the signer name, so the text below never moves
          const imageScale = normalizeSignatureSize(layout.signatureSize) / 100;
          const imageMaxH = sigBoxMaxH * imageScale;
          const fitted = fitAspectRatio(
            sigImg.width,
            sigImg.height,
            sigBoxMaxW * imageScale,
            imageMaxH
          );
          page.drawImage(sigImg, {
            x: sigCenterX - fitted.width / 2,
            y: sigBoxBottomY + (imageMaxH - fitted.height) / 2,
            width: fitted.width,
            height: fitted.height,
          });
        }
      }

      if (showSignerName) {
        const signerTextColor = layout.signerTextColor
          ? hexToRgb(layout.signerTextColor)
          : darkInk;
        const signerBaseY = sigBoxBottomY - 18 * sigScale;
        const displaySignerName = item.signerName
          ? item.signerName.startsWith("(")
            ? item.signerName
            : `(${item.signerName})`
          : "";
        drawCenteredBlock(
          page,
          displaySignerName,
          signerBaseY,
          fontBold,
          19 * sigScale,
          contentMaxW,
          signerTextColor,
          1.18,
          sigCenterX
        );
        drawCenteredBlock(
          page,
          item.signerPosition1,
          signerBaseY - 21 * sigScale,
          fontRegular,
          18 * sigScale,
          contentMaxW,
          signerTextColor,
          1.18,
          sigCenterX
        );
        if (item.signerPosition2) {
          drawCenteredBlock(
            page,
            item.signerPosition2,
            signerBaseY - 41 * sigScale,
            fontRegular,
            18 * sigScale,
            contentMaxW,
            signerTextColor,
            1.18,
            sigCenterX
          );
        }
        if (item.signerPosition3) {
          drawCenteredBlock(
            page,
            item.signerPosition3,
            signerBaseY - 61 * sigScale,
            fontRegular,
            18 * sigScale,
            contentMaxW,
            signerTextColor,
            1.18,
            sigCenterX
          );
        }
      }
    }

    // Optional Diagonal Watermark on Front Page (bottom-left to top-right)
    if (item.watermarkText) {
      drawDiagonalWatermark(page, item.watermarkText, isPortrait);
    }

    // =========================================================================
    // PAGE 2: BACK OF CERTIFICATE (Only for Training Certificates)
    // =========================================================================
    const backBgImg =
      isTraining && item.backTemplateUrl
        ? await getImage(item.backTemplateUrl)
        : null;
    if (isTraining && (rawCode || backBgImg)) {
      const backPage = pdfDoc.addPage([pageWidth, pageHeight]);

      if (backBgImg) {
        // Custom back-side background uploaded by admin
        backPage.drawImage(backBgImg, {
          x: 0,
          y: 0,
          width: pageWidth,
          height: pageHeight,
        });
      } else {
        // Default system-generated official back page
        backPage.drawRectangle({
          x: 20,
          y: 20,
          width: pageWidth - 40,
          height: pageHeight - 40,
          borderColor: rgb(0.84, 0.87, 0.91),
          borderWidth: 1,
        });

        if (logoImg) {
          const logoFit = fitAspectRatio(logoImg.width, logoImg.height, 92, 92);
          backPage.drawImage(logoImg, {
            x: (pageWidth - logoFit.width) / 2,
            y: pageHeight - 170,
            width: logoFit.width,
            height: logoFit.height,
            opacity: 0.92,
          });
        }

        drawCenteredBlock(
          backPage,
          "เอกสารรับรองการอบรมอิเล็กทรอนิกส์ (e-Certificate Verification)",
          pageHeight - 200,
          fontBold,
          18,
          contentMaxW,
          navyInk
        );
        drawCenteredBlock(
          backPage,
          `ผู้ได้รับหนังสือรับรอง: ${item.recipientName}`,
          pageHeight - 228,
          fontRegular,
          16,
          contentMaxW,
          darkInk
        );
        drawCenteredBlock(
          backPage,
          `โครงการ: ${toThaiDigits(item.projectName)}`,
          pageHeight - 252,
          fontRegular,
          15,
          contentMaxW,
          darkInk
        );
      }

      if (rawCode) {
        const formattedCode = formatVerifyCode(rawCode);
        const verifyUrl = siteOrigin
          ? `${siteOrigin}/verify?code=${rawCode}`
          : `/verify?code=${rawCode}`;

        // Verification Box at BOTTOM-LEFT CORNER of back page
        const boxX = 34;
        const boxY = 34;
        const boxW = isPortrait ? 350 : 365;
        const boxH = 114;

        backPage.drawRectangle({
          x: boxX,
          y: boxY,
          width: boxW,
          height: boxH,
          color: rgb(1, 1, 1),
          opacity: 0.96,
          borderColor: navyInk,
          borderWidth: 1.2,
        });

        const qrSize = 86;
        const qrX = boxX + 12;
        const qrY = boxY + (boxH - qrSize) / 2;
        const qrBytes = await generateQrPngBytes(verifyUrl);
        if (qrBytes) {
          const qrImg = await pdfDoc.embedPng(qrBytes);
          backPage.drawImage(qrImg, {
            x: qrX,
            y: qrY,
            width: qrSize,
            height: qrSize,
          });
        }

        const rightX = qrX + qrSize + 12;
        const rightMaxW = boxW - (qrSize + 36);

        backPage.drawText("ตรวจสอบความถูกต้องของหนังสือรับรอง", {
          x: rightX,
          y: boxY + boxH - 22,
          size: 13,
          font: fontBold,
          color: navyInk,
        });

        const barcodeBytes = generateBarcodePngBytes(rawCode);
        if (barcodeBytes) {
          const bcImg = await pdfDoc.embedPng(barcodeBytes);
          const bcFit = fitAspectRatio(bcImg.width, bcImg.height, rightMaxW, 42);
          backPage.drawImage(bcImg, {
            x: rightX,
            y: boxY + 42,
            width: bcFit.width,
            height: bcFit.height,
          });
        }

        backPage.drawText(`รหัสตรวจสอบ: ${formattedCode}`, {
          x: rightX,
          y: boxY + 24,
          size: 13.5,
          font: fontBold,
          color: darkInk,
        });

        backPage.drawText("สแกน QR Code หรือกรอกรหัสบาร์โค้ดที่เมนู ตรวจสอบใบประกาศ", {
          x: rightX,
          y: boxY + 10,
          size: 10,
          font: fontRegular,
          color: rgb(0.37, 0.42, 0.49),
        });
      }

      if (item.watermarkText) {
        drawDiagonalWatermark(backPage, item.watermarkText, isPortrait);
      }
    }
  }

  return pdfDoc.save();
}

export function openPdfInNewTab(bytes: Uint8Array, filename = "certificate.pdf") {
  const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (!win) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
  }
}

export function downloadPdfFile(bytes: Uint8Array, filename = "certificate.pdf") {
  const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
