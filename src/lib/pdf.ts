import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";
import { formatThaiDate, toThaiDigits } from "./thai";
import { formatVerifyCode, normalizeVerifyCode } from "./verifyCode";

export interface CertificateRenderData {
  recipientName: string;
  projectName: string;
  trainingLocation: string;
  dateStart: string | null;
  dateEnd: string | null;
  idpHours: string | null;
  templateUrl: string;
  signatureUrl: string;
  signerName: string;
  signerPosition1: string;
  signerPosition2?: string | null;
  signerPosition3?: string | null;
  verifyCode?: string | null;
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
        dark: "#0f172a",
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
      lineColor: "#0f172a",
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
  // Detect PNG vs JPEG by magic bytes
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
function fitAspectRatio(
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

function drawCenteredText(
  page: ReturnType<PDFDocument["addPage"]>,
  text: string,
  y: number,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  size: number,
  maxWidth = 760
) {
  if (!text) return;
  const { width } = page.getSize();
  const words = text.split(" ");
  const lines: string[] = [];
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

  let currY = y;
  for (const line of lines) {
    const textWidth = font.widthOfTextAtSize(line, size);
    page.drawText(line, {
      x: (width - textWidth) / 2,
      y: currY,
      size,
      font,
      color: rgb(0.08, 0.08, 0.08),
    });
    currY -= size * 1.15;
  }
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

  // Cache embedded images by URL so batch printing is fast
  const imageCache = new Map<string, Awaited<ReturnType<typeof embedImageSafe>>>();
  const getImage = async (url: string) => {
    if (!url) return null;
    if (imageCache.has(url)) return imageCache.get(url) || null;
    const img = await embedImageSafe(pdfDoc, url);
    imageCache.set(url, img);
    return img;
  };

  // Preload official logo for back-page verification header
  const logoImg = await getImage("/logo.jpg");

  // A4 Landscape: 841.89 x 595.28 pt
  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const siteOrigin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";

  for (const item of items) {
    // =========================================================================
    // PAGE 1: FRONT OF CERTIFICATE
    // =========================================================================
    const page = pdfDoc.addPage([pageWidth, pageHeight]);

    // 1. Background Template
    const bgImg = await getImage(item.templateUrl);
    if (bgImg) {
      page.drawImage(bgImg, {
        x: 0,
        y: 0,
        width: pageWidth,
        height: pageHeight,
      });
    }

    // 2. Recipient Name
    drawCenteredText(page, item.recipientName, 365, fontBold, 34, 720);

    // 3. Project Name
    drawCenteredText(page, toThaiDigits(item.projectName), 322, fontBold, 22, 740);

    // 4. Date & Hours
    const dStart = formatThaiDate(item.dateStart, false);
    const dEnd = item.dateEnd ? formatThaiDate(item.dateEnd, false) : "";
    const idpNum = Number(item.idpHours || 0);
    const idpText = idpNum > 0 ? `จำนวน ${toThaiDigits(idpNum)} ชั่วโมง` : "";
    const dateLine = dEnd
      ? `ระหว่างวันที่ ${dStart} ถึง ${dEnd}${idpText ? "  " + idpText : ""}`
      : `ในวันที่ ${dStart}${idpText ? "  " + idpText : ""}`;
    drawCenteredText(page, dateLine, 286, fontBold, 20, 740);

    // 5. Location
    if (item.trainingLocation) {
      drawCenteredText(
        page,
        toThaiDigits(item.trainingLocation),
        255,
        fontBold,
        20,
        740
      );
    }

    // 6. Issue Date
    const issueDate = formatThaiDate(item.dateStart, true);
    if (issueDate) {
      drawCenteredText(page, `ให้ไว้ ณ วันที่ ${issueDate}`, 220, fontBold, 20, 740);
    }

    // 7. Signature Image (aspect-ratio preserved, centered inside signature box)
    const sigImg = await getImage(item.signatureUrl);
    if (sigImg) {
      const boxMaxW = 165;
      const boxMaxH = 58;
      const boxBottomY = 142;
      const fitted = fitAspectRatio(sigImg.width, sigImg.height, boxMaxW, boxMaxH);
      page.drawImage(sigImg, {
        x: (pageWidth - fitted.width) / 2,
        y: boxBottomY + (boxMaxH - fitted.height) / 2,
        width: fitted.width,
        height: fitted.height,
      });
    }

    // 8. Signer Name & Positions
    drawCenteredText(page, item.signerName, 125, fontBold, 20, 700);
    drawCenteredText(page, item.signerPosition1, 102, fontBold, 19, 700);
    if (item.signerPosition2) {
      drawCenteredText(page, item.signerPosition2, 82, fontBold, 19, 700);
    }
    if (item.signerPosition3) {
      drawCenteredText(page, item.signerPosition3, 62, fontBold, 19, 700);
    }

    // =========================================================================
    // PAGE 2: BACK OF CERTIFICATE (Verification QR Code & Barcode at Bottom-Left)
    // =========================================================================
    const rawCode = normalizeVerifyCode(item.verifyCode);
    if (rawCode) {
      const backPage = pdfDoc.addPage([pageWidth, pageHeight]);
      const formattedCode = formatVerifyCode(rawCode);
      const verifyUrl = siteOrigin
        ? `${siteOrigin}/verify?code=${rawCode}`
        : `/verify?code=${rawCode}`;

      // Subtle official double border frame on back page
      backPage.drawRectangle({
        x: 20,
        y: 20,
        width: pageWidth - 40,
        height: pageHeight - 40,
        borderColor: rgb(0.84, 0.87, 0.91),
        borderWidth: 1,
      });

      // Subtle centered agency logo & official document title on upper-middle back page
      if (logoImg) {
        const logoFit = fitAspectRatio(logoImg.width, logoImg.height, 96, 96);
        backPage.drawImage(logoImg, {
          x: (pageWidth - logoFit.width) / 2,
          y: pageHeight - 175,
          width: logoFit.width,
          height: logoFit.height,
          opacity: 0.9,
        });
      }

      drawCenteredText(
        backPage,
        "เอกสารรับรองการอบรมอิเล็กทรอนิกส์ (e-Certificate Verification)",
        pageHeight - 205,
        fontBold,
        18,
        680
      );
      drawCenteredText(
        backPage,
        `ผู้ได้รับหนังสือรับรอง: ${item.recipientName}`,
        pageHeight - 232,
        fontRegular,
        16,
        680
      );
      drawCenteredText(
        backPage,
        `โครงการ: ${toThaiDigits(item.projectName)}`,
        pageHeight - 256,
        fontRegular,
        15,
        680
      );

      // Verification Box at BOTTOM-LEFT CORNER of back page
      const boxX = 36;
      const boxY = 34;
      const boxW = 365;
      const boxH = 116;

      backPage.drawRectangle({
        x: boxX,
        y: boxY,
        width: boxW,
        height: boxH,
        color: rgb(0.99, 0.99, 1),
        borderColor: rgb(0.15, 0.25, 0.42),
        borderWidth: 1.2,
      });

      // QR Code on left inside bottom-left box
      const qrSize = 88;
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

      // Right side inside bottom-left box: Title + Barcode + Numeric Code + Instruction
      const rightX = qrX + qrSize + 12;
      const rightMaxW = boxW - (qrSize + 36);

      backPage.drawText("ตรวจสอบความถูกต้องของหนังสือรับรอง", {
        x: rightX,
        y: boxY + boxH - 22,
        size: 13,
        font: fontBold,
        color: rgb(0.06, 0.14, 0.28),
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
        color: rgb(0.08, 0.08, 0.08),
      });

      backPage.drawText("สแกน QR Code หรือกรอกรหัสบาร์โค้ดที่เมนู ตรวจสอบใบประกาศ", {
        x: rightX,
        y: boxY + 10,
        size: 10.5,
        font: fontRegular,
        color: rgb(0.35, 0.4, 0.48),
      });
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
